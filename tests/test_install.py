"""Exercise the installed skill through the public CLI in a disposable room."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
NAME = "holdem-trainer"
SOURCE = ROOT / "skills" / NAME
FILES = {
    "SKILL.md", "agents/openai.yaml",
    "scripts/holdem.py", "scripts/game.py", "scripts/players.py", "scripts/table.py",
    "scripts/sixmax_policy.py", "scripts/policy.json",
    "scripts/holdem_postflop.py", "scripts/post_policy.py", "scripts/post_policy.json",
    "scripts/web_server.py", "scripts/web/index.html", "scripts/web/app.js",
    "scripts/web/style.css", "scripts/web/mark.svg", "scripts/web/back.svg",
    "scripts/web/felt.svg", "scripts/web/bear.svg", "scripts/web/fox.svg",
    "scripts/web/chen.jpg",
    "scripts/web/panda.svg", "scripts/web/tiger.svg", "scripts/web/wolf.svg",
}
PRE = "86f47c49c97900c5a048345c9c0537d7f01e875fdc477ce20ccef640c3104e68"
POST = "9b6f3e070f4bbf9892ad5642f9709c0ccf90e93c8eae3841bc833b7093e10f4b"
MODES = {"holdem.py": None, "holdem_postflop.py": "postflop"}


class InstalledSkill(unittest.TestCase):
    def invoke(self, script, *args, code=0):
        result = subprocess.run(
            [sys.executable, "-E", "-S", "-B", "-X", "utf8", script, *args],
            cwd=self.room, capture_output=True, encoding="utf-8", timeout=60,
        )
        self.assertEqual(result.returncode, code, result.stderr)
        return result.stderr if code else result.stdout

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.room = Path(temp.name)
        self.target = self.room / "测试 skills" / NAME
        self.installer = (ROOT / "install.py", "--skills-dir", self.target.parent)
        self.invoke(*self.installer)

    def test_install_and_no_overwrite(self):
        files = {p.relative_to(self.target).as_posix()
                 for p in self.target.rglob("*") if p.is_file()}
        self.assertEqual(files, FILES)
        for rel in files:
            self.assertEqual((self.target / rel).read_bytes(), (SOURCE / rel).read_bytes(), rel)
        marker = self.target / "SKILL.md"
        marker.write_bytes(b"local changes")
        self.invoke(*self.installer, code=1)
        self.assertEqual(marker.read_bytes(), b"local changes")

    def test_two_table_commands(self):
        guide = (self.target / "SKILL.md").read_text(encoding="utf-8")
        interface = (self.target / "agents/openai.yaml").read_text(encoding="utf-8")
        for name, script in (("13桌", "holdem.py"), ("阿尔法咖喱桌", "holdem_postflop.py")):
            self.assertIn(name, interface)
            self.assertTrue(any("开" + name in line and "scripts/" + script in line
                                for line in guide.splitlines()), name)
        self.assertEqual({p.name for p in (SOURCE / "scripts").glob("holdem*.py")}, set(MODES))

    def cli(self, script, *args, code=0):
        path = self.target / "scripts" / script
        return json.loads(self.invoke(path, "--state-dir", self.room, *args, code=code))

    def test_resume_play_and_replay(self):
        starts = {script: self.cli(script, "start") for script in MODES}
        self.assertEqual(len({s["commitment"] for s in starts.values()}), len(MODES))
        for script, mode in MODES.items():
            with self.subTest(script=script):
                start = starts[script]
                self.assertEqual(start["hand"], 1)
                self.assertEqual(start.get("mode"), mode)
                self.assertEqual(start.get("policy_sha256"), PRE if mode else None)
                self.assertEqual(start.get("post_policy_sha256"), POST if mode == "postflop" else None)
                self.assertEqual(self.cli(script, "start"), start)
                state = self.cli(script, "act", start["turn"], "call")
                stale = self.cli(script, "act", start["turn"], "call", code=2)
                if state["done"]:
                    self.assertIn("没有进行中的牌局", stale["error"])
                    self.assertFalse(self.cli(script, "show")["active"])
                else:
                    self.assertIn("回合已变化", stale["error"])
                    self.assertEqual(self.cli(script, "show"), state)
                while not state["done"]:
                    move = "call" if state["to_call"] else "check"
                    state = self.cli(script, "act", state["turn"], move)
                self.assertEqual(sum(state["stacks"].values()), 1200)
                proof = self.cli(script, "verify", start["commitment"], state["proof"], state["moves"])
                self.assertTrue(proof["verified"])
                for field in ("stacks", "pots", "log", "net"):
                    self.assertEqual(proof["replay"][field], state[field])
                self.assertEqual(self.cli(script, "balance")["last_completed"], 1)


if __name__ == "__main__":
    unittest.main()
