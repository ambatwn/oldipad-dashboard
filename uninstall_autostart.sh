#!/bin/bash
set -euo pipefail

PLIST_PATH="$HOME/Library/LaunchAgents/com.oldipad.dashboard.plist"
UID_NUM="$(id -u)"

if [ -f "$PLIST_PATH" ]; then
  launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  echo "✅ 已移除開機自動背景執行設定。"
else
  echo "尚未設定開機自動啟動。"
fi
