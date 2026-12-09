#!/bin/bash
set -euo pipefail

PORT="${1:-8080}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# 嘗試偵測 Mac 所有區網 IP（同時支援乙太網路與 Wi-Fi）
LAN_IPS=""
if command -v ifconfig >/dev/null 2>&1; then
  LAN_IPS="$(ifconfig | awk '/inet / && $2 != "127.0.0.1" { print $2 }' || true)"
fi

echo "=========================================="
echo "  舊款 iPad 區網 HTTP 測試伺服器"
echo "=========================================="
echo "目錄：$SCRIPT_DIR"
echo "本機網址：http://localhost:${PORT}/"
if [ -n "$LAN_IPS" ]; then
  echo "$LAN_IPS" | while IFS= read -r IP; do
    if [ -n "$IP" ]; then
      echo "iPad Safari 可嘗試開啟：http://${IP}:${PORT}/"
    fi
  done
else
  echo "無法自動偵測區網 IP，請執行 ifconfig 查詢後連線至 http://<Mac-IP>:${PORT}/"
fi
echo "按 Ctrl+C 停止伺服器"
echo "=========================================="

cd "$SCRIPT_DIR"
exec python3 "$SCRIPT_DIR/server.py" "$PORT"
