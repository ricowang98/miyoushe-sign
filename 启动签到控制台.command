#!/bin/bash
# 米游社签到 · 启动本机控制台
# 双击即可：会启动本地服务并打开浏览器。关闭这个窗口就停止。

cd "$(dirname "$0")" || exit 1

pause() {
  echo
  read -n 1 -s -r -p "按任意键关闭窗口…"
  echo
}

# 1) 找 Node.js：优先 PATH，其次常见安装位置
NODE_BIN="$(command -v node 2>/dev/null || true)"
if [ -z "$NODE_BIN" ]; then
  for candidate in \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "$HOME/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node"; do
    if [ -x "$candidate" ]; then NODE_BIN="$candidate"; break; fi
  done
fi

if [ -z "$NODE_BIN" ]; then
  echo "没有找到 Node.js。"
  echo "请先安装：https://nodejs.org  （或 brew install node）"
  pause
  exit 1
fi

# 2) 首次运行自动装依赖
if [ ! -d node_modules ]; then
  echo "首次运行，正在安装依赖…"
  NPM_BIN="$(dirname "$NODE_BIN")/npm"
  if [ -x "$NPM_BIN" ]; then
    "$NPM_BIN" install --no-audit --no-fund || { echo "依赖安装失败。"; pause; exit 1; }
  else
    echo "缺少 node_modules 且找不到 npm，请手动执行：npm install"
    pause
    exit 1
  fi
fi

# 3) 启动控制台（自动打开浏览器）
echo "正在启动米游社签到控制台…"
echo "浏览器会自动打开；地址里带访问令牌，不要发给别人。"
echo "关闭本窗口（或按 Ctrl+C）即停止服务。"
echo

if [ "$(uname)" = "Darwin" ]; then
  "$NODE_BIN" bin/mys.mjs serve --open
else
  "$NODE_BIN" bin/mys.mjs serve
fi

pause
