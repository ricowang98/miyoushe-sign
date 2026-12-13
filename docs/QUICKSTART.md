# 快速上手（给第一次用的人）

照着从上往下抄命令就行，不需要懂代码。全程大约 3 分钟。

> 这个工具只做一件事：每天用你自己的米游社账号，在「原神」「大别野」两个讨论区点一次签到。
> 不读你的密码，登录只靠手机 App 扫码。

---

## 第 0 步：确认电脑上有 Node.js

打开「终端」（Mac：启动台搜 Terminal；Windows：PowerShell），输入：

```bash
node -v
```

看到 `v20.11.0` 或更大的版本号就跳过下一步。

没有的话：

- **Mac**：先装 Homebrew（https://brew.sh），再 `brew install node`
- **Windows / 其他**：去 https://nodejs.org 下载 LTS 版，安装时勾选 "Add to PATH"

---

## 第 1 步：下载并安装

```bash
git clone https://github.com/ricowang98/miyoushe-sign.git
cd miyoushe-sign
npm install
npm link
```

`npm link` 之后，`mys` 这个命令才能全局使用。

> 如果 `npm link` 报权限错误（EACCES），跳过它，改用：
> `alias mys="node $(pwd)/bin/mys.mjs"`，后续命令照常写 `mys ...`。

---

## 第 2 步：扫码绑定账号

```bash
mys login
```

会弹出一张二维码图片（路径：`~/.miyoushe-sign/qr-default.png`）。
用手机上的 **米游社 App** 扫它 → 手机上点「确认登录」。

二维码约 1 分钟过期，脚本会自动刷新并重新弹一张，最多等你 10 分钟。

绑定成功后终端会显示：

```
绑定成功：default（uid xxxxxxxx）
```

想挂多个号，重复这一步，给每个号起个别名：

```bash
mys login 小号
mys login 朋友的号
```

---

## 第 3 步：装定时任务（macOS）

```bash
mys schedule
```

之后每天 08:00–23:00 之间，电脑会在随机的时间点帮你签一次。**电脑要开着**（睡眠也行，唤醒后会补）。

Linux 用 cron：

```cron
0 8-23 * * * /path/to/mys tick
```

Windows 用「任务计划程序」，每 30 分钟运行一次 `mys tick`。

---

## 第 4 步：验证

```bash
mys accounts     # 看有哪些号、今天签没签、最近一次结果
mys status       # 看服务端状态：连签天数、今日米游币、余额
```

想马上签一次，不用等随机时间：

```bash
mys sign --all
```

---

## 日常

基本不用管。偶尔想看一眼：

```bash
mys status
```

Cookie 大约 1–2 个月会过期，日志/`mys status` 会显示失败。这时运行：

```bash
mys refresh
```

如果 `mys refresh` 也失败（比如改过密码），重新扫码：

```bash
mys login default --force
```

---

## 常见问题

**二维码没弹出来？**
手动打开 `~/.miyoushe-sign/qr-default.png`（Windows 在 `C:\Users\你的用户名\.miyoushe-sign\`）。

**手机上点确认了，终端还在转？**
扫码和确认要在同一张二维码有效期内完成；过期就等它自动刷新再扫。

**提示「今天已签」？**
正常。说明服务端已经签过（可能你手动签过，或之前跑过），不会重复。

**提示触发验证码？**
米游社风控要求人工验证时，脚本会跳过并记录，不会破解。隔天再用通常就恢复。

**连签天数不对？**
`mys status` 显示的是服务端返回的连签天数，以它为准。

---

## 卸载

```bash
mys schedule --remove          # 取消定时（macOS）
rm -rf ~/.miyoushe-sign        # 删除所有账号凭证
npm unlink -g miyoushe-sign    # 移除命令（如果用 npm link 装的）
```

---

## 风险

这是违反米游社用户协议的自动化脚本，存在被风控或封号的概率。签到类行为风险相对最低，但不保证安全，请自行判断是否使用。
