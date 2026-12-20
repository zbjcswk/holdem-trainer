"""Copy the standalone skill into Codex's user or project skills directory."""

import argparse
from pathlib import Path
import shutil
import sys

NAME = "holdem-trainer"
FILES = (
    "SKILL.md",
    "agents/openai.yaml",
    "scripts/holdem.py",
    "scripts/table.py",
    "scripts/players.py",
    "scripts/game.py",
    "scripts/sixmax_policy.py",
    "scripts/policy.json",
    "scripts/holdem_postflop.py",
    "scripts/post_policy.py",
    "scripts/post_policy.json",
    "scripts/web_server.py",
    "scripts/web/index.html",
    "scripts/web/style.css",
    "scripts/web/app.js",
    "scripts/web/mark.svg",
    "scripts/web/back.svg",
    "scripts/web/felt.svg",
    "scripts/web/bear.svg",
    "scripts/web/fox.svg",
    "scripts/web/chen.jpg",
    "scripts/web/panda.svg",
    "scripts/web/tiger.svg",
    "scripts/web/wolf.svg",
)


def install(parent):
    if sys.version_info < (3, 9):
        raise RuntimeError("需要 Python 3.9 或更高版本")
    source = Path(__file__).resolve().parent / "skills" / NAME
    target = parent / NAME
    for rel in FILES:
        if not (source / rel).is_file():
            raise FileNotFoundError(source / rel)
    if target.exists() or target.is_symlink():
        raise FileExistsError(f"目标已存在，未覆盖：{target}")
    target.mkdir(parents=True, exist_ok=False)
    for rel in FILES:
        dest = target / rel
        dest.parent.mkdir(exist_ok=True)
        shutil.copyfile(source / rel, dest)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--skills-dir",
        type=Path,
        default=Path.home() / ".agents" / "skills",
        help="默认安装到 ~/.agents/skills",
    )
    args = parser.parse_args()
    try:
        print(install(args.skills_dir.expanduser()))
    except (OSError, RuntimeError) as error:
        parser.exit(1, str(error) + "\n")
    print("已安装。打开练习目录，输入 $holdem-trainer 开13桌 或 $holdem-trainer 开阿尔法咖喱桌。")
