"""Loopback-only UI for the two practice CLIs. No direct access to deal files."""

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
from urllib.parse import unquote
import webbrowser


HERE = Path(__file__).resolve().parent
WEB = HERE / "web"
TABLES = {"13": "holdem.py", "alpha": "holdem_postflop.py"}
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
}
METRICS = {
    "state", "updated_at", "hands", "target", "epoch", "steps", "speed",
    "entropy", "kl", "value_mse", "width", "gpu", "stage", "eval_done",
    "eval_total", "best_delta_bb100", "stale", "synced_at",
    "latest_delta", "latest_lo", "latest_hi", "latest_hands", "latest_n",
    "holdout_delta", "holdout_lo", "holdout_hi", "holdout_n", "stop_reason",
    "arm", "seed_index", "arm_hands", "arm_target", "round", "eval_hands",
    "eval_target", "passed", "deployed", "evaluating_holdout",
}


def training_status(path):
    """Project an optional local snapshot onto the public dashboard schema."""
    if path is None:
        return {"enabled": False}
    waiting = {"enabled": True, "state": "waiting"}
    try:
        if not path.is_file() or path.stat().st_size > 1024 * 1024:
            return waiting
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError, RecursionError):
        return waiting
    if not isinstance(data, dict):
        return waiting
    result = {}
    for key in METRICS.intersection(data):
        value = data[key]
        if key in ("passed", "deployed", "evaluating_holdout") and value is not None:
            if not isinstance(value, bool):
                continue
        if (value is None or isinstance(value, (str, int))
                or isinstance(value, float) and math.isfinite(value)):
            result[key] = value
    return {"enabled": True, **result} if result else waiting


def arguments(body):
    """Accept only literal CLI arguments, never paths or shell commands."""
    if not isinstance(body, dict):
        raise ValueError("需要 JSON 对象")
    table, op = body.get("table"), body.get("op")
    if not isinstance(table, str) or table not in TABLES:
        raise ValueError("请选择 13桌或阿尔法咖喱桌")
    args = [op]
    allowed = {"op", "table"}
    if op == "act":
        allowed.update(("action", "turn"))
        turn, move = body.get("turn"), body.get("action")
        if not isinstance(turn, str) or not re.fullmatch("[a-f0-9]{16}", turn):
            raise ValueError("回合编号无效，请刷新牌桌")
        args.extend((turn, move))
        if move in ("bet", "raise"):
            allowed.add("amount")
            amount = body.get("amount")
            if type(amount) is not int or not 0 < amount < 2**53:
                raise ValueError("下注金额必须是正整数")
            args.append(str(amount))
        elif move not in ("call", "check", "fold", "allin"):
            raise ValueError("请选择合法动作")
    elif op == "verify":
        patterns = {"commitment": "[a-f0-9]{64}", "proof": "[0-9][a-zA-Z0-9|,.-]{1,2047}"}
        if "moves" in body:
            patterns["moves"] = "[a-z][a-z0-9,-]{0,8191}"
        allowed.update(patterns)
        for field, pattern in patterns.items():
            value = body.get(field)
            if not isinstance(value, str) or not re.fullmatch(pattern, value):
                raise ValueError("核验凭据不完整或格式错误")
            args.append(value)
    elif op not in ("start", "show", "balance", "rebuy"):
        raise ValueError("不支持的操作")
    if body.keys() - allowed:
        raise ValueError("请求含多余参数")
    return table, args


