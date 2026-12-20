"""Opt-in six-max RL table. Run this file instead of holdem.py for a fresh RL room."""

import hashlib
from pathlib import Path

import holdem


HERE = Path(__file__).resolve().parent
POLICY = HERE / "policy.json"
ROOM = ".holdem-rl"


def _fingerprint():
    """Hash all seven inputs to a replay, including the frozen policy."""
    names = ("holdem.py", "game.py", "table.py", "players.py",
             "holdem_rl.py", "sixmax_policy.py", POLICY.name)
    return {name: hashlib.sha256((HERE / name).read_bytes()).hexdigest() for name in names}


def run_rl(args, standard_run):
    files = _fingerprint()
    import sixmax_policy

    policy = sixmax_policy.load(POLICY)
    if not isinstance(policy, dict):
        raise ValueError("无法加载强化学习策略。")
    if files != _fingerprint():
        raise ValueError("程序或策略在加载过程中发生变化，请重试。")
    version = holdem.digest(holdem.encode({"mode": "rl", "files": files}))

    def decide(hole, board, names, stats, hist, public, active, stacks, puts,
               token, trace=None):
        # Only the actor's cards and the original observation are available here.
        obs = (hole, board, names, stats, hist, public, active, stacks, puts, token)
        original = holdem.players.decide(*obs, trace)
        return sixmax_policy.select(policy, original, *obs)

    if args.op != "verify":
        args.state_dir = (args.state_dir or Path.cwd()) / ROOM
    old_engine, old_decide = holdem.engine, holdem.game.decide
    try:
        holdem.engine = lambda: version
        holdem.game.decide = decide
        result = standard_run(args)
    finally:
        holdem.engine, holdem.game.decide = old_engine, old_decide
    result.update(mode="rl", policy_sha256=files[POLICY.name])
    return result


def main():
    # Reuse the original CLI, action validation, accounting, turn tokens and locks.
    standard_run = holdem.run
    try:
        holdem.run = lambda args: run_rl(args, standard_run)
        return holdem.main()
    finally:
        holdem.run = standard_run


if __name__ == "__main__":
    raise SystemExit(main())
