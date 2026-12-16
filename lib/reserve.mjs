/**
 * 米游币周边「预约兑换」：
 *   - 每个账号只能预约一件周边（实物，type===1）
 *   - 余额不足不允许预约
 *   - 到补货时间（next_time）后自动兑换（需要已绑定对应游戏角色 + 已填收货地址）
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { cookieHeader } from './api.mjs'
import { codeDs, SALT_X6 } from './crypto.mjs'
import { loadAccount, listAliases, HOME } from './accounts.mjs'
import { getSignInfo, fetchGoods } from './shop.mjs'

const BBS_API = 'https://bbs-api.miyoushe.com'
const TAKUMI_API = 'https://api-takumi.mihoyo.com'
const RESERVE_DIR = path.join(HOME, 'reservations')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function shopHeaders(account, query = '') {
  const device = account.device || {}
  return {
    cookie: cookieHeader(account),
    DS: codeDs(SALT_X6, query, ''),
    'Content-Type': 'application/json; charset=UTF-8',
    'x-rpc-app_version': '2.117.0',
    'x-rpc-client_type': '5',
    'x-rpc-device_id': device.id || '',
    'x-rpc-device_fp': device.fp || '',
    'x-rpc-device_model': 'iPhone',
    'x-rpc-device_name': 'iPhone',
    'x-rpc-sys_version': '17',
    'X-Requested-With': 'com.mihoyo.hyperion',
    Referer: 'https://webstatic.mihoyo.com/',
    Origin: 'https://webstatic.mihoyo.com',
    'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 miHoYoBBS/2.117.0',
  }
}

async function apiJson(account, url, query, method = 'GET', body) {
  const res = await fetch(url + (query ? `?${query}` : ''), {
    method,
    headers: shopHeaders(account, query),
    body,
    signal: AbortSignal.timeout(20000),
  })
  const json = await res.json().catch(() => null)
  if (!json) throw new Error(`接口异常（HTTP ${res.status}）`)
  if (json.retcode !== 0) {
    const e = new Error(json.message || `retcode ${json.retcode}`)
    e.retcode = json.retcode
    throw e
  }
  return json.data
}

// ---------------------------------------------------------------- 预约存储

function reservationPath(alias) {
  return path.join(RESERVE_DIR, `${alias}.json`)
}

export function getReservation(alias) {
  try {
    return JSON.parse(fs.readFileSync(reservationPath(alias), 'utf8'))
  } catch {
    return null
  }
}

function saveReservation(alias, r) {
  fs.mkdirSync(RESERVE_DIR, { recursive: true, mode: 0o700 })
  const file = reservationPath(alias)
  fs.writeFileSync(file, JSON.stringify(r, null, 2), { mode: 0o600 })
  try { fs.chmodSync(file, 0o600) } catch { /* ignore */ }
}

export function clearReservation(alias) {
  try { fs.unlinkSync(reservationPath(alias)) } catch { /* ignore */ }
}

export function listReservations() {
  if (!fs.existsSync(RESERVE_DIR)) return []
  return fs.readdirSync(RESERVE_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ alias: f.slice(0, -5), ...JSON.parse(fs.readFileSync(path.join(RESERVE_DIR, f), 'utf8')) }))
}

// ---------------------------------------------------------------- 基础数据

export async function getGoodsDetail(account, goodsId) {
  const q = `goods_id=${encodeURIComponent(goodsId)}&app_id=1&point_sn=myb`
  return apiJson(account, `${BBS_API}/common/homushop/v1/web/goods/detail`, q)
}

export async function getBoundRole(account, gameBiz) {
  const data = await apiJson(account, `${TAKUMI_API}/binding/api/getUserGameRolesByCookie`, `game_biz=${encodeURIComponent(gameBiz)}`)
  return (data?.list || [])[0] || null
}

export async function getDefaultAddress(account) {
  const data = await apiJson(account, `${TAKUMI_API}/account/address/list`, '')
  const list = data?.list || []
  return list.find((x) => Number(x.is_default) === 1) || list[0] || null
}

/** 按商品名/编号找到一件实物周边的 goods_id。 */
export async function resolvePhysicalGoodsId(account, keyword) {
  const { list } = await fetchGoods(account)
  const physical = list.filter((g) => Number(g.type) === 1)
  const hit = physical.find((g) => String(g.goods_id) === String(keyword)) ||
    physical.find((g) => (g.goods_name || '').includes(String(keyword))) ||
    physical.find((g) => (g.goods_name || '') === String(keyword))
  return hit ? hit.goods_id : null
}

// ---------------------------------------------------------------- 预约 / 兑换