def run_cli(room, table, args):
    command = [
        sys.executable, "-E", "-S", "-X", "utf8", "-B", str(HERE / TABLES[table]),
        "--state-dir", str(room), *args,
    ]
    try:
        result = subprocess.run(
            command, capture_output=True, timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        payload = json.loads(result.stderr if result.returncode else result.stdout)
    except subprocess.TimeoutExpired:
        return 504, {"error": "牌桌响应超时，请先刷新查看当前回合"}
    except (OSError, ValueError):
        return 500, {"error": "无法获取牌桌响应，请检查安装和练习目录"}
    if result.returncode:
        return 409, {"error": payload.get("error", "操作失败，请刷新牌桌")}
    return 200, payload


class Server(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can silently attach a second practice room to the
    # same browser URL. Keep that URL bound to exactly one live server.
    allow_reuse_address = not hasattr(socket, "SO_EXCLUSIVEADDRUSE")

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def __init__(self, room, port, training_file=None):
        self.room = Path(room).resolve()
        self.training_file = training_file
        self.locks = {name: threading.Lock() for name in TABLES}
        self.last = {}
        super().__init__(("127.0.0.1", port), Handler)

    def game(self, body):
        table, args = arguments(body)
        with self.locks[table]:
            status, payload = run_cli(self.room, table, args)
            if status != 200:
                return status, payload
            if payload.get("done") is True:
                self.last[table] = payload
            elif args[0] in ("rebuy", "start"):
                self.last.pop(table, None)
            elif args[0] == "show" and payload.get("active") is False:
                last = self.last.get(table)
                if (last and last["hand"] == payload["last_completed"]
                        and last["ledger"] == payload["ledger"]):
                    payload["last_result"] = last
            return status, payload


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def log_message(self, fmt, *args):
        # Never log client URLs, actions or receipts.
        pass

    def reply(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", (
            "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; font-src 'self' data:; "
            "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        ))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_json(self, status, data):
        self.reply(status, "application/json; charset=utf-8", json.dumps(data).encode("utf-8"))

    def same_origin(self):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if port == 80:
            hosts.update(("127.0.0.1", "localhost"))
        host = self.headers.get("Host")
        return (
            host in hosts and len(self.headers.get_all("Host")) == 1
            and self.headers.get_all("Origin", []) in ([], [f"http://{host}"])
        )

    def do_GET(self):
        if not self.same_origin():
            return self.send_json(403, {"error": "仅允许本机同源访问"})
        path = unquote(self.path.partition("?")[0])
        if path == "/api/training":
            return self.send_json(200, training_status(self.server.training_file))
        if path == "/":
            path = "/index.html"
        if re.fullmatch(r"(/[\w-][\w.-]*)+", path):
            try:
                root = WEB.resolve()
                asset = (root / path[1:]).resolve()
                mime = TYPES.get(asset.suffix.lower())
                if mime and root in asset.parents and asset.is_file():
                    return self.reply(200, mime, asset.read_bytes())
            except (OSError, RuntimeError):
                pass
        self.send_json(404, {"error": "找不到资源"})

    do_HEAD = do_GET

    def do_POST(self):
        if not self.same_origin() or self.headers.get_all("X-Holdem") != ["1"]:
            return self.send_json(403, {"error": "请在本机牌桌页面中操作"})
        if self.path != "/api/game":
            return self.send_json(404, {"error": "找不到接口"})
        if self.headers.get_content_type() != "application/json":
            return self.send_json(415, {"error": "请发送 JSON 请求"})
        lengths = self.headers.get_all("Content-Length", [])
        if ("Transfer-Encoding" in self.headers or len(lengths) != 1
                or not re.fullmatch("[0-9]{1,5}", lengths[0]) or int(lengths[0]) > 16384):
            return self.send_json(413, {"error": "请求大小无效"})
        try:
            data = json.loads(self.rfile.read(int(lengths[0])).decode("utf-8"))
        except (ValueError, RecursionError):
            return self.send_json(400, {"error": "JSON 格式错误"})
        try:
            status, payload = self.server.game(data)
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        self.send_json(status, payload)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state-dir", type=Path, default=Path.cwd(), help="练习目录")
    parser.add_argument("--port", type=int, default=8765, help="本机端口，0 表示自动选择")
    parser.add_argument("--open", action="store_true", help="用默认浏览器打开")
    parser.add_argument("--training-file", type=Path, help="可选的本地训练进度 JSON 文件")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("端口范围为 0 至 65535")
    room = args.state_dir.expanduser().resolve()
    if room == HERE.parent or HERE.parent in room.parents:
        parser.error("请在 Skill 安装目录之外指定练习目录")
    try:
        server = Server(room, args.port, args.training_file)
    except OSError as exc:
        parser.exit(1, f"启动失败，请尝试 --port 0。{exc}\n")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"德州扑克陪练  {url}  按 Ctrl+C 停止服务", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
