/**
 * 米游社 / miHoYo 接口常量与签名工具。
 *
 * 两套签名：
 *  - codeDs(salt, query, body)：salt+t+r+b+q 的 MD5，用于 passport / BBS 网页端（client_type 4|5）
 *  - webDs(salt)：salt+t+r 的 MD5，用于 luna 等网页活动接口
 *
 * salt 与客户端版本绑定：米哈游发新版本后旧 salt 会开始返回 -3006/-500001，
 * 那时同步更新这里的 VERSION 与 SALT。
 */
import { createHash, randomInt } from 'node:crypto'

export const BBS_API = 'https://bbs-api.miyoushe.com'
export const PASSPORT_API = 'https://passport-api.mihoyo.com'
export const TAKUMI_API = 'https://api-takumi.mihoyo.com'

export const BBS_VERSION = '2.117.0' // 与 SALT_X6 对应的社区版本
export const QR_VERSION = '2.90.1' // 扫码登录（passport）客户端版本
export const APP_ID = 'bll8iq97cem8'

export const SALT_X6 = 't0qEgfub6cvueAPgR5m9aQWWVciEer7v' // BBS 网页端 / 活动接口
export const SALT_PASSPORT = 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs' // passport 接口

export const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 12; Unspecified Device) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  `Version/4.0 Chrome/103.0.5060.129 Mobile Safari/537.36 miHoYoBBS/${BBS_VERSION}`

/** 米游社讨论区：id 用于签到 gids（论坛等级/经验按板块累计）。 */
export const FORUM_LIST = [
  { id: '1', name: '崩坏3' },
  { id: '2', name: '原神' },
  { id: '3', name: '崩坏2' },
  { id: '4', name: '未定事件簿' },
  { id: '5', name: '大别野' },
  { id: '6', name: '崩坏：星穹铁道' },
  { id: '8', name: '绝区零' },
  { id: '9', name: '崩坏：因缘精灵' },
  { id: '10', name: '星布谷地' },
]

/** 默认签到板块：原神 + 大别野（保证米游币） */
export const DEFAULT_SIGN_FORUMS = ['2', '5']

/** 向后兼容：按 id 索引。 */
export const FORUMS = Object.fromEntries(FORUM_LIST.map((f) => [f.id, f]))

export function forumName(id) {
  const f = FORUM_LIST.find((x) => x.id === String(id))
  return f ? f.name : String(id)
}

export function md5(input) {
  return createHash('md5').update(input, 'utf8').digest('hex')
}

function randToken(len) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  let out = ''
  for (let i = 0; i < len; i += 1) out += alphabet[randomInt(0, alphabet.length)]
  return out
}

/** client_type 5 的网页 DS：{t},{r},{md5(salt&t&r[&b][&q])} */
export function codeDs(salt, query = '', body = '', now = Math.floor(Date.now() / 1000)) {
  const r = String(randomInt(100001, 200001))
  const digest = md5(`salt=${salt}&t=${now}&r=${r}&b=${body}&q=${query}`)
  return `${now},${r},${digest}`
}

/** luna / 活动接口的简版 DS：{t},{r},{md5(salt&t&r)} */
export function webDs(salt, now = Math.floor(Date.now() / 1000)) {
  const r = randToken(6)
  return `${now},${r},${md5(`salt=${salt}&t=${now}&r=${r}`)}`
}

export function deviceId() {
  const hex = () => randomInt(0, 0x10000).toString(16).padStart(4, '0')
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${'89ab'[randomInt(0, 4)]}${hex().slice(1)}-${hex()}${hex()}${hex()}`
}

export function deviceFp() {
  let out = ''
  for (let i = 0; i < 13; i += 1) out += '0123456789abcdef'[randomInt(0, 16)]
  return out
}
