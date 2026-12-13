/**
 * 账号存储：~/.miyoushe-sign/accounts/<alias>.json（权限 600）
 *
 * 每个账号独立保存 stoken / cookie_token / ltoken / device，
 * 以及当天的随机签到计划（plan）和最近一次执行结果（last）。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const HOME = process.env.MYS_HOME || path.join(os.homedir(), '.miyoushe-sign')
export const ACCOUNTS_DIR = path.join(HOME, 'accounts')

const SAFE_ALIAS = /^[\w\u4e00-\u9fa5.-]{1,32}$/

export function ensureHome() {
  fs.mkdirSync(ACCOUNTS_DIR, { recursive: true, mode: 0o700 })
  try { fs.chmodSync(HOME, 0o700) } catch { /* ignore */ }
}

export function validateAlias(alias) {
  if (!SAFE_ALIAS.test(alias)) {
    throw new Error(`别名只能用字母、数字、下划线、点、横线或中文，最长 32 个字符：${alias}`)
  }
  return alias
}

export function accountPath(alias) {
  return path.join(ACCOUNTS_DIR, `${validateAlias(alias)}.json`)
}

export function listAliases() {
  if (!fs.existsSync(ACCOUNTS_DIR)) return []
  return fs.readdirSync(ACCOUNTS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort()
}

export function loadAccount(alias) {
  const file = accountPath(alias)
  if (!fs.existsSync(file)) throw new Error(`没有这个账号：${alias}（mys accounts 查看已保存的账号）`)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function saveAccount(account) {
  ensureHome()
  const file = accountPath(account.alias)
  fs.writeFileSync(file, JSON.stringify(account, null, 2), { mode: 0o600 })
  try { fs.chmodSync(file, 0o600) } catch { /* ignore */ }
  return file
}

export function removeAccount(alias) {
  const file = accountPath(alias)
  if (!fs.existsSync(file)) throw new Error(`没有这个账号：${alias}`)
  fs.unlinkSync(file)
}

/** 每天 08:00–23:00 之间随机一个分钟数；同一天保持不变。 */
export function planFor(account, startMinute = 8 * 60, endMinute = 23 * 60, today = localDate()) {
  const plan = account.plan
  if (!plan || plan.date !== today) {
    return {
      date: today,
      minute: startMinute + Math.floor(Math.random() * (endMinute - startMinute)),
      done: false,
    }
  }
  return plan
}

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function minutesNow(d = new Date()) {
  return d.getHours() * 60 + d.getMinutes()
}

export function hhmm(minute) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}
