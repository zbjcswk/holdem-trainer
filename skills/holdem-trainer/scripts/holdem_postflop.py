"""Play with both frozen policies in an independent six-max practice room."""

import hashlib
from pathlib import Path

import holdem


HERE = Path(__file__).resolve().parent
PRE = HERE / "policy.json"
POST = HERE / "post_policy.json"
ROOM = ".holdem-postflop"


def _fingerprint():
    """Bind each replay to the original engine, this launcher and both policies."""
    names = ("holdem.py", "game.py", "table.py", "players.py", "holdem_postflop.py",
             "sixmax_policy.py", PRE.name, "post_policy.py", POST.name)
    return {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest() for name in names}


def run_postflop(args, standard_run):
    files = _fingerprint()
    import sixmax_policy
    import post_policy

    pre = sixmax_policy.load(PRE)
    post = post_policy.load(POST)
    if not isinstance(pre, dict) or not isinstance(post, dict):
        raise ValueError("无法加载翻前或翻后策略。")
    if _fingerprint() != files:
        raise ValueError("程序或策略在加载过程中发生变化，请重试。")
    version = holdem.digest(holdem.encode({"mode": "postflop", "files": files}))

    def decide(hole, board, names, stats, hist, public, active, stacks, puts,
               token, trace=None):
        # Each selector receives the same limited observation as the stock bot.
        obs = (hole, board, names, stats, hist, public, active, stacks, puts, token)
        original = holdem.players.decide(*obs, trace)
        base = sixmax_policy.select(pre, original, *obs)
        if board:
            return post_policy.select(post, base, *obs)
        return base

    if args.op != "verify":
        args.state_dir = (args.state_dir or Path.cwd()) / ROOM
    old_engine, old_decide = holdem.engine, holdem.game.decide
    try:
        holdem.engine = lambda: version
        holdem.game.decide = decide
        result = standard_run(args)
    finally:
        holdem.engine, holdem.game.decide = old_engine, old_decide
    result.update(mode="postflop", policy_sha256=files[PRE.name],
                  post_policy_sha256=files[POST.name])
    return result


def main():
    # Preserve the original parser, turn checks, locking and chip accounting.
    standard_run = holdem.run
    try:
        holdem.run = lambda args: run_postflop(args, standard_run)
        return holdem.main()
    finally:
        holdem.run = standard_run


if __name__ == "__main__":
    raise SystemExit(main())
