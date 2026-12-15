/**
 * 米游币兑换中心 · 周边资讯（实物）。
 *
 * 接口：bbs-api 的 homushop goods/list（需要 app_id=1 & point_sn=myb）。
 * type === 1 是实物周边；type === 2 是游戏虚拟道具——按需求只保留 type 1。
 */
import { cookieHeader } from './api.mjs'
import { codeDs, SALT_X6 } from './crypto.mjs'

const LIST_API = 'https://bbs-api.miyoushe.com/common/homushop/v1/web/goods/list'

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

/** 拉全量商品（分页），返回原始 list。 */
export async function fetchGoods(account, { maxPages = 6, pageSize = 20 } = {}) {
  const all = []
  let total = 0
  for (let page = 1; page <= maxPages; page += 1) {
    const query = `page_size=${pageSize}&page=${page}&game=&app_id=1&point_sn=myb`
    const res = await fetch(`${LIST_API}?${query}`, { headers: shopHeaders(account, query) })
    const json = await res.json().catch(() => null)
    if (!json) throw new Error(`兑换中心返回异常（HTTP ${res.status}）`)
    if (json.retcode !== 0) throw new Error(json.message || `retcode ${json.retcode}`)
    const list = Array.isArray(json.data?.list) ? json.data.list : []
    total = Number(json.data?.total || 0)
    all.push(...list)
    if (!list.length || all.length >= total) break
    await sleep(300)
  }
  return { total, list: all }
}

/** 实物周边（type === 1）的格式化结果，按「有货优先 + 下次补货时间」排序。 */
export async function exchangeNews(account, { inStockOnly = false } = {}) {
  const { list } = await fetchGoods(account)
  const now = Math.floor(Date.now() / 1000)
  const items = list
    .filter((g) => Number(g.type) === 1)
    .map((g) => ({
      id: String(g.goods_id),
      name: g.goods_name || '',
      price: Number(g.price || 0),
      stock: Number(g.total || 0),
      unlimited: !!g.unlimit,
      online: g.status === 'online',
      nextTime: Number(g.next_time || 0),
      nextNum: Number(g.next_num || 0),
      limit: Number(g.account_cycle_limit || 0),
      image: g.icon || '',
      restockSoon: Number(g.next_time || 0) > now && Number(g.next_time || 0) - now < 24 * 3600,
    }))
    .filter((x) => !inStockOnly || x.stock > 0)
    .sort((a, b) => {
      const sa = a.stock > 0 ? 0 : 1
      const sb = b.stock > 0 ? 0 : 1
      if (sa !== sb) return sa - sb
      return (a.nextTime || Infinity) - (b.nextTime || Infinity)
    })
  return { items, updatedAt: new Date().toISOString() }
}
