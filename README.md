# miyoushe-sign

米游社（miHoYo BBS）每日签到命令行工具。**多账号**、**每天随机时间**、只签「原神」和「大别野」两个讨论区。

- 只走 App 扫码登录：不接触密码、不读浏览器 Cookie
- 多账号：一个别名一个账号，扫码绑定，互不影响
- 每天在 08:00–23:00 之间随机挑时间点，避免固定时刻
- 凭证只存在本机 `~/.miyoushe-sign/accounts/*.json`（权限 600）
- 不做看帖 / 点赞 / 分享——米游社当前不提供这些任务，刷了也没有奖励

> 第一次用、或者要发给朋友：看 [docs/QUICKSTART.md](docs/QUICKSTART.md)，照着抄命令即可。

## 安装

需要 Node.js ≥ 20.11。

```bash
# 从源码目录安装（本地开发/分享给朋友）
git clone https://github.com/ricowang98/miyoushe-sign.git && cd miyoushe-sign
npm install
npm link          # 之后全局可用 mys

# 或发布到 npm 后
npm install -g miyoushe-sign
```

## 快速开始

```bash
mys login                 # 绑定第一个账号（别名默认 default）
mys login 小号            # 再绑一个账号，别名自定义
mys accounts              # 看所有账号
mys status                # 看今天的随机计划与服务端状态
mys sign --all            # 立即给所有账号签一次（已签的会跳过）
mys tick                  # 定时器入口：只签「到点且今天没签」的账号
mys serve                 # 打开本机网页控制台（推荐给不想用终端的人）
```

扫码时会生成二维码图片并自动打开，用「米游社」App 扫码并在手机上确认；二维码约 1 分钟过期，脚本会自动刷新，最多等 10 分钟。

## 网页控制台

```bash
mys serve                 # 默认 http://127.0.0.1:7799
mys serve --port=8080     # 换端口
mys serve --lan           # 允许局域网访问（手机在同一 Wi-Fi 下可用）
```

双击 `启动签到控制台.command` 也可以直接启动（会自动找 Node、首次自动装依赖、打开浏览器；关闭终端窗口即停止）。

启动后终端会打印一条带令牌的地址，例如：

```
http://127.0.0.1:7799/?token=9f3c...
```

浏览器打开后可以：

- 看到所有账号、今天的随机计划、连签与米游币余额
- 点「立即签到」补签一次
- 点「生成二维码」绑定新账号（扫码后账号自动出现在列表里）
- 每个账号卡片上有「改备注」：给账号起个人类友好的名字（别名不变，卡片标题显示备注）
- 每个账号卡片上有「解除绑定」：二次确认后删除本地凭证（服务端的账号不受影响，重新扫码即可再绑）

### 安全设计

- 只监听 `127.0.0.1`，不带令牌的请求一律 401（令牌每次启动随机生成，只打印在终端）
- 二维码**只在点按钮后按需生成**，以 data URL 形式存在内存里，不落盘、不自动用预览打开，一分钟过期自动刷新
- 所有接口只返回状态，不返回 `stoken` / `cookie_token` / `ltoken`
- 页面不引用任何外部资源，响应带 CSP、`X-Frame-Options: DENY`、`no-store`
- `--lan` 会把控制台暴露到局域网，令牌等同于密码，用完请 `Ctrl+C` 关闭

## 多账号

每个账号独立保存：

```
~/.miyoushe-sign/accounts/main.json
~/.miyoushe-sign/accounts/小号.json
```

每个账号有自己的随机时间点、连签状态和最近一次执行结果。`mys sign 小号` 可只操作某一个。

删除某个账号：

```bash
mys note main 我的大号   # 给账号改备注（卡片标题会显示它）
mys remove 小号
```

## 米游币活动检索

```bash
mys events                    # 默认关键词「米游币活动」
mys events 抽抽乐 --official  # 自定义关键词，只看官方帖
```

控制台里也有一张「米游币活动检索」卡片：关键词 + 「只看官方」勾选 + 搜索。
结果可以点标题直接打开米游社原帖（只检索展示，不自动参与任何活动）。

## 米游币兑换 · 周边资讯

```bash
mys exchange            # 兑换中心的实物周边（价格 / 库存 / 下次补货时间）
mys exchange --in-stock # 只看现在有货的
```

数据来自米游社兑换中心的 `goods/list` 接口，只保留 **type=1 的实物周边**（挂件、徽章、护身符等），
过滤掉了 type=2 的游戏虚拟道具。控制台里对应一张「米游币兑换 · 周边资讯」卡片，页面加载时自动拉取，
带「只看有货」开关。

## 随机时间怎么来的

- 每个账号每天第一次被 `mys tick` 检查时，在 08:00–23:00 之间抽一个分钟数，存进该账号的 `plan`
- 当天再次检查：未到点直接退出；到点且没签才签
- 签之前会先问服务端是否已签，避免重复签

所以实际签到时刻 = 抽中的时间点之后最近的一次定时检查。

## 定时（macOS）

```bash
mys schedule          # 安装 launchd 任务：08:00–23:00 每小时检查一次
mys schedule --remove # 移除
```

日志：`~/.miyoushe-sign/tick.log`。

Linux 可以把 `mys tick` 交给 cron，例如 `0 8-23 * * * mys tick`。

## 睡眠/离线时的行为

- 电脑不在线（睡眠、关机、断网）时**不会**做任何事，也不会强制唤醒电脑
- 电脑恢复在线后会补签：launchd 会把睡眠期间错过的整点 `mys tick` 补跑一次；
  登录/唤醒后第一次运行也会检查——只要过了当天的随机时间点且今天还没签，就立刻签到
- 已经签过（或服务端显示今天已签）则跳过，不会重复
- 只限当天补签：米游社不能补过去日期的签到，整天不在线就会漏掉那天

`mys schedule` 安装的定时是 08:00–23:00 的整点；当天随机时间点抽在 08:00–22:59。

> GitHub Actions 的云端定时**不可用**：换票接口（passport-api）能通，但签到用的 `bbs-api.miyoushe.com`
> 从 GitHub 的海外 runner 连接超时，签不了。试过之后已把 workflow 和仓库里的 secret 删掉。

## 凭证维护

- `stoken` 是长期凭证；`cookie_token` 约 1–2 个月过期
- Cookie 过期后：`mys refresh`（或 `mys refresh 小号`）用 stoken 重新换票，不用扫码
- stoken 也失效时：`mys login <别名> --force` 重新扫码（旧凭证会被覆盖）

## 环境变量

| 变量 | 作用 | 默认 |
|---|---|---|
| `MYS_HOME` | 数据目录 | `~/.miyoushe-sign` |

## 风险与边界

- 这是违反米游社用户协议的自动化，存在风控/封号概率；签到类行为风险相对最低，但不保证安全。请自行判断是否使用。
- 触发图形验证码（retcode 1034）时会记录失败，脚本不破解验证码。
- 米游社的每日任务表会变：本工具只做签到；如果哪天官方恢复点赞/分享任务，需要另行扩展。
- salt / 客户端版本与米游社 App 版本绑定，官方更新后可能需要同步更新 `lib/crypto.mjs` 与 `lib/api.mjs` 里的常量。

## 结构

```
bin/mys.mjs      命令行入口（login / accounts / status / sign / tick / refresh / remove / schedule）
lib/api.mjs      passport 与 BBS 接口封装
lib/crypto.mjs   DS 签名
lib/accounts.mjs 账号存储与随机计划
lib/sign.mjs     签到与换票逻辑
```

## License

MIT
