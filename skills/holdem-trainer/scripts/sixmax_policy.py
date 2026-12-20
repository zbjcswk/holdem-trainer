"""Portable first-action policy. Only acting hole cards and public observations enter."""
import json
from pathlib import Path

import players

VERSION = "sixmax-mc-v1"
BLEND = {"老李": 0.38, "阿强": 0.69, "老王": 0.76, "阿杰": 0.83, "小陈": 0.45, "你": 0.69}


def load(path):
    obj = json.loads(Path(path).read_text(encoding="utf-8"))
    if obj.get("version") != VERSION or not isinstance(obj.get("actions"), dict):
        raise ValueError("六人桌策略格式错误")
    if any(v not in ("small","large","defend") for v in obj["actions"].values()):
        raise ValueError("六人桌策略动作错误")
    return obj


def context(move, hole, board, hist, public, active, stacks, puts):
    due,pot,top,put,stack,minimum,can,live,i = public
    if board or move[0] == "raise" or not can or any(e.who==i for e in hist):
        return None
    # Limit the overlay to normal stacks, single raises and first actions.
    if any(not 120 <= stacks[j]+puts[j] <= 320 for j in active):
        return None
    tier = players.pre(tuple(hole))[0]
    bucket = 3 if tier<=3 else 5 if tier<=5 else 6 if tier<=6 else 7 if tier<=7 else 8 if tier<=8 else 9
    if top == 2:
        callers = sum(e.action=="call" for e in hist)
        kind = "open" if not callers else "limp"
        key = f"{kind}/{i}/{move[0]}/{bucket}"
        return key, (move, ("raise",5+2*callers), ("raise",8+2*callers))
    if i==1 and move[0]=="fold" and 4<=top<=8:
        raises = [e for e in hist if e.action=="raise"]
        if len(raises)==1 and live==2:
            tag = "late" if raises[0].who in (0,4,5) else "early"
            return f"defend/{tag}/{int(top>6)}/{bucket}", (move, ("call",0))
    return None


def select(policy, original_move, hole, board, names, stats, hist, public, active, stacks, puts, token):
    if board or int(token[:8],16)/4294967296 >= BLEND[names[public[-1]]]:
        return original_move
    node = context(original_move,hole,board,hist,public,active,stacks,puts)
    if not node:
        return original_move
    key, valid = node
    a = policy["actions"].get(key)
    if not a:
        return original_move
    if (a=="defend") != key.startswith("defend/"):
        raise ValueError("策略动作与牌局不匹配")
    return valid[2 if a=="large" else 1]
