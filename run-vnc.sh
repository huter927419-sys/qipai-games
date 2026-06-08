#!/usr/bin/env bash
# 一键启动棋牌乐：构建前端 + 单端口托管(页面+WS) + 在 VNC 桌面(:1)自动打开浏览器
# 用法：  bash run-vnc.sh        （默认端口 8080；保持此终端开启即服务运行中）
#        PORT=9000 bash run-vnc.sh
set -e
cd "$(dirname "$0")"
PORT="${PORT:-8080}"

# 首次或源码变更后构建
if [ ! -f dist/index.html ]; then
  echo "[1/3] 构建前端…"
  npm run build
else
  echo "[1/3] 已有构建产物 dist/（如改了源码可先 npm run build）"
fi

URL="http://localhost:${PORT}"
echo "[2/3] 将在 VNC 桌面(:1) 打开浏览器：${URL}"
# 服务起来后再开浏览器（后台）
( sleep 2
  if command -v firefox >/dev/null 2>&1; then
    DISPLAY=:1 firefox --new-window "$URL" >/dev/null 2>&1 &
  elif command -v chromium >/dev/null 2>&1; then
    DISPLAY=:1 chromium "$URL" >/dev/null 2>&1 &
  fi
) &

echo "[3/3] 启动服务（前台运行，Ctrl+C 或关闭终端即停止）"
echo "      浏览器访问： ${URL}"
echo "      联机多节点可加： REDIS_URL=redis://localhost:6379 NODE_ID=nodeA"
exec env PORT="$PORT" node server/index.js
