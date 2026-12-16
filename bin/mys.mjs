#!/usr/bin/env node
/**
 * mys —— 米游社每日签到（多账号）
 *
 *   mys login [别名]        扫码绑定一个账号（别名默认 default）
 *   mys accounts            列出已保存的账号
 *   mys status [别名]       查看今天的随机计划与签到状态
 *   mys sign [--all] [--force] [别名...]  立即签到
 *   mys tick                定时器入口：只签「到点且今天还没签」的账号
 *   mys remove <别名>       删除本地账号凭证
 *   mys schedule [--remove] 安装/移除 macOS 定时任务（08:00–23:00 每小时检查）
  mys forums [别名]        查看某账号每天签到哪些板块
  mys forums set [别名] <板块...>  设置每天签到的板块
  mys reserve <别名> <周边>        预约一件周边（余额不足不能约，到点自动兑换）
  mys reserve list              查看所有预约
  mys reserve cancel <别名>     取消预约
  mys reserve-run               调度器入口（每分钟调用，到点抢兑）
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import QRCode from 'qrcode'
import {
  listAliases, loadAccount, removeAccount, saveAccount, validateAlias,
  HOME, hhmm, localDate, minutesNow, planFor,
} from '../lib/accounts.mjs'
import { loginAccount, tickAccount, serverState, refreshAccount } from '../lib/sign.mjs'
import { startServer } from '../lib/server.mjs'
import { searchCoinEvents } from '../lib/events.mjs'
import { exchangeNews } from '../lib/shop.mjs'
import { FORUM_LIST, DEFAULT_SIGN_FORUMS, forumName } from '../lib/crypto.mjs'
import { getReservation, clearReservation, listReservations, reserveGoods, runReservations } from '../lib/reserve.mjs'

const argv = process.argv.slice(2)
const cmd = argv[0]
const flags = new Set(argv.filter((a) => a.startsWith('--')))
const args = argv.slice(1).filter((a) => !a.startsWith('--'))

const log = (...a) => console.log(...a)

function usage() {
  log(`用法：
  mys login [别名]                    扫码绑定账号（别名默认 default）
  mys accounts                        列出账号
  mys status [别名]                   今天的计划与状态
  mys sign [--all] [--force] [别名...] 立即签到（--force 忽略时间窗）
  mys refresh [别名...]               用 stoken 续 cookie（不用扫码）
  mys events [关键词] [--official]    检索米游币活动帖子（默认关键词：米游币活动）
  mys exchange [别名] [--in-stock]   米游币兑换中心 · 周边资讯（含兑换预估天数）
  mys tick                            定时器入口（只签到点的账号）
  mys note <别名> <备注>              给账号改备注
  mys remove <别名>                   删除账号
  mys serve [--port=7799] [--lan]     启动本机网页控制台（默认只监听 127.0.0.1）
                        [--shared]    启动共享版：0.0.0.0 + 多用户隔离（朋友各看各的）
  mys schedule [--remove]             安装/移除每日定时任务
  mys export                          导出账号凭证（base64，用于 GitHub Actions Secret）
  mys import-bundle                   从 stdin 导入 mys export 的内容

账号数据目录：${HOME}（可用环境变量 MYS_HOME 覆盖）`)
}

function requireAlias() {
  const alias = args[0]
  if (!alias) throw new Error('需要指定账号别名，例如：mys login 小号')
  return validateAlias(alias)
}

async function cmdLogin() {
  const alias = validateAlias(args[0] || 'default')
  if (listAliases().includes(alias) && !flags.has('--force')) {
    throw new Error(`账号「${alias}」已存在。换个别名，或加 --force 覆盖。`)
  }
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 })
  const qrFile = path.join(HOME, `qr-${alias}.png`)
  const account = await loginAccount(alias, {
    onQr: async (url, round) => {
      await QRCode.toFile(qrFile, url, { width: 460, margin: 2 })
      if (process.platform === 'darwin') execFile('open', [qrFile], () => {})
      log(round === 1
        ? `二维码已生成：${qrFile}（已尝试打开）`
        : `二维码已刷新（第 ${round} 次）`)
      log('请用「米游社」App 扫码，并在手机上点确认。')
    },
  })
  try { fs.unlinkSync(qrFile) } catch { /* ignore */ }
  log(`绑定成功：${alias}（uid ${account.uid}）`)
}

