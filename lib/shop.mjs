/**
 * 米游币兑换中心 · 周边资讯（实物）。
 *
 * - goods/list：商品列表（type===1 实物周边，type===2 游戏虚拟道具）
 * - getMissions / getPointConfig：拿到「连续签到」当前天数与奖励阶梯，
 *   用来估算「还差多少天签到才能兑换某件周边」。
 */
import { cookieHeader } from './api.mjs'
import { codeDs, SALT_X6 } from './crypto.mjs'

const LIST_API = 'https://bbs-api.miyoushe.com/common/homushop/v1/web/goods/list'
const MISSIONS_API = 'https://bbs-api.miyoushe.com/apihub/wapi/getMissions'
const POINT_CONFIG_API = 'https://bbs-api.miyoushe.com/mission/wapi/getPointConfig'
const POINT_STATE_API = 'https://bbs-api.miyoushe.com/apihub/wapi/getUserMissionsState'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function shopHeaders(account, query) {
  const device = account.device || {}
  return {
    cookie: cookieHeader(account),
    DS: codeDs(SALT_X6, query, ''),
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

async function apiGet(account, api, query) {
  const res = await fetch(`${api}?${query}`, { headers: shopHeaders(account, query) })
  const json = await res.json().catch(() => null)
  if (!json) throw new Error(`接口异常（HTTP ${res.status}）`)
  if (json.retcode !== 0) throw new Error(json.message || `retcode ${json.retcode}`)
  return json.data
}

/** 拉全量商品（分页），返回原始 list。 */
export async function fetchGoods(account, { maxPages = 6, pageSize = 20 } = {}) {
  const all = []
  let total = 0
  for (let page = 1; page <= maxPages; page += 1) {
    const query = `page_size=${pageSize}&page=${page}&game=&app_id=1&point_sn=myb`
    const data = await apiGet(account, LIST_API, query)
    const list = Array.isArray(data?.list) ? data.list : []
    total = Number(data?.total || 0)
    all.push(...list)
    if (!list.length || all.length >= total) break
    await sleep(300)
  }
  return { total, list: all }
}

/**
 * 连续签到信息：
 * - schedule：奖励阶梯（例如 [30,30,40,40,50]：第1/2天 30，第3/4天 40，第5天起 50）
 * - streak：当前连续天数（continuous_cycle_times）
 */
export async function getSignInfo(account) {
  const q = 'point_sn=myb'
  const [missions, cfg, state] = await Promise.all([
    apiGet(account, MISSIONS_API, q),
    apiGet(account, POINT_CONFIG_API, q),
    apiGet(account, POINT_STATE_API, q),
  ])
  const sign = (missions.missions || []).find((m) => m.mission_key === 'continuous_sign')
  const schedule = (cfg.points || [30, 30, 40, 40, 50]).map(Number).filter((n) => Number.isFinite(n))
  const streak = Math.max(0, Number(sign?.continuous_cycle_times || 0))
  const balance = Number(state?.total_points || 0)
  const reward = (day) => schedule[Math.min(Math.max(day - 1, 0), schedule.length - 1)] ?? 50
  return {
    balance,
    streak,
    schedule,
    dailyNow: reward(streak),
    dailyNext: reward(streak + 1),
    reward,
  }
}

/** 从明天开始、按连续签到奖励阶梯，算还差几天才能攒够 price。 */
export function daysToAfford(price, balance, streak, schedule) {
  const need = Math.max(0, price - balance)
  if (need <= 0) return { need: 0, days: 0 }
  const reward = (day) => schedule[Math.min(Math.max(day - 1, 0), schedule.length - 1)] ?? 50
  let acc = 0
  let day = streak + 1
  let days = 0
  while (acc < need && days < 3650) {
    acc += reward(day)
    day += 1
    days += 1
  }
  return { need, days: days >= 3650 ? null : days }
}

/** 实物周边（type===1）格式化结果，含「还差多少天签到才能兑换」。 */
export async function exchangeNews(account, { inStockOnly = false } = {}) {
  const [{ list }, sign] = await Promise.all([fetchGoods(account), getSignInfo(account)])
  const now = Math.floor(Date.now() / 1000)
  const items = list
    .filter((g) => Number(g.type) === 1)
    .map((g) => {
      const price = Number(g.price || 0)
      const { need, days } = daysToAfford(price, sign.balance, sign.streak, sign.schedule)
      return {
        id: String(g.goods_id),
        name: g.goods_name || '',
        price,
        stock: Number(g.total || 0),
        unlimited: !!g.unlimit,
        online: g.status === 'online',
        nextTime: Number(g.next_time || 0),
        nextNum: Number(g.next_num || 0),
        limit: Number(g.account_cycle_limit || 0),
        image: g.icon || '',
        restockSoon: Number(g.next_time || 0) > now && Number(g.next_time || 0) - now < 24 * 3600,
        need,
        days, // null 表示 > 10 年（基本没戏）
        affordDate: days == null ? null : new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10),
      }
    })
    .filter((x) => !inStockOnly || x.stock > 0)
    .sort((a, b) => {
      const sa = a.stock > 0 ? 0 : 1
      const sb = b.stock > 0 ? 0 : 1
      if (sa !== sb) return sa - sb
      return (a.nextTime || Infinity) - (b.nextTime || Infinity)
    })
  return {
    items,
    updatedAt: new Date().toISOString(),
    balance: sign.balance,
    streak: sign.streak,
    schedule: sign.schedule,
    dailyNow: sign.dailyNow,
    dailyNext: sign.dailyNext,
  }
}
