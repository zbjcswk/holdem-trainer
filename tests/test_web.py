"""Browser bridge tests. Each server has its own disposable practice directory."""

from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch


SCRIPTS = Path(__file__).resolve().parents[1] / "skills" / "holdem-trainer" / "scripts"
sys.path.insert(0, str(SCRIPTS))
import web_server  # noqa: E402


class Web(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base = Path(folder.name)
        self.room = self.base / "测试 room"
        self.server = web_server.Server(self.room, 0)
        self.addCleanup(self.server.server_close)
        self.host = f"127.0.0.1:{self.server.server_port}"
        thread = threading.Thread(target=self.server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join, 5)
        self.addCleanup(self.server.shutdown)

    def request(self, path, body=None, **headers):
        conn = HTTPConnection(self.host, timeout=30)
        try:
            conn.request("GET" if body is None else "POST", path, body=body, headers=headers)
            res = conn.getresponse()
            return res.status, res.headers, res.read()
        finally:
            conn.close()

    def game(self, op, table="alpha", status=200, **params):
        data = json.dumps(dict(table=table, op=op, **params)).encode("utf-8")
        code, hdr, raw = self.request("/api/game", data, **{
            "Content-Type": "application/json; charset=utf-8",
            "Origin": "http://" + self.host,
            "X-Holdem": "1",
        })
        self.assertEqual(code, status, raw)
        self.assertEqual(hdr["Cache-Control"], "no-store")
        payload = json.loads(raw)
        if code != 200:
            self.assertEqual(set(payload), {"error"})
        return payload

    def cli(self, table, *args):
        program = SCRIPTS / web_server.TABLES[table]
        raw = subprocess.check_output([
            sys.executable, "-B", "-X", "utf8", str(program),
            "--state-dir", str(self.room), *args,
        ], timeout=30)
        return json.loads(raw)

    def test_cli_continuity_and_receipts(self):
        first = self.cli("alpha", "start")
        self.assertEqual(self.game("show"), first)
        self.assertEqual(self.game("start"), first)
        self.assertNotIn("proof", first)
        self.assertNotIn("deck", first)
        self.assertFalse(self.game("show", "13")["active"])
        other = self.game("start", "13")
        self.assertEqual(self.cli("13", "show"), other)
        self.assertNotEqual(first["commitment"], other["commitment"])
        self.game("act", turn=other["turn"], action="fold", status=409)
        self.game("act", turn=first["turn"], action="raise", amount=1, status=409)
        self.game("rebuy", status=409)
        self.assertEqual(self.game("show"), first)
        done = self.game("act", turn=first["turn"], action="fold")
        self.assertTrue(done["done"])
        self.assertEqual(self.game("show")["last_result"], done)
        self.assertEqual(self.game("show", "13"), other)
        self.assertEqual(self.game("balance"), self.cli("alpha", "balance"))
        receipt = {key: done[key] for key in ("commitment", "proof", "moves")}
        replay = self.game("verify", **receipt)
        self.assertTrue(replay["verified"])
        self.assertEqual(replay["replay"]["log"], done["log"])
        receipt["proof"] += "x"
        self.game("verify", status=409, **receipt)
        self.assertEqual(self.game("start")["hand"], 2)
        self.assertNotIn("last_result", self.game("show"))

    def test_duplicate_click(self):
        first = self.game("start")
        data = json.dumps(dict(table="alpha", op="act", turn=first["turn"], action="fold"))

        def click(_):
            return self.request("/api/game", data, **{
                "Content-Type": "application/json", "X-Holdem": "1",
            })[0]

        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(click, range(2))), [200, 409])
        self.assertEqual(self.game("balance")["last_completed"], 1)

    def test_one_room_per_url(self):
        with self.assertRaises(OSError):
            with web_server.Server(self.base / "other", self.server.server_port):
                self.fail("The same browser URL must not serve two practice rooms")

    def test_request_validation(self):
        headers = {"Content-Type": "application/json", "X-Holdem": "1"}
        self.assertEqual(self.request("/api/game", b"{}")[0], 403)
        self.assertEqual(self.request("/api/game", b"{}", **{"X-Holdem": "1"})[0], 415)
        self.assertEqual(self.request("/api/game", b"{", **headers)[0], 400)
        self.assertEqual(self.request("/api/game", b"x" * 17000, **headers)[0], 413)
        self.assertEqual(self.request("/api/game", b"{}", Origin="null", **headers)[0], 403)
        self.assertEqual(self.request("/api/game", b"{}", Origin="http://localhost:9",
                                      **headers)[0], 403)
        self.assertEqual(self.request("/api/training", Host="other.test")[0], 403)
        self.game("start", table="../", status=400)
        self.game("start", state_dir="other", status=400)
        self.game("--help", status=400)
        self.game("act", turn="0" * 16, action="fold; exit", status=400)
        for amount in (True, 1.5, -2, "10", None):
            self.game("act", turn="0" * 16, action="bet", amount=amount, status=400)
        self.assertFalse(self.room.exists())

    def test_static_allowlist(self):
        web = self.base / "web"
        web.mkdir()
        (web / "index.html").write_bytes(b"table")
        (web / "card.svg").write_bytes(b"<svg/>")
        (web / "notes.json").write_bytes(b"{}")
        (self.base / "other.html").write_bytes(b"outside")
        with patch.object(web_server, "WEB", web):
            code, hdr, raw = self.request("/")
            self.assertEqual((code, raw), (200, b"table"))
            self.assertEqual(hdr["X-Frame-Options"], "DENY")
            self.assertEqual(self.request("/card.svg?v=1")[1]["Content-Type"], "image/svg+xml")
            for path in ("/../other.html", "/%2e%2e/other.html", "/..%5cother.html",
                         "/notes.json", "/scripts/", "/api/game", "/holdem.py"):
                self.assertEqual(self.request(path)[0], 404, path)

    def test_dashboard(self):
        def get():
            code, _, raw = self.request("/api/training")
            self.assertEqual(code, 200)
            return json.loads(raw)

        self.assertEqual(get(), {"enabled": False})
        path = self.base / "训练状态.json"
        self.server.training_file = path
        waiting = {"enabled": True, "state": "waiting"}
        self.assertEqual(get(), waiting)
        path.write_bytes(b"{")
        self.assertEqual(get(), waiting)
        metrics = {"state": "running", "hands": 1234, "stale": False, "kl": 0.003}
        snapshot = dict(metrics, gpu=["private"], stage={"key": "private"},
                        log="private", enabled=False)
        path.write_text(json.dumps(snapshot), encoding="utf-8-sig")
        self.assertEqual(get(), dict(metrics, enabled=True))

    def test_training_phases(self):
        path = self.base / "训练状态.json"
        self.server.training_file = path

        def publish(fields):
            snapshot = dict(fields, private="private", holdout={"raw": [1, 2]}, pid=123)
            path.write_text(json.dumps(snapshot), encoding="utf-8")
            code, headers, data = self.request("/api/training")
            self.assertEqual(code, 200)
            self.assertEqual(headers["Cache-Control"], "no-store")
            self.assertFalse(self.room.exists())
            return json.loads(data)

        previous = dict(stage="review_only", state="finished", epoch=320,
                        hands=20_000_000, target=100_000_000, stale=4,
                        stop_reason="patience", holdout_n=45000, holdout_delta=-3.2,
                        holdout_lo=-5.0, holdout_hi=-1.4)
        self.assertEqual(publish(previous), dict(previous, enabled=True))
        phase = dict(stage="phase3", state="evaluating", hands=2_500_000, target=9_000_000,
                     arm="aligned", seed_index=2, arm_hands=500_000, arm_target=1_000_000,
                     round=1, steps=2500, speed=17000, gpu="Test", updated_at="2026-12-20",
                     synced_at=100, eval_done=4, eval_total=18, eval_hands=450, eval_target=12000,
                     latest_delta=-1.5, latest_lo=-2.2, latest_hi=-0.8, latest_n=12000,
                     latest_hands=2_000_000, best_delta_bb100=0.0, passed=None,
                     deployed=False, evaluating_holdout=False)
        self.assertEqual(publish(phase), dict(phase, enabled=True))
        final = dict(phase, state="finished", eval_done=18, holdout_delta=1.11,
                     holdout_lo=0.1, holdout_hi=2.12, holdout_n=90000, passed=True)
        self.assertEqual(publish(final), dict(final, enabled=True))
        self.assertEqual(publish(dict(final, deployed=True)), dict(final, enabled=True, deployed=True))
        self.assertEqual(publish(dict(stage="phase3", passed="true", deployed=1,
                                      evaluating_holdout="false")), dict(stage="phase3", enabled=True))


if __name__ == "__main__":
    unittest.main()