function cmdAccounts() {
  const aliases = listAliases()
  if (!aliases.length) return log('还没有账号，先运行：mys login')
  log('别名\t备注\tUID\t\t今天\t\t最近结果')
  for (const alias of aliases) {
    const a = loadAccount(alias)
    const plan = a.plan?.date === localDate() ? a.plan : null
    const today = plan ? `${plan.done ? '已签' : '待签'} ${hhmm(plan.minute)}` : '待安排'
    const last = a.last ? `${a.last.ok ? '✓' : '✗'} ${new Date(a.last.at).toLocaleString('zh-CN')}` : '—'
    log(`${alias}\t${a.note || ''}\t${a.uid || '?'}\t\t${today}\t\t${last}`)
  }
}

async function cmdStatus() {
  const aliases = args.length ? args.map(validateAlias) : listAliases()
  if (!aliases.length) return log('还没有账号，先运行：mys login')
  for (const alias of aliases) {
    const a = loadAccount(alias)
    const plan = planFor(a, undefined, undefined, localDate())
    let server = null
    try { server = await serverState(a) } catch (e) { /* 离线也显示计划 */ }
    const state = server
      ? `服务端：${server.done ? '已签到' : '未签到'}，连签 ${server.streak} 天，今日 +${server.coins.got}，余额 ${server.coins.total}`
      : `服务端：查询失败`
    log(`${alias}（uid ${a.uid || '?'}）计划 ${hhmm(plan.minute)}${plan.done ? '（已完成）' : ''}\n  ${state}`)
    if (a.last) log(`  最近：${a.last.ok ? '成功' : '失败'} · ${a.last.message}`)
  }
}

async function signOne(alias, force) {
  const r = await tickAccount(alias, { force })
  if (r.skipped) {
    log(`${alias}: 跳过（${r.reason}）`)
    return { alias, skipped: true }
  }
  for (const x of r.results) log(`${alias}: ${x.forum} ${x.message}`)
  if (r.state) log(`${alias}: 今日 +${r.state.coins.got} 币，余额 ${r.state.coins.total}`)
  return { alias, ok: r.results.every((x) => x.ok) }
}

async function cmdSign() {
  const force = flags.has('--force')
  const all = flags.has('--all') || args.length === 0
  const aliases = all ? listAliases() : args.map(validateAlias)
  if (!aliases.length) return log('还没有账号，先运行：mys login')
  for (const alias of aliases) {
    try { await signOne(alias, force) } catch (e) { log(`${alias}: 失败（${e.message}）`) }
    await new Promise((r) => setTimeout(r, 1500 + Math.random() * 2000))
  }
}

async function cmdTick() {
  const aliases = listAliases()
  if (!aliases.length) return
  for (const alias of aliases) {
    try {
      const r = await tickAccount(alias)
      if (r.skipped) log(`${alias}: ${r.reason}`)
      else log(`${alias}: 已签到（${r.results.map((x) => `${x.forum}${x.message}`).join('，')}）`)
    } catch (e) {
      log(`${alias}: 失败（${e.message}）`)
    }
    await new Promise((r) => setTimeout(r, 1500 + Math.random() * 2000))
  }
}

async function cmdRefresh() {
  const aliases = args.length ? args.map(validateAlias) : listAliases()
  if (!aliases.length) return log('还没有账号，先运行：mys login')
  for (const alias of aliases) {
    try {
      await refreshAccount(alias)
      log(`${alias}: 换票成功`)
    } catch (e) {
      log(`${alias}: 换票失败（${e.message}）—— 如果 stoken 也失效了，用 mys login ${alias} --force 重新扫码`)
    }
  }
}