export async function reserveGoods(alias, keyword) {
  const account = loadAccount(alias)
  const goodsId = await resolvePhysicalGoodsId(account, keyword)
  if (!goodsId) throw new Error(`没有找到这个周边：${keyword}（只用实物周边，可用名字或编号）`)

  const detail = await getGoodsDetail(account, goodsId)
  if (!detail?.goods_id) throw new Error('商品不存在或已下架')

  const limit = Number(detail.account_cycle_limit || 0)
  const exchanged = Number(detail.account_exchange_num || 0)
  if (limit > 0 && exchanged >= limit) throw new Error('该商品你已兑换过（每位用户限 1 次）')

  const existing = getReservation(alias)
  if (existing) throw new Error(`已有预约：${existing.name}（每个账号只能预约一件）`)

  const sign = await getSignInfo(account)
  if (sign.balance < Number(detail.price)) {
    throw new Error(`米游币不足：余额 ${sign.balance}，需要 ${detail.price}`)
  }

  const r = {
    alias,
    goodsId: String(detail.goods_id),
    name: detail.goods_name || '',
    price: Number(detail.price),
    game: detail.game || '',
    gameBiz: detail.game_biz || '',
    nextTime: Number(detail.next_time || 0),
    status: 'waiting',
    createdAt: new Date().toISOString(),
  }
  saveReservation(alias, r)
  return r
}

/**
 * 尝试兑换一次。返回：
 *  - { done: true, order } 成功（并清除预约）
 *  - { retry: true, reason } 尚未补货（预约保留，继续等）
 *  其余情况抛错。
 */
export async function attemptExchange(alias) {
  const account = loadAccount(alias)
  const res = getReservation(alias)
  if (!res) return { skipped: true, reason: '没有预约' }

  const now = Math.floor(Date.now() / 1000)
  if (res.nextTime && now < res.nextTime) return { skipped: true, reason: '还没到补货时间' }

  const detail = await getGoodsDetail(account, res.goodsId)
  if (Number(detail.total || 0) <= 0) return { retry: true, reason: '尚未补货/已抢完' }

  const role = await getBoundRole(account, detail.game_biz)
  if (!role) throw new Error(`没有绑定 ${detail.game_biz} 的游戏角色，无法兑换实物`)

  const address = await getDefaultAddress(account)
  if (!address) throw new Error('还没有收货地址，请先在米游社填写地址')

  const body = JSON.stringify({
    goods_id: res.goodsId,
    exchange_num: 1,
    uid: role.game_uid,
    region: role.region,
    game_biz: detail.game_biz,
    address_id: Number(address.id),
    app_id: 1,
    point_sn: 'myb',
  })
  try {
    const data = await apiJson(account, `${BBS_API}/common/homushop/v1/web/goods/exchange`, '', 'POST', body)
    clearReservation(alias)
    return { done: true, order: data }
  } catch (e) {
    // 已被兑换过：视为成功，清掉预约
    if (e.retcode === -2108 || /已兑换|上限/.test(e.message ?? '')) {
      clearReservation(alias)
      return { done: true, order: null, already: true, note: e.message }
    }
    throw e
  }
}

// ---------------------------------------------------------------- 调度器

function lockFile(alias) {
  return path.join(RESERVE_DIR, `.${alias}.lock`)
}

function acquireLock(alias) {
  const file = lockFile(alias)
  try {
    if (fs.existsSync(file)) {
      const { at } = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (Date.now() - at < 240_000) return false
    }
    fs.mkdirSync(RESERVE_DIR, { recursive: true, mode: 0o700 })
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, at: Date.now() }))
    return true
  } catch {
    return false
  }
}

function releaseLock(alias) {
  try { fs.unlinkSync(lockFile(alias)) } catch { /* ignore */ }
}

/** 调度器入口：处理到点/即将到点的预约，高频尝试兑换。 */
export async function runReservations() {
  const results = []
  for (const alias of listAliases()) {
    const res = getReservation(alias)
    if (!res) continue
    const t = Number(res.nextTime || 0) * 1000
    const now = Date.now()
    const inWindow = t && now >= t - 60_000 && now <= t + 240_000
    if (!inWindow) {
      results.push({ alias, status: 'waiting', name: res.name, at: t ? new Date(t).toISOString() : null })
      continue
    }
    if (!acquireLock(alias)) {
      results.push({ alias, status: 'locked', name: res.name })
      continue
    }
    try {
      const deadline = t + 240_000
      let outcome = { status: 'timeout', reason: '窗口内未抢到' }
      while (Date.now() <= deadline) {
        try {
          const r = await attemptExchange(alias)
          if (r.done) { outcome = { status: 'done', order: r.order, already: r.already, note: r.note }; break }
          if (r.retry) { outcome = { status: 'retry', reason: r.reason } }
          else if (r.skipped) { outcome = { status: 'waiting', reason: r.reason }; break }
        } catch (e) {
          outcome = { status: 'error', reason: e.message }
          break
        }
        await sleep(1200)
      }
      results.push({ alias, name: res.name, ...outcome })
    } finally {
      releaseLock(alias)
    }
  }
  return results
}
