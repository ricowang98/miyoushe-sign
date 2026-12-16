/**
 * 签到逻辑：单账号。
 *
 * 只签米游社「原神」和「大别野」两个讨论区（en 其他游戏分区可选）。
 * 不做看帖/点赞/分享——米游社当前不提供这些任务，刷了也没奖励。
 */
import {
  getTasks, signForum, cookieHeader, newDevice,
  createQrLogin, queryQrLogin, exchangeToken,
} from './api.mjs'
import { FORUM_LIST, DEFAULT_SIGN_FORUMS, forumName } from './crypto.mjs'
import { loadAccount, saveAccount, listAliases, planFor, localDate, minutesNow, hhmm } from './accounts.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const jitter = () => sleep(1500 + Math.floor(Math.random() * 2500))

/** 服务端今天是否已签到，以及米游币统计。 */
export async function serverState(account) {
  const data = await getTasks(account, account.device)
  const states = data.states || []
  // 注意：一次性任务 modify_signature_0（改签名）的 key 里也含 "sign"，
  // 必须排除；否则「改签名已完成」会被误判成「今天已签到」。
  const signStates = states.filter((s) => /sign/i.test(s.mission_key || '') && !/signature/i.test(s.mission_key || ''))
  const st = signStates.find((s) => s.is_get_award) || signStates[0]
  return {
    done: !!st?.is_get_award,
    streak: st?.happened_times ?? 0,
    coins: {
      canGet: data.can_get_points ?? 0,
      got: data.already_received_points ?? 0,
      total: data.total_points ?? 0,
    },
    keys: (data.states || []).map((s) => s.mission_key).filter(Boolean),
  }
}

/** 按账号配置的板块签到；未配置则默认「原神 + 大别野」。 */
export async function signAccount(account) {
  const ids = Array.isArray(account.signForums) && account.signForums.length
    ? account.signForums.map(String)
    : DEFAULT_SIGN_FORUMS
  const results = []
  for (const id of ids) {
    const name = forumName(id)
    try {
      const r = await signForum(account, account.device, id)
      results.push({ forum: name, ok: true, message: r?.message ?? '成功' })
    } catch (e) {
      const already = e.retcode === 1008 || /已签到|已经签到/.test(e.message ?? '')
      let msg
      if (already) msg = '今天已签'
      else if (e.retcode === 1034) msg = '触发验证码（需手动到米游社 App 操作一次解除风控）'
      else msg = `失败：${e.message || ('retcode ' + e.retcode)}`
      results.push({ forum: name, ok: already, message: msg })
    }
    await jitter()
  }
  return results
}

/**
 * 定时入口：按账号自己的随机计划决定是否签到。
 * @returns {{skipped:boolean, reason?:string, results?:Array, state?:object}}
 */
export async function tickAccount(alias, { force = false, now = new Date() } = {}) {
  const account = loadAccount(alias)
  const today = localDate(now)
  let plan = planFor(account, undefined, undefined, today)
  if (account.plan?.date !== today) {
    account.plan = plan
    saveAccount(account)
  }

  if (!force) {
    if (plan.done) return { skipped: true, reason: `今天已签（计划 ${hhmm(plan.minute)}）` }
    if (minutesNow(now) < plan.minute) return { skipped: true, reason: `未到时间（计划 ${hhmm(plan.minute)}）` }
  }

  const before = await serverState(account)
  if (before.done && !force) {
    account.plan = { ...plan, done: true, doneAt: now.toISOString() }
    account.last = { at: now.toISOString(), ok: true, message: '服务端显示今天已签到', coins: before.coins }
    saveAccount(account)
    return { skipped: true, reason: '服务端显示今天已签到', state: before }
  }

  const results = await signAccount(account)
  await sleep(1200)
  let state = null
  try { state = await serverState(account) } catch { /* 复查失败不影响结果 */ }

  const ok = results.every((r) => r.ok)
  account.plan = { ...plan, done: ok || !!state?.done, doneAt: now.toISOString() }
  account.last = {
    at: now.toISOString(),
    ok,
    message: results.map((r) => `${r.forum}:${r.message}`).join(' | '),
    coins: state?.coins ?? null,
  }
  saveAccount(account)
  return { skipped: false, results, state }
}

/** 首次绑定：扫码 → 换票 → 存盘。 */
export async function loginAccount(alias, { onQr, onStatus, signal, pollMs = 2000, timeoutMs = 10 * 60 * 1000, owner } = {}) {
  const device = newDevice()
  const deadline = Date.now() + timeoutMs
  let round = 0
  const aborted = () => {
    if (signal?.aborted) throw new Error('已取消')
  }
  while (Date.now() < deadline) {
    aborted()
    round += 1
    const { url, ticket } = await createQrLogin(device)
    await onQr?.(url, round)

    const roundEnd = Math.min(deadline, Date.now() + 75_000)
    let confirmed = null
    while (Date.now() < roundEnd) {
      await sleep(pollMs)
      aborted()
      let r
      try { r = await queryQrLogin(device, ticket) } catch (e) {
        if (/失效|过期|expire/i.test(e.message ?? '')) break
        continue
      }
      if (r.status === 'Confirmed') { confirmed = r; break }
      if (r.status === 'Expired' || r.status === 'Canceled') break
      onStatus?.(r.status)
    }
    if (!confirmed) continue

    const { stoken, mid, aid } = confirmed
    let cookieToken = ''
    let ltoken = ''
    try { cookieToken = await exchangeToken(device, { stoken, mid }, 4) } catch (e) {
      throw new Error(`换 cookie_token 失败：${e.message}`)
    }
    try { ltoken = await exchangeToken(device, { stoken, mid }, 2) } catch { /* 可缺 */ }

    // 防止同一个米游社账号被绑定到不同访客：会产生重复记录、各自签到，还更容易触发风控
    const uidStr = String(aid ?? '')
    if (owner) {
      const dup = listAliases()
        .map((a) => { try { return loadAccount(a) } catch { return null } })
        .find((a) => a && String(a.uid) === uidStr && (a.owner || 'owner') !== owner)
      if (dup) throw new Error('该米游社账号已在别处绑定过，请勿重复绑定')
    }

    const account = {
      // 多用户（owner 提供时）：用米游社 uid 当文件名，天然唯一，避免不同访客别名撞车
      alias: owner ? uidStr : alias,
      uid: String(aid ?? ''),
      mid: String(mid ?? ''),
      stoken,
      cookieToken,
      ltoken,
      device,
      createdAt: new Date().toISOString(),
      plan: null,
      last: null,
    }
    if (owner) account.owner = owner
    saveAccount(account)
    return account
  }
  throw new Error('等待扫码超时')
}

/**
 * 只换票、不扫码：stoken 还在时用它续 cookie_token / ltoken。
 */
export async function refreshAccount(alias) {
  const account = loadAccount(alias)
  const cookieToken = await exchangeToken(account.device, account, 4)
  let ltoken = account.ltoken
  try { ltoken = await exchangeToken(account.device, account, 2) } catch { /* 可缺 */ }
  account.cookieToken = cookieToken
  account.ltoken = ltoken
  account.refreshedAt = new Date().toISOString()
  saveAccount(account)
  return account
}

export { cookieHeader, localDate, minutesNow, hhmm }