async function cmdExport() {
  const aliases = listAliases()
  if (!aliases.length) throw new Error('还没有账号')
  const bundle = {}
  for (const alias of aliases) bundle[alias] = loadAccount(alias)
  process.stderr.write(`导出 ${aliases.length} 个账号的凭证到 stdout（base64）。\n`)
  process.stderr.write('这段内容等同于账号登录状态，只能放进 GitHub Secrets，不要发给任何人。\n')
  process.stdout.write(Buffer.from(JSON.stringify(bundle), 'utf8').toString('base64') + '\n')
}

async function cmdImportBundle() {
  const chunks = []
  for await (const c of process.stdin) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) throw new Error('stdin 为空：应传入 mys export 的输出')
  const bundle = JSON.parse(Buffer.from(text, 'base64').toString('utf8'))
  let n = 0
  for (const [alias, acct] of Object.entries(bundle)) {
    if (!acct || typeof acct !== 'object' || !acct.stoken) continue
    acct.alias = alias
    saveAccount(acct)
    n += 1
  }
  log(`已导入 ${n} 个账号：${Object.keys(bundle).join(', ')}`)
}

async function cmdEvents() {
  const aliases = listAliases()
  if (!aliases.length) throw new Error('还没有账号，先运行：mys login')
  const q = args.join(' ').trim() || '米游币活动'
  const officialOnly = flags.has('--official')
  const items = await searchCoinEvents(loadAccount(aliases[0]), { q, officialOnly })
  log(`搜索「${q}」${officialOnly ? '（只看官方）' : ''}：${items.length} 条`)
  for (const it of items) {
    log(`- ${it.isOfficial ? '[官方] ' : ''}${it.title}`)
    log(`    ${it.forum} · ${it.date} · 回复 ${it.replies}`)
    log(`    ${it.url}`)
  }
}

async function cmdExchange() {
  const aliases = listAliases()
  if (!aliases.length) throw new Error('还没有账号，先运行：mys login')
  const alias = args[0] || aliases[0]
  const account = loadAccount(alias) // 不存在会抛错
  const r = await exchangeNews(account, { inStockOnly: flags.has('--in-stock') })
  const fmt = (t) => t ? new Date(t * 1000).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'
  log(`米游币兑换中心 · 周边（${r.items.length} 件）｜余额 ${r.balance} 币 · 连签 ${r.streak} 天 · 今日 +${r.dailyNow} · 明天 +${r.dailyNext}`)
  for (const it of r.items) {
    const state = it.stock > 0 ? `有货 ${it.stock}` : (it.nextTime ? `缺货 · 下次补货 ${fmt(it.nextTime)}` : '缺货')
    const aff = it.need <= 0 ? '已可兑换' : (it.days == null ? `还差 ${it.need} 币 · 10 年以上` : `还差 ${it.need} 币 · 约 ${it.days} 天`)
    log(`- ${it.name} | ${it.price} 币 | ${state}${it.limit ? ` | 限兑 ${it.limit}` : ''} | ${aff}`)
  }
}

function resolveForum(value) {
  const v = String(value).trim()
  const byId = FORUM_LIST.find((f) => f.id === v)
  if (byId) return byId.id
  const byName = FORUM_LIST.find((f) => f.name === v || f.name.includes(v))
  if (byName) return byName.id
  throw new Error(`无法识别的板块：${value}（用编号或名字，如 1 / 崩坏3）`)
}

function cmdForums() {
  const aliases = listAliases()
  if (!aliases.length) throw new Error('还没有账号，先运行：mys login')
  if (args[0] === 'set') {
    const rest = args.slice(1)
    let alias = aliases[0]
    let items = rest
    if (rest.length && aliases.includes(rest[0])) { alias = rest[0]; items = rest.slice(1) }
    if (!items.length) throw new Error('请给出要签到的板块，例如：mys forums set 原神 大别野 崩坏3')
    const account = loadAccount(alias)
    account.signForums = items.map(resolveForum)
    saveAccount(account)
    log(`${alias} 每天签到板块：${account.signForums.map(forumName).join('、')}`)
    return
  }
  const alias = args[0] && aliases.includes(args[0]) ? args[0] : aliases[0]
  const account = loadAccount(alias)
  const sel = new Set((account.signForums || DEFAULT_SIGN_FORUMS).map(String))
  log(`${alias} 的签到板块（✓ = 每天签到）：`)
  for (const f of FORUM_LIST) {
    log(`  ${sel.has(f.id) ? '✓' : ' '}  ${f.id}  ${f.name}`)
  }
  log('')
  log(`修改：mys forums set ${alias} 原神 大别野 崩坏3`)
}

