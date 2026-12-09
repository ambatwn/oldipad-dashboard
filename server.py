#!/usr/bin/env python3
"""
舊款 iPad 區網輕量伺服器（零外部依賴）
提供：
  - 靜態網頁檔案服務
  - GET /api/weather  -> 代抓 Open-Meteo 台北即時天氣（解決 iOS 9.3.5 HTTPS 憑證限制）
  - GET /api/notes    -> 讀取本機便利貼 / 待辦清單 (notes.json)
  - POST /api/notes   -> 新增 / 切換完成 / 刪除 / 清除已完成便利貼
"""

import http.server
import json
import os
import ssl
import sys
import threading
import time
import urllib.request

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
NOTES_FILE = os.path.join(BASE_DIR, "notes.json")
WEATHER_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude=24.8194&longitude=120.9570"
    "&current_weather=true"
    "&hourly=temperature_2m,precipitation_probability,weathercode"
    "&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
    "&forecast_days=5&timezone=Asia%2FTaipei"
)
WEATHER_CACHE_TTL = 300  # 5 分鐘快取
FX_URL = "https://open.er-api.com/v6/latest/JPY"
FX_CACHE_TTL = 1800  # 30 分鐘快取

_weather_lock = threading.Lock()
_weather_cache = {"timestamp": 0, "data": None}
_fx_lock = threading.Lock()
_fx_cache = {"timestamp": 0, "data": None}
_notes_lock = threading.Lock()


def load_notes():
    with _notes_lock:
        if not os.path.exists(NOTES_FILE):
            default_notes = [
                {
                    "id": 1,
                    "text": "可用手機或 iPad 直接新增待辦與便利貼",
                    "done": False,
                }
            ]
            save_notes_unlocked(default_notes)
            return default_notes
        try:
            with open(NOTES_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return data
        except Exception:
            pass
        return []


def save_notes_unlocked(notes):
    tmp_file = NOTES_FILE + ".tmp"
    with open(tmp_file, "w", encoding="utf-8") as f:
        json.dump(notes, f, ensure_ascii=False, indent=2)
    os.replace(tmp_file, NOTES_FILE)


def get_weather_data(force=False):
    now = time.time()
    if not force:
        with _weather_lock:
            if _weather_cache["data"] is not None and (now - _weather_cache["timestamp"]) < WEATHER_CACHE_TTL:
                return _weather_cache["data"], True

    try:
        req = urllib.request.Request(
            WEATHER_URL,
            headers={"User-Agent": "OldiPadDashboard/1.0"},
        )
        ca_bundle = "/etc/ssl/cert.pem"
        ctx = ssl.create_default_context(cafile=ca_bundle) if os.path.exists(ca_bundle) else ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=8, context=ctx) as resp:
            raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
        with _weather_lock:
            _weather_cache["timestamp"] = now
            _weather_cache["data"] = parsed
        return parsed, True
    except Exception as exc:
        with _weather_lock:
            if _weather_cache["data"] is not None:
                return _weather_cache["data"], True
        return {"error": str(exc)}, False


def get_fx_data(force=False):
    now = time.time()
    if not force:
        with _fx_lock:
            if _fx_cache["data"] is not None and (now - _fx_cache["timestamp"]) < FX_CACHE_TTL:
                return _fx_cache["data"], True

    try:
        req = urllib.request.Request(
            FX_URL,
            headers={"User-Agent": "OldiPadDashboard/1.0"},
        )
        ca_bundle = "/etc/ssl/cert.pem"
        ctx = ssl.create_default_context(cafile=ca_bundle) if os.path.exists(ca_bundle) else ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=8, context=ctx) as resp:
            raw = resp.read().decode("utf-8")
            parsed = json.loads(raw)
        with _fx_lock:
            _fx_cache["timestamp"] = now
            _fx_cache["data"] = parsed
        return parsed, True
    except Exception as exc:
        with _fx_lock:
            if _fx_cache["data"] is not None:
                return _fx_cache["data"], True
        return {"error": str(exc)}, False


class OldiPadHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = self.path.split("?", 1)
        path_only = parts[0]
        query = parts[1] if len(parts) > 1 else ""
        force = "force=1" in query

        if path_only == "/api/weather":
            data, ok = get_weather_data(force=force)
            self.send_json(200 if ok else 502, data)
            return

        if path_only == "/api/fx":
            data, ok = get_fx_data(force=force)
            self.send_json(200 if ok else 502, data)
            return

        if path_only == "/api/notes":
            notes = load_notes()
            self.send_json(200, {"notes": notes})
            return

        super().do_GET()

    def do_POST(self):
        path_only = self.path.split("?", 1)[0]
        if path_only != "/api/notes":
            self.send_json(404, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0

        if length <= 0 or length > 65536:
            self.send_json(400, {"error": "Invalid request body"})
            return

        try:
            raw = self.rfile.read(length).decode("utf-8")
            req = json.loads(raw)
        except Exception:
            self.send_json(400, {"error": "Invalid JSON"})
            return

        action = req.get("action")
        with _notes_lock:
            if not os.path.exists(NOTES_FILE):
                notes = []
            else:
                try:
                    with open(NOTES_FILE, "r", encoding="utf-8") as f:
                        notes = json.load(f)
                        if not isinstance(notes, list):
                            notes = []
                except Exception:
                    notes = []

            if action == "add":
                text = str(req.get("text", "")).strip()
                if text:
                    new_id = int(time.time() * 1000)
                    notes.insert(0, {"id": new_id, "text": text[:200], "done": False})
                    save_notes_unlocked(notes)
            elif action == "toggle":
                target_id = req.get("id")
                for item in notes:
                    if item.get("id") == target_id:
                        item["done"] = not bool(item.get("done"))
                        break
                save_notes_unlocked(notes)
            elif action == "delete":
                target_id = req.get("id")
                notes = [item for item in notes if item.get("id") != target_id]
                save_notes_unlocked(notes)
            elif action == "clear_done":
                notes = [item for item in notes if not item.get("done")]
                save_notes_unlocked(notes)
            else:
                self.send_json(400, {"error": "Unknown action"})
                return

        self.send_json(200, {"notes": notes})


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True


def main():
    port = int(os.environ.get("PORT", 8081))
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

    server = ReusableThreadingHTTPServer(("0.0.0.0", port), OldiPadHandler)
    print(f"Serving Old iPad Dashboard + API on 0.0.0.0 port {port} ...", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n伺服器已停止。")
        server.server_close()


if __name__ == "__main__":
    main()
