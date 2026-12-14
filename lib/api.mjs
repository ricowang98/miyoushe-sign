/**
 * 米游社接口封装：扫码登录、凭证换取、米游币每日任务。
 *
 * 登录只走「App 扫码」：不接触密码、不读浏览器 Cookie。
 * 扫码确认后 passport 会下发 stoken；再用 stoken 换 cookie_token 和 ltoken。
 */
import {
  BBS_API, PASSPORT_API, BBS_VERSION, QR_VERSION, APP_ID,
  SALT_X6, SALT_PASSPORT, MOBILE_UA, FORUMS,
  md5, codeDs, deviceId, deviceFp,
} from './crypto.mjs'

export const APP_SALT = '9c7b896d7483e9070b27c55f1959c4d5' // 社区 App 端（client_type 2）
const APP_UA = 'okhttp/4.9.3'

export class MysError extends Error {
  constructor(message, retcode) {
    super(message)
    this.name = 'MysError'
    this.retcode = retcode
  }
}

async function request(url, { method = 'GET', headers = {}, body, timeoutMs = 20000 } = {}) {
  let res
  try {
    res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) })
  } catch (e) {
    throw new MysError(`网络错误：${e?.message ?? e}`)
  }
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw new MysError(`返回不是 JSON（HTTP ${res.status}）`)
  }
  if (typeof json?.retcode === 'number' && json.retcode !== 0) {
    throw new MysError(json.message ?? `retcode ${json.retcode}`, json.retcode)
  }
  return json
}

// ---------------------------------------------------------------- 扫码登录

const qrHeaders = (device, ds) => ({
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9',
  'Content-Type': 'application/json; charset=UTF-8',
  'User-Agent': `Mozilla/5.0 miHoYoBBS/${QR_VERSION} Capture/2.2.0`,
  'x-rpc-client_type': '3',
  'x-rpc-app_version': QR_VERSION,
  'x-rpc-app_id': APP_ID,
  'x-rpc-sdk_version': QR_VERSION,
  'x-rpc-game_biz': 'bbs_cn',
  'x-rpc-device_id': device.id,
  'x-rpc-device_fp': device.fp,
  'x-rpc-device_model': 'Mi 14',
  'x-rpc-device_name': 'Mihoyo Capture',
  'x-rpc-account_version': QR_VERSION,
  DS: ds,
})

export async function createQrLogin(device) {
  const body = '{}'
  const json = await request(`${PASSPORT_API}/account/ma-cn-passport/app/createQRLogin`, {
    method: 'POST',
    headers: qrHeaders(device, codeDs(SALT_PASSPORT, '', body)),
    body,
  })
  const url = json?.data?.url
  const ticket = json?.data?.ticket
  if (typeof url !== 'string' || typeof ticket !== 'string') {
    throw new MysError('扫码接口没有返回 url/ticket')
  }
  return { url, ticket }
}

export async function queryQrLogin(device, ticket) {
  const body = JSON.stringify({ ticket })
  const json = await request(`${PASSPORT_API}/account/ma-cn-passport/app/queryQRLoginStatus`, {
    method: 'POST',
    headers: qrHeaders(device, codeDs(SALT_PASSPORT, '', body)),
    body,
  })
  const data = json?.data ?? {}
  const token = Array.isArray(data.tokens) ? data.tokens[0] : undefined
  return {
    status: data.status ?? 'Init',
    mid: data.user_info?.mid ?? data.mid,
    aid: data.user_info?.aid ?? data.aid,
    stoken: token?.token,
  }
}

function passportHeaders(device, stoken, uid, ds) {
  return {
    'User-Agent': MOBILE_UA,
    cookie: `stoken=${stoken}; stuid=${uid}`,
    'x-rpc-app_version': QR_VERSION,
    'x-rpc-client_type': '2',
    'x-rpc-device_id': device.id,
    'x-rpc-device_fp': device.fp,
    DS: ds,
  }
}