function fmtLocal(sec) {
  return sec ? new Date(sec * 1000).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'
}

async function cmdReserve() {
  if (args[0] === 'list') {
    const list = listReservations()
    if (!list.length) return log('没有预约')
    for (const r of list) {
      log(`- ${r.alias}：${r.name} | ${r.price} 币 | 补货 ${fmtLocal(r.nextTime)} | ${r.status}`)
    }
    return
  }
  if (args[0] === 'cancel') {
    const alias = args[1]
    if (!alias) throw new Error('用法：mys reserve cancel <别名>')
    const r = getReservation(alias)
    if (!r) throw new Error(`${alias} 没有预约`)
    clearReservation(alias)
    log(`已取消 ${alias} 的预约：${r.name}`)
    return
  }
  const alias = args[0]
  const keyword = args.slice(1).join(' ').trim()
  if (!alias || !keyword) throw new Error('用法：mys reserve <别名> <周边名字或编号>')
  const r = await reserveGoods(alias, keyword)
  log(`已预约：${r.name}（${r.price} 币，补货 ${fmtLocal(r.nextTime)}）`)
  log('到点会自动兑换；期间该账号不能再约别的。取消：mys reserve cancel ' + alias)
}

async function cmdReserveRun() {
  const results = await runReservations()
  if (!results.length) return log('没有待处理的预约')
  for (const r of results) {
    log(`${r.alias}：${r.status}${r.reason ? '（' + r.reason + '）' : ''}${r.name ? ' · ' + r.name : ''}`)
  }
}

function cmdNote() {
  const alias = requireAlias()
  const note = args.slice(1).join(' ').trim()
  const a = loadAccount(alias)
  a.note = note.slice(0, 60)
  saveAccount(a)
  log(note ? `${alias} 的备注已改为：${a.note}` : `已清除 ${alias} 的备注`)
}

function cmdRemove() {
  const alias = requireAlias()
  removeAccount(alias)
  log(`已删除账号：${alias}`)
}

async function cmdServe() {
  const portFlag = argv.find((a) => a.startsWith('--port='))
  const port = portFlag ? Number(portFlag.split('=')[1]) : 7799
  const lan = flags.has('--lan')
  const shared = flags.has('--shared')
  const token = crypto.randomBytes(16).toString('hex')
  // owner 密钥持久化：重启后不变（否则每次重启管理入口链接就变了）
  let ownerSecret = ''
  if (shared) {
    const secretFile = path.join(HOME, 'owner-secret')
    try { ownerSecret = fs.existsSync(secretFile) ? fs.readFileSync(secretFile, 'utf8').trim() : '' } catch { ownerSecret = '' }
    if (!ownerSecret) {
      ownerSecret = crypto.randomBytes(16).toString('hex')
      fs.writeFileSync(secretFile, ownerSecret, { mode: 0o600 })
      try { fs.chmodSync(secretFile, 0o600) } catch { /* ignore */ }
    }
  }
  const host = shared || lan ? '0.0.0.0' : '127.0.0.1'

  let started = null
  for (let i = 0; i < 10 && !started; i += 1) {
    try {
      started = await startServer({ token, port: port + i, host, shared, ownerSecret })
    } catch (e) {
      if (e.code !== 'EADDRINUSE' || portFlag) throw e
    }
  }
  if (!started) throw new Error(`端口 ${port} 起 10 个都被占用`)
  const actual = started.port
  log('')
  if (shared) {
    log(`分享链接（朋友用，各自绑定自己的号）：http://<你的公网IP>:${actual}/`)
    log(`你自己的管理入口：http://<你的公网IP>:${actual}/?owner=${ownerSecret}`)
    log(`本机 owner 入口：http://127.0.0.1:${actual}/?owner=${ownerSecret}`)
    log('注意：共享版不需要 token，任何人打开分享链接都能注册；owner 密钥只有你能进自己的账号。')
    log('记得在阿里云安全组里放行这个端口。')
  } else {
    log(`本机打开：http://127.0.0.1:${actual}/?token=${token}`)
    if (lan) {
      const nets = os.networkInterfaces()
      for (const name of Object.keys(nets)) {
        for (const n of nets[name] || []) {
          if (n.family === 'IPv4' && !n.internal) log(`局域网：http://${n.address}:${actual}/?token=${token}`)
        }
      }
      log('注意：--lan 会把控制台暴露到局域网，令牌等同于密码，用完请 Ctrl+C 关闭。')
    }
  }
  if (flags.has('--open') && process.platform === 'darwin') {
    execFile('open', [`http://127.0.0.1:${actual}/${shared ? `?owner=${ownerSecret}` : `?token=${token}`}`], () => {})
  }
  log('按 Ctrl+C 退出。')
  await new Promise(() => {})
}

