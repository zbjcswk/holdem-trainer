"""Portable postflop actor. No saved decks, no external packages, no training I/O."""
import json
import math
from pathlib import Path
from collections import Counter

import players

VERSION = "post-ppo-v1"
DIM = 43
SIZES = (0.33, 0.67, 1.0)
STYLE = {"老李":0.42, "老王":0.77, "阿杰":0.88, "阿强":0.72, "小陈":0.48, "你":0.70}


def observation(hole, board, names, stats, hist, pub, active, stacks, puts, token):
    due, pot, top, put, stack, minimum, can, live, i = pub
    street=len(board)-2
    level, outs, block=players.features(tuple(hole),tuple(board))
    opp=[j for j in active if j!=i]
    eff=min(stack+put,max(stacks[j]+puts[j] for j in opp))
    seen=[e for e in hist if e.street==street]
    aggressors=[e for e in hist if e.action in ("bet","raise")]
    prior=aggressors[-1].who if aggressors else -1
    s=max(Counter(c[1] for c in board).values())
    ranks={players.VALUE[c] for c in board}
    if 14 in ranks:
        ranks.add(1)
    con=max(sum(r in ranks for r in range(a,a+5)) for a in range(1,11))
    high=max(players.VALUE[c] for c in hole)
    pair=hole[0][0]==hole[1][0]
    flush=max(Counter(c[1] for c in tuple(hole)+tuple(board)).values())
    price=min(due,stack)/(pot+min(due,stack))
    x=[float(street==k) for k in range(1,4)]
    x.extend(float(level==k) for k in range(10))
    x.extend([level/9,min(outs/12,1),float(block),high/14,float(pair),
              float(high>max(ranks)),float(high==14),float(flush==4 and street<3),
              s/5,con/5,float(len({c[0] for c in board})<len(board)),max(ranks)/14,
              float(due>0),price,min(due/max(1,pot-due),2)/2,min(put/pot,1),
              min(math.log1p(pot)/5,1),min(math.log1p(eff/pot)/4,1),float(can),
              float(i==max(active)),(live-2)/4,float(prior==i),float(prior==-1),
              float(any(e.who==i for e in seen)),float(any(e.action=="raise" for e in seen)),
              float(any(e.action=="call" for e in seen)),float(any(e.action=="check" for e in seen)),
              float(names[i]=="阿杰"),float(names[i]=="老李"),float(names[i]=="小陈")])
    # Action 0 is fold, 1 is check/call, 2..4 are fractional bets or raises.
    actions=[("fold",0) if due else None,("call" if due else "check",0)]
    for frac in SIZES:
        total=min(eff,top+max(minimum,round((pot+due)*frac)))
        action=("raise" if top else "bet",total)
        if not can or total<=top or (total<top+minimum and total!=put+stack) or action in actions:
            action=None
        actions.append(action)
    return x, actions


def load(path):
    m=json.loads(Path(path).read_text(encoding="utf-8"))
    if m.get("version")!=VERSION or m.get("dim")!=DIM or len(m["layers"])!=3:
        raise ValueError("翻后策略格式不匹配")
    width=DIM
    for w,b in m["layers"]:
        if len(w)!=len(b) or any(len(row)!=width for row in w):
            raise ValueError("翻后策略网络维度异常")
        width=len(b)
    if width!=5:
        raise ValueError("翻后策略输出维度异常")
    return m


def forward(model,x):
    for idx,(w,b) in enumerate(model["layers"]):
        x=[bias+sum(v*a for v,a in zip(row,x)) for row,bias in zip(w,b)]
        if idx<2:
            x=[max(0,v) for v in x]
    return x


def select(model,original,hole,board,names,stats,hist,public,active,stacks,puts,token):
    if not board:
        return original
    due,pot,top,put,stack,minimum,can,live,i=public
    if live>3 or stack+put<24 or pot>100 or due>=stack or not can:
        return original
    u=int(token[16:24],16)/2**32
    if u>=STYLE[names[i]]:
        return original
    x,acts=observation(hole,board,names,stats,hist,public,active,stacks,puts,token)
    logits=forward(model,x)
    legal=[j for j,a in enumerate(acts) if a]
    peak=max(logits[j] for j in legal)
    mass=[math.exp(logits[j]-peak) for j in legal]
    r=int(token[24:32],16)/2**32 * sum(mass)
    chosen=legal[-1]
    for j,p in zip(legal,mass):
        r-=p
        if r<0:
            chosen=j
            break
    proposed=acts[chosen]
    level=round(x[13]*9)
    # Keep the existing engine's high-risk defenses and strong value raises.
    if due:
        if original[0]=="raise" or due>pot*0.36 or put or level>=4:
            return original
        if chosen>=2 or (chosen==1 and level==0 and x[14]<0.3):
            return original
    elif original[0]=="bet" and level>=3 and chosen<2:
        return original
    return proposed
