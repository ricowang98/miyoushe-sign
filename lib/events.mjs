/**
 * 米游币活动检索：用米游社社区搜索接口搜帖子/公告。
 * 只做检索展示，不自动参与任何活动。
 */
import { searchPosts } from './api.mjs'

// 数字 game_id -> 米游社网页路径片段
const SEGMENTS = { 1: 'bh3', 2: 'ys', 3: 'bh2', 4: 'wd', 5: 'dby', 6: 'sr', 8: 'zzz', 9: 'hna', 10: 'planet' }

export function postUrl(gameId, postId) {
  const seg = SEGMENTS[gameId] || 'ys'
  return `https://www.miyoushe.com/${seg}/article/${postId}`
}

/**
 * @param {object} account 需要一份已登录账号（用来带 cookie）
 * @param {{q?:string, officialOnly?:boolean, limit?:number}} opts
 */
export async function searchCoinEvents(account, { q = '米游币活动', officialOnly = false, limit = 20 } = {}) {
  const data = await searchPosts(account, q, { size: 20 })
  const raw = Array.isArray(data.posts) ? data.posts : []
  return raw.map((it) => {
    const p = it.post || {}
    const f = it.forum || {}
    const ts = Number(p.created_at || 0)
    return {
      id: String(p.post_id || ''),
      title: p.subject || '(无标题)',
      url: postUrl(p.game_id ?? f.game_id, p.post_id),
      forum: f.name || '',
      date: ts ? new Date(ts * 1000).toISOString().slice(0, 10) : '',
      isOfficial: !!(p.post_status?.is_official || it.is_official_master),
      excerpt: String(p.content || '').replace(/\s+/g, ' ').trim().slice(0, 90),
      replies: Number(it.stat?.reply_num || 0),
    }
  }).filter((x) => !officialOnly || x.isOfficial).slice(0, limit)
}