function cmdSchedule() {
  if (process.platform !== 'darwin') throw new Error('schedule 目前只支持 macOS')
  const label = 'com.miyoushe.sign'
  const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', `${label}.plist`)
  if (flags.has('--remove')) {
    // 注意：bootout 必须带 plist 目标，否则会把整个 GUI 会话域都踢掉
    execFile('launchctl', ['bootout', `gui/${process.getuid()}`, plistPath], () => {
      try { fs.unlinkSync(plistPath) } catch { /* ignore */ }
    })
    log('定时任务已移除')
    return
  }
  const node = process.execPath
  const script = new URL(import.meta.url).pathname
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const hours = Array.from({ length: 16 }, (_, i) => i + 8)
  const slots = hours.map((h) => ({ h, m: 0 }))
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array><string>${esc(node)}</string><string>${esc(script)}</string><string>tick</string></array>
  <key>StartCalendarInterval</key>
  <array>
${slots.map(({ h, m }) => `    <dict><key>Hour</key><integer>${h}</integer><key>Minute</key><integer>${m}</integer></dict>`).join('\n')}
  </array>
  <key>StandardOutPath</key><string>${esc(path.join(HOME, 'tick.log'))}</string>
  <key>StandardErrorPath</key><string>${esc(path.join(HOME, 'tick.err.log'))}</string>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`
  fs.mkdirSync(path.dirname(plistPath), { recursive: true })
  fs.writeFileSync(plistPath, plist)
  execFile('launchctl', ['bootout', `gui/${process.getuid()}`, plistPath], () => {
    execFile('launchctl', ['bootstrap', `gui/${process.getuid()}`, plistPath], (err, _o, stderr) => {
      if (err) log(`加载定时任务失败：${stderr || err.message}`)
      else log('定时任务已安装：每天 08:00–23:00 每小时检查一次（到点才签）')
    })
  })
}

async function main() {
  switch (cmd) {
    case 'login': return cmdLogin()
    case 'accounts': return cmdAccounts()
    case 'status': return cmdStatus()
    case 'sign': return cmdSign()
    case 'tick': return cmdTick()
    case 'refresh': return cmdRefresh()
    case 'forums': return cmdForums()
    case 'reserve': return cmdReserve()
    case 'reserve-run': return cmdReserveRun()
    case 'events': return cmdEvents()
    case 'exchange': return cmdExchange()
    case 'note': return cmdNote()
    case 'export': return cmdExport()
    case 'import-bundle': return cmdImportBundle()
    case 'remove': return cmdRemove()
    case 'serve': return cmdServe()
    case 'schedule': return cmdSchedule()
    case undefined:
    case 'help':
    case '--help': return usage()
    default: throw new Error(`未知命令：${cmd}\n运行 mys --help 查看用法`)
  }
}

main().catch((e) => {
  console.error(e.message || e)
  process.exit(1)
})