/** V2 换票：用 SToken 换 CookieToken(4) 或 LToken(2)。 */
export async function exchangeToken(device, { stoken, mid }, dstTokenType) {
  const body = JSON.stringify({
    dst_token_type: dstTokenType,
    src_token: { token: stoken, token_type: 1 },
    mid,
  })
  const headers = {
    accept: 'application/json',
    'content-type': 'application/json',
    DS: codeDs(SALT_PASSPORT, '', body),
    'x-rpc-app_id': APP_ID,
    'x-rpc-client_type': '2',
    'x-rpc-app_version': BBS_VERSION,
    'x-rpc-game_biz': 'bbs_cn',
    'x-rpc-sys_version': '12',
    'x-rpc-sdk_version': QR_VERSION,
    'x-rpc-account_version': QR_VERSION,
    'x-rpc-lifecycle_id': `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    'x-rpc-device_id': device.id,
    'x-rpc-device_fp': device.fp,
    'x-rpc-device_name': 'Mi 14',
    'x-rpc-device_model': 'Mi 14',
    'User-Agent': 'okhttp/4.9.3',
  }
  const json = await request(`${PASSPORT_API}/account/ma-cn-session/app/exchange`, {
    method: 'POST', headers, body,
  })
  const value = json?.data?.token?.token
  if (typeof value !== 'string' || value === '') throw new MysError('换票响应缺少 token')
  return value
}

export function cookieHeader(account) {
  const parts = []
  const add = (k, v) => { if (typeof v === 'string' && v) parts.push(`${k}=${v}`) }
  add('account_id', account.uid)
  add('account_id_v2', account.uid)
  add('ltuid', account.uid)
  add('ltuid_v2', account.uid)
  add('stuid', account.uid)
  add('account_mid_v2', account.mid)
  add('ltmid_v2', account.mid)
  add('mid', account.mid)
  add('ltoken', account.ltoken)
  add('ltoken_v2', account.ltoken)
  add('cookie_token', account.cookieToken)
  add('cookie_token_v2', account.cookieToken)
  add('stoken', account.stoken)
  return parts.join('; ')
}

/** 社区 App 端（client_type 2）请求头；列表/看帖/点赞/分享都用它。 */
function appHeaders(cookie, device, ds) {
  return {
    DS: ds ?? appDs(),
    cookie,
    'x-rpc-client_type': '2',
    'x-rpc-app_version': BBS_VERSION,
    'x-rpc-sys_version': '12',
    'x-rpc-channel': 'miyousheluodi',
    'x-rpc-device_id': device.id,
    'x-rpc-device_name': 'Mi 10',
    'x-rpc-device_model': 'Mi 10',
    'x-rpc-device_fp': device.fp,
    'x-rpc-h265_supported': '1',
    Referer: 'https://app.mihoyo.com',
    'x-rpc-verify_key': APP_ID,
    'x-rpc-csm_source': 'discussion',
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Requested-With': 'com.mihoyo.hyperion',
    Origin: 'https://webstatic.mihoyo.com',
    'User-Agent': APP_UA,
  }
}

/** 简单 DS：salt + t + r，App 端用。 */
export function appDs(now = Math.floor(Date.now() / 1000)) {
  const r = String(Math.floor(Math.random() * 90000) + 100000)
  return `${now},${r},${md5(`salt=${APP_SALT}&t=${now}&r=${r}`)}`
}

// ---------------------------------------------------------------- 米游币任务

export async function getTasks(account, device) {
  const cookie = cookieHeader(account)
  const json = await request(`${BBS_API}/apihub/wapi/getUserMissionsState?point_sn=myb`, {
    headers: {
      Accept: 'application/json, text/plain, */*',
      Origin: 'https://webstatic.mihoyo.com',
      Referer: 'https://webstatic.mihoyo.com',
      'User-Agent': MOBILE_UA,
      'X-Requested-With': 'com.mihoyo.hyperion',
      Cookie: cookie,
      DS: codeDs(SALT_X6),
    },
  })
  return json?.data ?? {}
}

/** 讨论区签到（gids 传社区 id，如 2=原神、5=大别野）。 */
export async function signForum(account, device, gid) {
  const cookie = cookieHeader(account)
  const body = JSON.stringify({ gids: gid })
  const json = await request(`${BBS_API}/apihub/app/api/signIn`, {
    method: 'POST',
    headers: appHeaders(cookie, device, codeDs(SALT_X6, '', body)),
    body,
  })
  return json
}

export async function getPostList(account, device, forumId, pageSize = 20) {
  const cookie = cookieHeader(account)
  const json = await request(
    `${BBS_API}/post/api/getForumPostList?forum_id=${forumId}&is_good=false&is_hot=false&page_size=${pageSize}&sort_type=1`,
    { headers: appHeaders(cookie, device) },
  )
  return Array.isArray(json?.data?.list) ? json.data.list : []
}

export async function readPost(account, device, postId) {
  const cookie = cookieHeader(account)
  return request(`${BBS_API}/post/api/getPostFull?post_id=${postId}`, {
    headers: appHeaders(cookie, device),
  })
}

export async function likePost(account, device, postId) {
  const cookie = cookieHeader(account)
  const body = JSON.stringify({ post_id: Number(postId), is_cancel: false })
  // 点赞/分享只校验 App 端的简单 DS（不含 body），带 body 签名会返回 -10001 invalid request
  return request(`${BBS_API}/apihub/sapi/upvotePost`, {
    method: 'POST',
    headers: appHeaders(cookie, device),
    body,
  })
}

export async function unlikePost(account, device, postId) {
  const cookie = cookieHeader(account)
  const body = JSON.stringify({ post_id: Number(postId), is_cancel: true })
  return request(`${BBS_API}/apihub/sapi/upvotePost`, {
    method: 'POST',
    headers: appHeaders(cookie, device),
    body,
  })
}

export async function sharePost(account, device, postId) {
  const cookie = cookieHeader(account)
  return request(`${BBS_API}/apihub/api/getShareConf?entity_id=${postId}&entity_type=1`, {
    headers: appHeaders(cookie, device),
  })
}

export function newDevice() {
  return { id: deviceId(), fp: deviceFp() }
}

export { FORUMS }

/** 全站搜索帖子（“米游币活动检索” 用）。 */
export async function searchPosts(account, keyword, { size = 20, lastId = '0', gids = '2' } = {}) {
  const cookie = cookieHeader(account)
  const url = `${BBS_API}/post/wapi/searchPosts?gids=${gids}&keyword=${encodeURIComponent(keyword)}&last_id=${lastId}&size=${size}`
  const json = await request(url, { headers: appHeaders(cookie, account.device) })
  return json?.data ?? {}
}
