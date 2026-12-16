/**
 * 控制台 HTTP 服务：
 *  - 默认（本地）：监听回环地址，需要 token，单用户
 *  - 共享（shared）：监听 0.0.0.0，无需 token，按浏览器 cookie 隔离多用户；
 *    每个访客只能看到自己绑定的账号；owner 用 `?owner=<secret>` 进入自己的账号
 *
 * 安全：接口只返回状态，永不返回 stoken / cookie_token / ltoken；响应带 CSP 等。
 */
import http from 'node:http'
import crypto from 'node:crypto'
import QRCode from 'qrcode'
import { listAliases, loadAccount, saveAccount, removeAccount, localDate, hhmm } from './accounts.mjs'
import { loginAccount, tickAccount, serverState } from './sign.mjs'
import { pageHtml } from './ui.mjs'
import { searchCoinEvents } from './events.mjs'
import { exchangeNews } from './shop.mjs'
import { FORUM_LIST, DEFAULT_SIGN_FORUMS } from './crypto.mjs'
import { getReservation, clearReservation, reserveGoods } from './reserve.mjs'

const MAX_LOGIN_MS = 10 * 60 * 1000

function json(res, status, body) {
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', (c) => {
      raw += c
      if (raw.length > 64 * 1024) reject(new Error('请求体过大'))
    })
    req.on('end', () => {
      if (!raw) return resolve({})
      try { resolve(JSON.parse(raw)) } catch { reject(new Error('非法 JSON')) }
    })
    req.on('error', reject)
  })
}

function parseCookies(req) {
  const out = {}
  const raw = req.headers.cookie || ''
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i < 0) continue
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim()
  }
  return out
}

function timingSafeEqual(a, b) {
  const ab = Buffer.from(String(a))
  const bb = Buffer.from(String(b))
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb)
}

function accountSummary(alias) {
  const a = loadAccount(alias)
  const today = localDate()
  const plan = a.plan && a.plan.date === today
    ? { date: today, done: !!a.plan.done, hhmm: hhmm(a.plan.minute) }
    : null
  return {
    alias: a.alias,
    note: a.note || '',
    uid: a.uid,
    plan,
    last: a.last ? { at: a.last.at, ok: !!a.last.ok, message: a.last.message } : null,
  }
}

