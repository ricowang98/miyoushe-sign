#!/usr/bin/env bash
# miyoushe-sign 服务器端一键安装（Ubuntu / Debian / 阿里云 Linux 通用）
# 用法（root 下）：
#   bash <(curl -fsSL https://raw.githubusercontent.com/ricowang98/miyoushe-sign/main/deploy/install.sh)
set -euo pipefail

APP_DIR="/opt/miyoushe-sign"
echo "==> 设置时区为 Asia/Shanghai"
if command -v timedatectl >/dev/null 2>&1; then
  timedatectl set-timezone Asia/Shanghai 2>/dev/null || true
else
  ln -sf /usr/share/zoneinfo/Asia/Shanghai /etc/localtime 2>/dev/null || true
fi

echo "==> 安装基础工具"
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y -qq
  apt-get install -y -qq curl xz-utils ca-certificates git >/dev/null
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y curl xz git >/dev/null
elif command -v yum >/dev/null 2>&1; then
  yum install -y curl xz git >/dev/null
fi

echo "==> 安装 Node.js 22（官方二进制，免编译）"
NODE_DIR="/usr/local/node22"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  NODE_VER=$(curl -fsSL https://nodejs.org/dist/index.json | grep -o '"version":"v22[^"]*"' | head -1 | grep -o 'v22[^"]*')
  : "${NODE_VER:=v22.12.0}"
  ARCH=$(uname -m)
  [ "$ARCH" = "x86_64" ] && TARBALL="node-${NODE_VER}-linux-x64.tar.xz"
  [ "$ARCH" = "aarch64" ] && TARBALL="node-${NODE_VER}-linux-arm64.tar.xz"
  echo "    下载 ${TARBALL}"
  curl -fsSL "https://nodejs.org/dist/${NODE_VER}/${TARBALL}" -o /tmp/node.tar.xz
  rm -rf "$NODE_DIR"
  mkdir -p "$NODE_DIR"
  tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1
  rm -f /tmp/node.tar.xz
fi
ln -sf "$NODE_DIR/bin/node" /usr/local/bin/node
ln -sf "$NODE_DIR/bin/npm" /usr/local/bin/npm
export PATH="/usr/local/bin:$PATH"
echo "    node $(node -v) / npm $(npm -v)"

echo "==> 下载项目"
if [ -d "$APP_DIR/.git" ]; then
  cd "$APP_DIR" && git pull --ff-only >/dev/null 2>&1 || true
else
  rm -rf "$APP_DIR"
  git clone --depth 1 https://github.com/ricowang98/miyoushe-sign.git "$APP_DIR"
fi
cd "$APP_DIR"
echo "==> 安装依赖"
npm install --no-audit --no-fund >/dev/null

echo "==> 配置全局命令 + 每日定时"
ln -sf "$APP_DIR/bin/mys.mjs" /usr/local/bin/mys
chmod +x /usr/local/bin/mys
mkdir -p "$APP_DIR/logs"
CRON_LINE="0 8-23 * * * /usr/local/bin/node $APP_DIR/bin/mys.mjs tick >> $APP_DIR/logs/tick.log 2>&1"
RESERVE_LINE="* * * * * /usr/local/bin/node $APP_DIR/bin/mys.mjs reserve-run >> $APP_DIR/logs/reserve.log 2>&1"
( crontab -l 2>/dev/null | grep -v 'mys.mjs tick' | grep -v 'mys.mjs reserve-run' || true; echo "$CRON_LINE"; echo "$RESERVE_LINE" ) | crontab -

echo ""
echo "✅ 安装完成"
echo "   项目目录：$APP_DIR"
echo "   全局命令：mys（node $(node -v)）"
echo "   定时任务：每天 08:00-23:00 每小时跑一次 mys tick"
echo ""
echo "下一步：导入账号凭证（见聊天里的说明）"