export function startServer({ token = '', port = 7799, host = '127.0.0.1', shared = false, ownerSecret = '' } = {}) {
  /** @type {Map<string, {alias:string,status:string,qr:string|null,error:string|null,controller:AbortController,createdAt:number}>} */
  const sessions = new Map()
  /** @type {Map<string, {ct:string, buf:Buffer, at:number}>} 图片代理缓存 */
  const imgCache = new Map()
  const IMG_ALLOW_HOSTS = new Set([
    'bbs-static.miyoushe.com', 'upload-bbs.miyoushe.com',
    'bbs-static.mihoyo.com', 'upload-bbs.mihoyo.com',
    'webstatic.mihoyo.com', 'webstatic.miyoushe.com',
    'act-webstatic.mihoyo.com',
  ])

  function cleanupSessions() {
    const now = Date.now()
    for (const [id, s] of sessions) {
      if (now - s.createdAt > MAX_LOGIN_MS + 60_000) {
        try { s.controller.abort() } catch { /* ignore */ }
        sessions.delete(id)
      }
    }
  }
  const cleanupTimer = setInterval(cleanupSessions, 60_000)
  cleanupTimer.unref?.()

  /** 属于该访客的账号别名列表；owner 未标记者视为 owner 账号。 */
  function userAliases(uid) {
    return listAliases().filter((alias) => {
      try { return (loadAccount(alias).owner || 'owner') === uid } catch { return false }
    })
  }

  /** 取账号并校验属于该访客。 */
  function ownAccount(alias, uid) {
    const a = loadAccount(alias)
    if ((a.owner || 'owner') !== uid) {
      const e = new Error('无权访问该账号')
      e.status = 403
      throw e
    }
    return a
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`)
    let uid = 'owner'

    if (shared) {
      const cookies = parseCookies(req)
      uid = cookies.mys_uid || ''
      const ownerQuery = url.searchParams.get('owner')
      if (ownerQuery && ownerSecret && timingSafeEqual(ownerQuery, ownerSecret)) uid = 'owner'
      if (!uid) {
        uid = crypto.randomBytes(16).toString('hex')
        res.setHeader('Set-Cookie', `mys_uid=${uid}; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax`)
      } else if (uid === 'owner') {
        res.setHeader('Set-Cookie', `mys_uid=owner; HttpOnly; Path=/; Max-Age=2592000; SameSite=Lax`)
      }
    } else {
      const given = req.headers['x-token'] || url.searchParams.get('token')
      if (!given || !timingSafeEqual(given, token)) {
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        return res.end('未授权：请使用终端里打印的带 token 的地址打开')
      }
    }

    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')

    if (url.pathname === '/' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'",
      })
      return res.end(pageHtml(token))
    }

    if (url.pathname === '/api/img' && req.method === 'GET') {
      let target
      try { target = new URL(url.searchParams.get('url') || '') } catch { /* invalid */ }
      if (!target || target.protocol !== 'https:' || !IMG_ALLOW_HOSTS.has(target.hostname)) {
        return json(res, 400, { error: '不支持的图片地址' })
      }
      const key = target.toString()
      const hit = imgCache.get(key)
      if (hit && Date.now() - hit.at < 60 * 60 * 1000) {
        res.writeHead(200, { 'Content-Type': hit.ct, 'Cache-Control': 'public, max-age=3600' })
        return res.end(hit.buf)
      }
      try {
        const r = await fetch(key, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) })
        if (!r.ok) return json(res, 502, { error: `上游 ${r.status}` })
        const ct = r.headers.get('content-type') || 'image/jpeg'
        const buf = Buffer.from(await r.arrayBuffer())
        if (imgCache.size > 300) imgCache.clear()
        imgCache.set(key, { ct, buf, at: Date.now() })
        res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'public, max-age=3600' })
        return res.end(buf)
      } catch (e) {
        return json(res, 502, { error: e.message })
      }
    }

    if (url.pathname === '/api/accounts' && req.method === 'GET') {
      try {
        return json(res, 200, { accounts: userAliases(uid).map(accountSummary) })
      } catch (e) {
        return json(res, 500, { error: e.message })
      }
    }

    if (url.pathname === '/api/status' && req.method === 'GET') {
      try {
        const myAliases = userAliases(uid)
        const alias = url.searchParams.get('alias') || myAliases[0] || ''
        if (!alias) return json(res, 400, { error: '还没有绑定账号' })
        ownAccount(alias, uid)
        const s = await serverState(loadAccount(alias))
        return json(res, 200, { alias, done: s.done, streak: s.streak, coins: s.coins })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/sign' && req.method === 'POST') {
      try {
        const { alias } = await readBody(req)
        if (!alias) return json(res, 400, { error: '缺少 alias' })
        ownAccount(alias, uid)
        const r = await tickAccount(alias, { force: true })
        const msg = r.skipped
          ? `跳过：${r.reason}`
          : r.results.map((x) => `${x.forum} ${x.message}`).join('，')
        return json(res, 200, { ok: true, message: msg, coins: r.state?.coins ?? null })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/events' && req.method === 'GET') {
      try {
        const q = url.searchParams.get('q') || '米游币活动'
        const officialOnly = url.searchParams.get('official') === '1'
        const aliases = userAliases(uid)
        if (!aliases.length) return json(res, 400, { error: '还没有绑定账号' })
        const items = await searchCoinEvents(loadAccount(aliases[0]), { q, officialOnly })
        return json(res, 200, { items })
      } catch (e) {
        return json(res, 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/forums' && req.method === 'GET') {
      try {
        const aliases = userAliases(uid)
        if (!aliases.length) return json(res, 400, { error: '还没有绑定账号' })
        const alias = url.searchParams.get('alias') || aliases[0]
        ownAccount(alias, uid)
        const selected = (loadAccount(alias).signForums || DEFAULT_SIGN_FORUMS).map(String)
        return json(res, 200, { alias, forums: FORUM_LIST, selected })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/forums' && req.method === 'POST') {
      try {
        const { alias, ids } = await readBody(req)
        if (!alias) return json(res, 400, { error: '缺少 alias' })
        const a = ownAccount(alias, uid)
        const valid = FORUM_LIST.map((f) => f.id)
        const next = Array.isArray(ids) ? ids.map(String).filter((x) => valid.includes(x)) : []
        if (!next.length) return json(res, 400, { error: '没有有效的板块' })
        a.signForums = [...new Set(next)]
        saveAccount(a)
        return json(res, 200, { ok: true, signForums: a.signForums })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/exchange' && req.method === 'GET') {
      try {
        const only = url.searchParams.get('in_stock') === '1'
        const aliases = userAliases(uid)
        if (!aliases.length) return json(res, 400, { error: '还没有绑定账号' })
        const alias = url.searchParams.get('alias') || aliases[0]
        ownAccount(alias, uid)
        const r = await exchangeNews(loadAccount(alias), { inStockOnly: only })
        return json(res, 200, r)
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/reserve' && req.method === 'GET') {
      try {
        const aliases = userAliases(uid)
        if (!aliases.length) return json(res, 400, { error: '还没有绑定账号' })
        const alias = url.searchParams.get('alias') || aliases[0]
        ownAccount(alias, uid)
        return json(res, 200, { alias, reservation: getReservation(alias) })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/reserve' && req.method === 'POST') {
      try {
        const { alias, goodsId } = await readBody(req)
        if (!alias || !goodsId) return json(res, 400, { error: '缺少 alias / goodsId' })
        ownAccount(alias, uid)
        const r = await reserveGoods(alias, goodsId)
        return json(res, 200, { ok: true, reservation: r })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/reserve/cancel' && req.method === 'POST') {
      try {
        const { alias } = await readBody(req)
        if (!alias) return json(res, 400, { error: '缺少 alias' })
        ownAccount(alias, uid)
        const r = getReservation(alias)
        clearReservation(alias)
        return json(res, 200, { ok: true, canceled: r?.name || null })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/note' && req.method === 'POST') {
      try {
        const { alias, note } = await readBody(req)
        if (!alias) return json(res, 400, { error: '缺少 alias' })
        const a = ownAccount(alias, uid)
        a.note = String(note ?? '').trim().slice(0, 60)
        saveAccount(a)
        return json(res, 200, { ok: true, note: a.note })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/remove' && req.method === 'POST') {
      try {
        const { alias } = await readBody(req)
        if (!alias) return json(res, 400, { error: '缺少 alias' })
        ownAccount(alias, uid)
        removeAccount(alias)
        return json(res, 200, { ok: true })
      } catch (e) {
        return json(res, e.status || 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/login' && req.method === 'POST') {
      try {
        const id = crypto.randomBytes(9).toString('hex')
        const session = {
          alias: '',
          status: 'starting',
          qr: null,
          error: null,
          createdAt: Date.now(),
          controller: new AbortController(),
        }
        sessions.set(id, session)
        // 多用户：账号归属当前访客，文件名用米游社 uid（唯一）
        loginAccount('web', {
          owner: uid,
          signal: session.controller.signal,
          onQr: async (qrUrl) => {
            session.qr = await QRCode.toDataURL(qrUrl, { width: 320, margin: 1 })
            if (session.status === 'starting') session.status = 'waiting'
          },
          onStatus: (st) => {
            if (st === 'Scanned') session.status = 'scanned'
          },
        }).then((acc) => {
          session.status = 'done'
          session.qr = null
          session.account = { alias: acc.alias, uid: acc.uid }
        }).catch((e) => {
          session.status = session.controller.signal.aborted ? 'canceled' : 'error'
          session.error = e.message
          session.qr = null
        })
        return json(res, 200, { id })
      } catch (e) {
        return json(res, 400, { error: e.message })
      }
    }

    if (url.pathname === '/api/login' && req.method === 'GET') {
      const id = url.searchParams.get('id')
      const s = sessions.get(id)
      if (!s) return json(res, 404, { error: '登录会话不存在或已过期' })
      return json(res, 200, {
        status: s.status,
        qr: s.qr,
        error: s.error,
        account: s.account ?? null,
      })
    }

    if (url.pathname === '/api/login/cancel' && req.method === 'POST') {
      const { id } = await readBody(req)
      const s = sessions.get(id)
      if (s) {
        s.controller.abort()
        s.status = 'canceled'
        sessions.delete(id)
      }
      return json(res, 200, { ok: true })
    }

    return json(res, 404, { error: 'not found' })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      resolve({
        server,
        port: server.address().port,
        close: () => new Promise((r) => { clearInterval(cleanupTimer); server.close(() => r()) }),
      })
    })
  })
}
