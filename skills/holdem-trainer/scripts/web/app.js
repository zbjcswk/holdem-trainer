'use strict';
const $ = id => document.getElementById(id);
const shapes = {
  table: 'M3 6h18v13H3z M8 3h8 M8 22h8 M3 11h18 M8 6v5 M16 6v5',
  chart: 'M4 20V11 M10 20V4 M16 20v-7 M22 20V7',
  cpu: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3 M15 2v3 M9 19v3 M15 19v3 M2 9h3 M2 15h3 M19 9h3 M19 15h3',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M18 6 6 18',
  shield: 'M12 22C6 19 4 16 4 11V5l8-3 8 3v6c0 5-2 8-8 11Z M8.5 12l2.6 2.5 4.8-5',
  history: 'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v6l3 2',
  refresh: 'M21 11A9 9 0 0 0 5 6L3 9m0-6v6h6 M3 13a9 9 0 0 0 16 5l2-3m0 6v-6h-6',
  full: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5',
  help: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM9 9a3 3 0 0 1 6 0c0 2-3 2-3 4.5 M12 17v.1',
  layers: 'm12 2 10 5-10 5L2 7z M2 12l10 5 10-5 M2 17l10 5 10-5',
  time: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0Z M12 6v6l4 2',
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6 M19 5q6 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6 M22 9l-6 6'
};

function icon(name, size = 19) {
  return '<svg aria-hidden="true" width="' + size + '" height="' + size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    shapes[name] + '"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(n => n.innerHTML = icon(n.dataset.icon));
const esc = x => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');
const sign = n => (n > 0 ? '+' : '') + n;
const color = n => n > 0 ? 'positive' : n < 0 ? 'negative' : '';
const fmt = n => Number(n).toLocaleString('zh-CN');
const cardlist = s => (s || '').trim().split(/\s+/).filter(Boolean);
const rooms = {
  '13': '13桌',
  alpha: '阿尔法咖喱桌'
};
const portraits = {
  '老李': 'bear.svg',
  '阿强': 'tiger.svg',
  '老王': 'wolf.svg',
  '阿杰': 'fox.svg',
  '小陈': document.documentElement.hasAttribute('data-chen-photo') ? 'chen.jpg' : 'panda.svg'
};
const positions = ['SB', 'BB', 'UTG', 'HJ', 'CO', 'BTN'];
const streets = ['翻前', '翻牌', '转牌', '河牌'];
const requested = new URLSearchParams(location.search).get('table');
const preferred = requested || localStorage.getItem('river.room');
let room = preferred === 'alpha' ? 'alpha' : '13';
let state = null,
  book = null,
  busy = false,
  lastTime = 0,
  modal = '',
  training = null,
  timer, sound = localStorage.getItem('river.audio') !== 'off',
  audioCtx;
const active = () => !!state?.turn && !state.done;
const self = () => book.ledger.find(x => x.player === '你');

function notice(msg) {
  $('toast').textContent = msg;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => $('toast').hidden = true, 4500);
}

function pop(name, title, body) {
  modal = name;
  document.querySelector('#popup h2').textContent = title;
  $('content').innerHTML = body;
  if (!$('popup').open) $('popup').showModal();
  $('popup').scrollTop = 0;
}

function closePop() {
  $('popup').close();
  modal = ''
}
$('popup').onclose = () => {
  if (!$('popup').open) modal = ''
};
$('popup').onclick = e => {
  if (e.target === $('popup') && !e.target.matches(':hover')) closePop()
};
$('close').onclick = closePop;
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen()
  } catch {
    notice('当前浏览器不支持全屏')
  }
};

function audioButton() {
  $('audio').innerHTML = icon(sound ? 'sound' : 'mute');
  $('audio').title = sound ? '关闭音效' : '开启音效';
  $('audio').setAttribute('aria-pressed', String(sound));
}
audioButton();

function chime(win = false) {
  if (!sound || !window.AudioContext) return;
  try {
    audioCtx ??= new AudioContext();
    audioCtx.resume();
    (win ? [523, 659, 784] : [960, 730]).forEach((hz, i) => {
      const o = audioCtx.createOscillator(),
        v = audioCtx.createGain(),
        t = audioCtx.currentTime + i * (win ? .09 : .038);
      o.frequency.value = hz;
      v.gain.setValueAtTime(.038, t);
      v.gain.exponentialRampToValueAtTime(.0001, t + (win ? .35 : .062));
      o.connect(v);
      v.connect(audioCtx.destination);
      o.start(t);
      o.stop(t + .4);
    });
  } catch {}
}
$('audio').onclick = () => {
  sound = !sound;
  localStorage.setItem('river.audio', sound ? 'on' : 'off');
  audioButton();
  chime()
};
async function api(op, params = {}) {
  const res = await fetch('/api/game', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Holdem': '1'
    },
    body: JSON.stringify({
      table: room,
      op,
      ...params
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '牌桌暂时无法响应');
  return data;
}

function showError(err) {
  const msg = err instanceof TypeError ? '连接已断开，请检查本地牌桌服务后刷新。' : err.message;
  notice(msg);
  if (!state) {
    $('controls').innerHTML = '<div class="bigrow"><span>' + esc(msg) +
      '</span><button class="secondary" id="retry">重新连接</button></div>';
    $('retry').onclick = () => sync();
  }
}
// A pair of independent 3D cards. The landing positions come from the responsive
// discard pile, so the same motion works in portrait and landscape layouts.
function throwCards(layer, faces, targets) {
  const origin = layer.getBoundingClientRect();
  faces.forEach((face, i) => {
    const from = face.getBoundingClientRect();
    const to = targets[i].getBoundingClientRect();
    const side = i ? 1 : -1;
    const card = document.createElement('div');
    card.className = 'flight';
    const cx = from.x + from.width / 2,
      cy = from.y + from.height / 2;
    const w = face.offsetWidth,
      h = face.offsetHeight;
    Object.assign(card.style, {
      left: cx - origin.x - w / 2 + 'px',
      top: cy - origin.y - h / 2 + 'px',
      width: w + 'px',
      height: h + 'px',
      fontSize: getComputedStyle(face).fontSize
    });
    const flip = document.createElement('div');
    flip.className = 'flip';
    const front = face.cloneNode(true);
    front.classList.remove('dealt');
    const back = new Image();
    back.src = 'back.svg';
    back.alt = '';
    flip.append(front, back);
    card.append(flip);
    layer.append(card);

    const dx = to.x + to.width / 2 - cx,
      dy = to.y + to.height / 2 - cy;
    const scale = targets[i].offsetWidth / w;
    const angle = i ? 13 : -16;
    const timing = {
      duration: 760,
      delay: i * 65,
      fill: 'both'
    };
    const pose = (x, y, r, k) => 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + r + 'deg) scale(' +
      k + ')';
    card.animate([{
      transform: pose(0, 0, side * 8, 1),
      easing: 'ease-out'
    }, {
      transform: pose(side * w * .09, -h * .14, side * 11, 1.07),
      offset: .27
    }, {
      transform: pose(dx * .09, -h * .21, side * 8, .95),
      offset: .52,
      easing: 'cubic-bezier(.17,.55,.25,.95)'
    }, {
      transform: pose(dx * .97, dy - h * .03, angle - 5, scale * 1.05),
      offset: .91
    }, {
      transform: pose(dx, dy, angle, scale)
    }], timing);
    flip.animate([{
      transform: 'rotateY(0deg)',
      easing: 'ease-in-out'
    }, {
      transform: 'rotateY(' + side * 180 + 'deg)',
      offset: .51
    }, {
      transform: 'rotateY(' + side * 180 + 'deg)'
    }], timing);
  });
}

// Starting from the last public decision, account for each public event exactly
// once. "Raise to" is a street total; "call" is an incremental payment.
function actionFrames(old, result, start) {
  if (start < 0) return [];
  const frame = {
    ...old,
    turn: null,
    log: result.log.slice(0, start),
    contributed: {
      ...old.contributed
    },
    stacks: {
      ...old.stacks
    },
    in_hand: old.in_hand.slice()
  };
  const frames = [];
  for (const text of result.log.slice(start)) {
    if (/^(结算 |底池 |剩余筹码 )/.test(text)) break;
    frame.log.push(text);
    const parsed = parseLog(frame);
    const e = parsed.events.at(-1);
    let paid = 0;
    let delay = 280;
    let title = text;
    if (e.street) {
      frame.board = e.cards;
      for (const name of frame.in_hand) frame.contributed[name] = 0;
      delay = 490;
    } else if (e.name) {
      if (e.move === '弃牌') {
        frame.in_hand = frame.in_hand.filter(name => name !== e.name);
        delay = 215;
      }
      paid = Number(e.amount || 0) - (e.move === '加注至' ? frame.contributed[e.name] : 0);
      frame.pot += paid;
      frame.stacks[e.name] -= paid;
      frame.contributed[e.name] += paid;
      title = e.name + ' ' + e.move + (e.amount ? ' ' + e.amount : '');
    } else if (e.info?.startsWith('退回 ')) {
      const name = e.info.slice(3),
        amount = Number(e.value);
      frame.stacks[name] += amount;
      frame.contributed[name] -= amount;
      frame.pot -= amount;
    } else delay = 360;
    frames.push({
      snapshot: {
        ...frame,
        log: frame.log.slice(),
        stacks: {
          ...frame.stacks
        },
        contributed: {
          ...frame.contributed
        }
      },
      parsed,
      paid,
      player: e.name,
      title,
      delay
    });
  }
  return frames;
}

// A fresh deal starts after the header and the line for both blinds.
// Later turns start at the previous decision's pot summary.
function wagerFrames(old, result, fresh) {
  if (fresh) {
    if (!result.log?.[1]?.includes('小盲') || !result.log[1].includes('大盲')) return [];
    const seats = result.seats;
    const contributed = {},
      stacks = {};
    let pot = 0;
    for (const seat of seats) {
      const blind = seat.position === 'SB' ? 1 : seat.position === 'BB' ? 2 : 0;
      contributed[seat.name] = Math.min(blind, seat.start);
      pot += contributed[seat.name];
      stacks[seat.name] = seat.start - contributed[seat.name];
    }
    return actionFrames({
      hand: result.hand,
      board: '',
      hole: result.hole,
      seats,
      in_hand: seats.map(s => s.name),
      contributed,
      stacks,
      pot
    }, result, 2);
  }
  const index = old.log.findIndex(line => line.startsWith('底池 '));
  if (index < 0 || !result.log[index]?.startsWith('你 ')) return [];
  return actionFrames(old, result, index);
}

function chipFlight(frame, duration) {
  const {
    snapshot,
    player,
    paid
  } = frame;
  if (!(paid > 0) || !motionEnabled()) return null;
  const index = name => positions.indexOf(snapshot.seats.find(s => s.name === name)?.position);
  const i = (index(player) - index('你') + 6) % 6;
  const seat = document.querySelector('.s' + i + ' .plate');
  const mark = document.querySelector('.betmark.b' + i);
  if (!seat || !mark) return null;

  const src = seat.getBoundingClientRect(),
    dest = mark.getBoundingClientRect();
  const table = $('table').getBoundingClientRect();
  const endX = dest.left + dest.width / 2,
    endY = dest.top + dest.height / 2;
  const dx = src.left + src.width * (i ? .5 : .8) - endX;
  const dy = src.top + src.height / 2 - endY;
  const layer = document.createElement('div');
  layer.className = 'chip-flight' + (i === 0 ? ' my-push' : '');
  layer.dataset.delta = paid;
  layer.dataset.player = player;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.left = endX - table.left + 'px';
  layer.style.top = endY - table.top + 'px';

  // A small stack is a visual cue. The number is the exact incremental payment.
  const count = Math.min(6, 1 + Math.floor(Math.log2(paid)));
  const tone = paid >= 25 ? 'gold' : paid >= 5 ? 'red' : 'blue';
  layer.innerHTML = '<div class="chip-pile">' +
    Array.from({
      length: count
    }, (_, k) => '<i class="coin ' + tone + '" style="--level:' + k + '"></i>').join('') +
    '</div><b>+' + paid + '</b>';
  // Keep any blind or earlier bet on the felt until the new chips arrive.
  const prior = snapshot.contributed[player] - paid;
  const coin = mark.querySelector('.coin');
  const color = coin.className;
  if (prior > 0) {
    mark.lastChild.textContent = prior;
    coin.className = 'coin ' + (prior <= 2 ? 'blue' : 'red');
  } else mark.style.visibility = 'hidden';
  $('table').append(layer);
  const pose = (f, k) => 'translate(-50%,-50%) translate(' + dx * f + 'px,' + dy * f + 'px) scale(' + k + ')';
  const tween = layer.animate([{
    transform: pose(1, .83),
    opacity: 0,
    easing: 'ease-out'
  }, {
    transform: pose(.9, 1),
    opacity: 1,
    offset: .12,
    easing: 'cubic-bezier(.25,.04,.19,1)'
  }, {
    transform: pose(-.02, 1.03),
    offset: .79,
    easing: 'ease-out'
  }, {
    transform: pose(0, 1),
    opacity: 1
  }], {
    duration,
    fill: 'both'
  });
  layer.querySelectorAll('.coin').forEach((coin, k) => {
    const spread = (k % 2 ? -1 : 1) * (count - k) * .045;
    coin.animate([{
      transform: 'translateX(' + spread + 'em) rotate(-38deg)'
    }, {
      transform: 'translateX(' + (-spread / 2) + 'em) rotate(8deg)',
      offset: .7
    }, {
      transform: 'translateX(0) rotate(0deg)'
    }], {
      duration,
      fill: 'both'
    });
  });
  return () => {
    tween.cancel();
    layer.remove();
    coin.className = color;
    mark.lastChild.textContent = snapshot.contributed[player];
    mark.style.visibility = '';
  };
}

function motionEnabled() {
  return !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !!Element.prototype.animate && !document.hidden;
}

// Only animate accepted chips. Calls that close a street and raises that win
// immediately still have their own payment in the log before the next deal.
async function replayBets(old, result, fresh) {
  if (!motionEnabled() || !result.hand) return old;
  const frames = wagerFrames(old, result, fresh).filter(f => f.paid > 0);
  if (fresh && frames.length) $('round').textContent = '第 ' + result.hand + ' 手';
  let prior = old;
  for (const frame of frames) {
    if (!motionEnabled()) break;
    const {
      snapshot,
      parsed,
      player
    } = frame;
    drawSeats(parsed, fresh && prior === old, snapshot);
    drawLog(parsed, snapshot);
    drawBoard(parsed, prior, false, {
      ...snapshot,
      pot: snapshot.pot - frame.paid
    });
    const duration = player === '你' ? 585 : Math.max(145, Math.min(310, 1200 / frames.length));
    const finish = chipFlight(frame, duration);
    if (finish) {
      try {
        await new Promise(resolve => setTimeout(resolve, duration));
      } finally {
        finish();
      }
      drawBoard(parsed, snapshot, false, snapshot);
      if (sound) chime();
      await new Promise(resolve => setTimeout(resolve, player === '你' ? 95 : 48));
    }
    prior = {
      ...snapshot,
      commitment: result.commitment
    };
  }
  return prior;
}

async function replayFold(old, result) {
  const frames = actionFrames(old, result, result.log.findIndex(line => /^你 [A-Z]+ 弃牌$/.test(line)));
  if (!frames.length) return false;
  const controls = $('controls');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canStart = result.stacks['你'] > 0;
  const layer = document.createElement('div');
  layer.className = 'flying-cards';
  layer.setAttribute('aria-hidden', 'true');
  const faces = [...document.querySelectorAll('.hero .pocket .card')];
  $('table').append(layer);
  controls.style.minHeight = controls.offsetHeight + 'px';
  controls.classList.add('watching');
  controls.innerHTML =
    '<div class="bigrow"><div class="foldNotes" aria-live="polite"><small>你已弃牌 · 快速播放</small><b id="foldLine">收牌中…</b></div>' +
    '<button class="primary" id="skipFold"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M1 3v14l9-7zm9 0v14l9-7z"/></svg>' +
    '快进到亮牌</button>' + (canStart ?
      '<button class="secondary" id="skipNext">快进到下一手</button>' : '') + '</div>';
  let skip = false,
    next = false,
    wake;
  const pause = ms => new Promise(resolve => {
    const timeout = setTimeout(resolve, ms);
    wake = () => {
      clearTimeout(timeout);
      resolve();
    };
  });
  const finish = startNext => {
    if (skip) return;
    skip = true;
    next = startNext;
    $('skipFold').disabled = true;
    if (canStart) $('skipNext').disabled = true;
    $('foldLine').textContent = next ? '正在发下一手…' : '正在亮牌…';
    wake?.();
  };
  const shortcut = e => {
    if (e.key === 'ArrowRight' && !e.repeat && !$('popup').open) finish(false);
  };
  $('skipFold').onclick = () => finish(false);
  if (canStart) $('skipNext').onclick = () => finish(true);
  $('skipFold').title = '快捷键 →';
  document.addEventListener('keydown', shortcut);
  try {
    const first = frames[0];
    $('table').classList.add('tossing');
    // Preserve geometry before replacing the original pocket.
    const pile = document.createElement('div');
    pile.className = 'muck';
    pile.innerHTML = '<img alt="" src="back.svg"><img alt="" src="back.svg">';
    layer.append(pile);
    if (!reduced && faces.length === 2 && layer.animate) {
      throwCards(layer, faces, pile.children);
    }
    pile.remove();
    drawSeats(first.parsed, false, first.snapshot);
    drawBoard(first.parsed, old, false, first.snapshot);
    drawLog(first.parsed, first.snapshot);
    chime();
    await pause(reduced ? 240 : 840);
    layer.remove();
    $('table').classList.remove('tossing');
    const speed = Math.min(1, 5150 / frames.reduce((total, f) => total + f.delay, 0));
    for (let i = 1; i < frames.length && !skip; i++) {
      const {
        snapshot,
        parsed,
        title,
        delay
      } = frames[i];
      $('foldLine').textContent = title;
      drawSeats(parsed, false, snapshot);
      drawBoard(parsed, frames[i - 1].snapshot, false, snapshot);
      drawLog(parsed, snapshot);
      const finish = chipFlight(frames[i], delay * speed * .84);
      try { await pause(delay * speed); }
      finally { finish?.(); }
    }
    if (!skip) {
      $('foldLine').textContent = result.pots.map(p => p.won_by.join('、') + ' 赢得 ' + p.chips).join(' · ');
      await pause(550);
    }
    return next;
  } finally {
    layer.remove();
    $('table').classList.remove('tossing');
    controls.classList.remove('watching');
    controls.style.removeProperty('min-height');
    document.removeEventListener('keydown', shortcut);
  }
}

async function sync(op = 'show', params = {}) {
  if (busy) return;
  busy = true;
  $('controls').setAttribute('aria-busy', 'true');
  $('tableName').textContent = rooms[room];
  $('switch').disabled = true;
  const old = state;
  try {
    let res = await api(op, params);
    let previous = old;
    if (op === 'act' && params.action === 'fold' && res.done &&
        old?.commitment === res.commitment) {
      // The server has settled exactly one hand. Playback is presentation only.
      const next = await replayFold(old, res);
      if (next && res.stacks['你'] > 0) res = await api('start');
    } else if ((op === 'act' && old?.commitment === res.commitment) ||
               (op === 'start' && old?.commitment !== res.commitment)) {
      previous = await replayBets(old, res, op === 'start');
    }
    // A top-up changes the ledger, but does not start another hand.
    const keepHand = res.active === false && old?.done && old.hand === res.last_completed;
    state = res.last_result || (keepHand ? old : res);
    if (res.active === false) book = res;
    else if (op === 'show' || state.done || !book || op === 'start' || state.hand !== old?.hand) book = await api('balance');
    render(params.action === 'fold' && state.done ? state : previous);
    if (op !== 'show' && (previous === old || state.done)) chime(state.done && state.net > 0);
    lastTime = Date.now();
  } catch (err) {
    // Never repeat a possibly committed action. Ask the engine for the current turn.
    if (op !== 'show') {
      try {
        const refreshed = await api('show');
        book = await api('balance');
        state = refreshed.last_result || refreshed;
        render(old);
      } catch {
        state = null;
        $('seats').innerHTML = $('board').innerHTML = ''
      }
    }
    showError(err);
  } finally {
    $('switch').disabled = false;
    busy = false;
    $('controls').removeAttribute('aria-busy');
  }
}

function send(action, amount) {
  if (!active() || busy) return;
  const req = {
    turn: state.turn,
    action
  };
  if (amount != null) req.amount = amount;
  if (action === 'allin' || (action === 'call' && state.to_call === state.stacks['你'])) {
    pop('confirm', '确认全下', '<p>投入剩余的 ' + state.stacks['你'] +
      ' 枚虚拟筹码？</p><div class="modalbuttons"><button id="cancel" class="secondary">取消</button><button id="confirm" class="primary">确认全下</button></div>'
      );
    $('cancel').onclick = closePop;
    $('confirm').onclick = () => {
      closePop();
      sync('act', req)
    };
  } else sync('act', req);
}
$('switch').onclick = () => {
  if (busy) return;
  pop('rooms', '切换牌桌', ['13', 'alpha'].map(r => '<button class="choice ' + (r === room ? 'active' : '') +
      '" data-room="' + r + '"><b>' + rooms[r] + (r === room ? '<small>当前牌桌</small>' : '') +
      '</b><small>' + (r === '13' ? '规则与抽样估计 · 五种对手风格' : '自我博弈 · 翻前策略与翻后 PPO 网络') + '</small></button>')
    .join('') + '<p style="margin-top:15px">两桌独立保存。切换不会弃牌，也不会替你行动。</p>');
  document.querySelectorAll('[data-room]').forEach(b => b.onclick = () => {
    closePop();
    room = b.dataset.room;
    localStorage.setItem('river.room', room);
    history.replaceState(null, '', '?table=' + room);
    state = book = null;
    for (const id of ['seats', 'board', 'controls', 'history', 'mini', 'round']) $(id)
  .replaceChildren();
    sync();
  });
};
$('play').onclick = $('refresh').onclick = () => sync();
window.addEventListener('focus', () => {
  if (!modal && !busy && Date.now() - lastTime > 4000) sync()
});

function card(c, animate = false) {
  if (!c) return '<div class="slot"><img alt="" src="mark.svg"></div>';
  const suit = c.slice(-1);
  return '<div class="card ' + ('♥♦'.includes(suit) ? 'red ' : '') + (animate ? 'dealt' : '') +
    '"><div class="corner">' + esc(c.slice(0, -1)) + '<em>' + esc(suit) +
    '</em></div><big aria-hidden="true">' + esc(suit) + '</big></div>';
}

function parseLog(s) {
  const events = [{
      street: '翻前'
    }],
    fold = new Set(),
    shown = {},
    last = {};
  let phase = '翻前';
  for (const text of s.log || []) {
    const street = text.match(/^(翻牌|转牌|河牌) (.*)/);
    if (street) {
      phase = street[1];
      events.push({
        street: phase,
        cards: street[2]
      });
      continue
    }
    const deal = text.match(/^(\S+) 摊牌 (.*)/);
    if (deal) {
      shown[deal[1]] = deal[2];
      events.push({
        info: deal[1] + ' 摊牌',
        value: deal[2]
      });
      continue
    }
    const back = text.match(/^退回未跟注部分 (\S+) (\d+)/);
    if (back) {
      events.push({
        info: '退回 ' + back[1],
        value: back[2]
      });
      continue
    }
    const m = text.match(/^(\S+)(?: [A-Z]+ )?(小盲|大盲|弃牌|过牌|加注至|下注|跟注)(?: (\d+))?$/);
    if (!m) continue;
    const [, name, move, amount] = m;
    const position = s.seats.find(x => x.name === name)?.position;
    if (!position) continue;
    const event = {
      name,
      move,
      amount,
      position,
      phase
    };
    events.push(event);
    last[name] = event;
    if (move === '弃牌') fold.add(name);
  }
  return {
    events,
    fold,
    shown,
    last,
    phase
  };
}
const seatXY = [
  [50, 102],
  [2, 54],
  [19, 9],
  [50, 0],
  [81, 9],
  [98, 54]
];
const chipXY = [
  [65, 79],
  [17, 53],
  [30, 29],
  [44, 20],
  [70, 29],
  [83, 53]
];
const at = ([x, y]) => 'style="left:' + x + '%;top:' + y + '%"';

function pendingSeats() {
  const styles = ['岩石型', '常规型', '紧凶型', '松凶型', '跟注站', '玩家'];
  return book.ledger.map((x, i) => ({
    name: x.player,
    position: positions[(i + 6 - book.last_completed % 6) % 6],
    start: x.chips,
    style: styles[i]
  }));
}

// Only a settled hand carries the public receipt. Match the engine's two
// six-card rounds by position, independently of the hero's screen location.
function settledHands(s) {
  if (s.done !== true || !s.proof || s.seats?.length !== 6) return null;
  const deck = s.proof.split('|')[2];
  if (!/^(?:[2-9TJQKA][shdc]){52}$/.test(deck)) return null;
  const faces = deck.slice(0, 24).match(/../g).map(([rank, suit]) =>
    (rank === 'T' ? '10' : rank) + '♠♥♦♣'['shdc'.indexOf(suit)]);
  const hands = {};
  for (const {name, position} of s.seats) {
    const index = positions.indexOf(position);
    if (index < 0) return null;
    hands[name] = faces[index] + ' ' + faces[index + 6];
  }
  return hands['你'] === s.hole ? hands : null;
}

function drawSeats(log, newHand, s = state) {
  const seats = s.seats || pendingSeats();
  const hands = settledHands(s);
  $('seats').classList.toggle('revealed', !!hands);
  const heroPos = positions.indexOf(seats.find(x => x.name === '你').position);
  $('seats').innerHTML = seats.map(({
    name,
    position,
    start,
    style
  }) => {
    const i = (positions.indexOf(position) + 6 - heroPos) % 6,
      me = i === 0;
    const out = log.fold.has(name),
      win = s.pots?.some(p => p.won_by.includes(name));
    const stack = s.stacks?.[name] ?? start;
    const last = log.last[name];
    let tag = out ? '弃牌' : win ? '赢得底池' : me && s.turn ? '轮到你行动' : last?.phase === log.phase && !['小盲',
      '大盲'
    ].includes(last?.move) ? last?.move : '';
    if (!stack && !s.done && s.hand && !out) tag = '全下';
    if (s.done && !win && !out) tag = me ? '已结算' : '摊牌';
    const cards = hands ? hands[name] : me ? (!out && s.hole) : log.shown[name];
    const front = cards ? cardlist(cards).map(c => card(c, newHand)).join('') : '';
    const badge = '<span class="badge ' + (position === 'BTN' ? 'dealer' : '') + '">' + (position ===
      'BTN' ? 'D' : position) + '</span>';
    const back = s.hand && !s.done && !out ?
      '<div class="back"><img alt="" src="back.svg"><img alt="" src="back.svg"></div>' : '';
    const avatar = me ? '<div class="pocket">' + front + '</div>' :
      '<div class="face"><span class="portrait"><img src="' + portraits[name] + '" alt=""></span>' +
      (front ? '<div class="shown">' + front + '</div>' : back) + '</div>';
    const bet = s.contributed?.[name];
    const hot = tag === '加注至' || tag === '下注';
    if (tag === '加注至') tag = '加注';
    const chip = bet ? '<div class="betmark b' + i + '" ' + at(chipXY[i]) + '><i class="coin ' + (bet <=
      2 ? 'blue' : 'red') + '"></i>' + bet + '</div>' : '';
    return '<div class="seat s' + i + (out ? ' out' : '') + (me ? ' hero' : '') + (win ? ' win' : '') +
      '" ' + at(seatXY[i]) + ' title="' + name + ' · ' + position + ' · ' + style + '">' + avatar +
      '<div class="plate">' + badge + '<b>' + name + '</b><strong>' + stack + '</strong></div>' + (tag ?
        '<span class="tag ' + (hot ? 'hot' : '') + '">' + tag + '</span>' : '') + '</div>' + chip;
  }).join('') + (!hands && log.fold.has('你') ?
    '<div class="muck" aria-hidden="true"><img alt="" src="back.svg"><img alt="" src="back.svg"></div>' : '');
}

function drawBoard(log, old, newHand, s = state) {
  if (!s.hand) {
    $('board').innerHTML = '<div class="watermark">River<small>POKER</small></div>';
    return
  }
  const shown = cardlist(s.board),
    prev = newHand ? 0 : cardlist(old?.board).length;
  const pot = s.done ? s.pots.reduce((sum, p) => sum + p.chips, 0) : s.pot;
  $('board').innerHTML = '<div class="pot"><i class="coin"></i>' + (s.done ? '总底池' : '底池') + ' <strong>' +
    pot + '</strong></div>' +
    '<div class="cards">' + Array.from({
      length: 5
    }, (_, i) => card(shown[i], i >= prev)).join('') + '</div>' +
    '<div class="street">' + (s.done ? '已结算' : log.phase + ' · ' + s.in_hand.length + ' 人') + '</div>';
}

function drawLog(log, s = state) {
  let rows = !s.hand ? '<p style="margin-top:18px">发牌后显示本手行动。</p>' : log.events.map(e => {
    if (e.street) return '<div class="logstreet">' + e.street + '<b>' + esc(e.cards || '') + '</b></div>';
    if (e.info) return '<div class="line">' + esc(e.info) + '<b>' + esc(e.value) + '</b></div>';
    const cls = {
      弃牌: 'dim',
      加注至: 'hot',
      下注: 'hot',
      跟注: 'pass',
      过牌: 'pass'
    } [e.move] || '';
    return '<div class="event ' + (e.name === '你' ? 'me' : '') + '"><span class="pos">' + e.position +
      '</span><b>' + e.name + '</b><span class="move ' + cls + '">' + e.move + '</span>' + (e.amount ?
        '<strong>' + e.amount + '</strong>' : '') + '</div>';
  }).join('');
  if (s.turn) rows += '<div class="next">' + icon('time', 17) + '轮到你<span>' + (s.to_call ? '需跟 ' + s
    .to_call : '可过牌') + '</span></div>';
  if (s.done) rows += '<div class="logstreet">结算</div>' + pools();
  $('history').innerHTML = rows;
  $('history').scrollTop = $('history').scrollHeight;
}

function pools() {
  return state.pots.map((p, i) => '<div class="line"><small>' + (i ? '边池 ' + i : '主池') + '</small><span>' + p
    .won_by.join('、') + (p.won_by.length > 1 ? ' 平分' : ' 赢得') + ' ' + p.chips + '</span></div>').join('');
}
$('logOpen').onclick = () => {
  pop('log', '行动记录', $('history').innerHTML +
    '<div class="modalbuttons"><button id="reload" class="secondary">刷新牌桌</button></div>');
  $('reload').onclick = () => {
    closePop();
    sync()
  }
};

function metric(label, n, cls = '') {
  return '<div class="metric"><small>' + label + '</small><b class="' + cls + '">' + esc(n) + '</b></div>'
}

function metrics() {
  const n = book.last_completed,
    net = self().net;
  return metric('已完成', n + ' 手') + metric('净盈亏', sign(net), color(net)) + metric('入池率', n ? Math.round(book
    .stats[1] * 100 / n) + '%' : '—');
}

function render(old) {
  const s = state,
    log = parseLog(s),
    newHand = old?.commitment !== s.commitment;
  $('round').textContent = s.hand ? '第 ' + s.hand + ' 手' : '六人桌';
  $('seal').disabled = !s.hand;
  drawSeats(log, newHand);
  drawBoard(log, old, newHand);
  drawLog(log);
  $('mini').innerHTML = metrics();
  controls();
}

function actionBtn(id, label, key, cls = '') {
  return '<button id="' + id + '" class="' + cls + '">' + label + '<kbd>' + key + '</kbd></button>';
}

function controls() {
  const s = state,
    root = $('controls');
  if (!active()) {
    const rebuy = !self().chips;
    const message = s.done ? '<strong class="' + color(s.net) + '">本手 ' + sign(s.net) + '</strong>' :
      '<strong>' + rooms[room] + '</strong>';
    root.innerHTML = '<div class="bigrow">' + message + '<span class="muted">筹码 ' + self().chips + '</span>' +
      (s.done ? '<button id="review" class="secondary">本手回顾</button>' : '') +
      '<button id="advance" class="primary">' + (rebuy ? '补码 200' : s.done ? '下一手' : book.last_completed ?
        '继续发牌' : '开始发牌') + '</button></div>';
    if (s.done) $('review').onclick = review;
    $('advance').onclick = () => sync(rebuy ? 'rebuy' : 'start');
    return;
  }
  const wager = s.legal.find(x => x.includes(' '));
  const canAll = s.legal.includes('allin'),
    due = s.to_call;
  const cancel = s.legal.includes('fold') ? actionBtn('fold', '弃牌', 'F') : '';
  const pass = actionBtn('pass', due ? '跟注 <span>' + due + '</span>' : '过牌', 'C', 'call');
  const raise = wager ? actionBtn('wager', (wager.startsWith('bet') ? '下注' : '加注至') +
    ' <span id="value"></span>', 'R', 'raise') : canAll ? actionBtn('wager', '全下', 'R', 'raise') : '';
  root.innerHTML = (wager ?
      '<div class="row"><div class="preset" id="preset"></div><div class="slider"><button id="minus" aria-label="减少筹码">−</button><input id="range" type="range" aria-label="下注滑块"><button id="plus" aria-label="增加筹码">+</button></div><label class="amount"><i class="coin"></i><input id="amount" aria-label="目标总额" type="number" inputmode="numeric"></label></div>' :
      '') +
    '<div class="btns">' + cancel + pass + raise + '</div>';
  if (cancel) $('fold').onclick = () => send('fold');
  $('pass').onclick = () => send(due ? 'call' : 'check');
  if (!wager) {
    if (canAll) $('wager').onclick = () => send('allin');
    return
  }
  const [verb, bounds] = wager.split(' '), [min, max] = bounds.split('..').map(Number);
  const range = $('range'),
    amount = $('amount');
  for (const el of [range, amount]) {
    el.min = min;
    el.max = max;
    el.step = 1
  }
  const top = s.contributed['你'] + due;
  const target = frac => Math.min(max, Math.max(min, top + Math.round((s.pot + due) * frac)));
  const pre = s.street === 0 && top === 2;
  const options = pre ? [
    ['2.5 BB', 5],
    ['3 BB', 6],
    ['4 BB', 8],
    ['满池', target(1)]
  ] : [
    ['1/3 池', target(1 / 3)],
    ['1/2 池', target(.5)],
    ['2/3 池', target(2 / 3)],
    ['满池', target(1)]
  ];
  if (canAll) options.push(['全下', max]);
  $('preset').innerHTML = options.map(([k, n]) => '<button data-n="' + Math.min(max, Math.max(min, n)) +
    '">' + k + '</button>').join('');
  const set = (n, typed = false) => {
    const valid = Number.isSafeInteger(n) && n >= min && n <= max;
    if (valid) $('toast').hidden = true;
    if (valid) {
      range.value = n;
      if (!typed) amount.value = n
    }
    $('value').textContent = valid ? n : '—';
    $('wager').disabled = !valid;
    range.style.setProperty('--fill', (range.value - min) / Math.max(max - min, 1) * 100 + '%');
    $('minus').disabled = +range.value <= min;
    $('plus').disabled = +range.value >= max;
    for (const button of $('preset').children) button.classList.toggle('selected', valid && Number(button
      .dataset.n) === n);
    amount.setAttribute('aria-invalid', String(!valid));
    amount.title = '本轮总额 ' + min + '–' + max;
  };
  for (const b of $('preset').children) b.onclick = () => set(+b.dataset.n);
  range.oninput = () => set(+range.value);
  $('minus').onclick = () => set(+range.value - 1);
  $('plus').onclick = () => set(+range.value + 1);
  amount.oninput = () => set(amount.valueAsNumber, true);
  amount.onfocus = () => amount.select();
  amount.onchange = () => {
    if ($('wager').disabled) notice('请输入 ' + min + ' 到 ' + max + ' 的整数')
  };
  $('wager').onclick = () => {
    const n = amount.valueAsNumber;
    if (n === max && canAll) send('allin');
    else if (Number.isSafeInteger(n) && n >= min && n <= max) send(verb, n)
  };
  set(pre ? Math.min(max, 6) : target(.5));
}
document.addEventListener('keydown', e => {
  if (e.repeat || busy || $('popup').open || e.ctrlKey || e.altKey || e.metaKey || e.target.matches(
      'input,textarea')) return;
  const key = e.key.toLowerCase();
  const btn = {
    f: 'fold',
    c: 'pass',
    r: 'wager'
  } [key];
  if (btn && active()) $(btn)?.click();
});
// Track only public contributions, up to each decision. No future cards enter the price.
function priceReview(s) {
  let pot = 0,
    top = 0,
    paid = {},
    spent = 0,
    lines = [];
  for (const e of parseLog(s).events) {
    if (e.street) {
      paid = {};
      top = 0;
      continue
    }
    if (!e.name) continue;
    const was = paid[e.name] || 0;
    if (e.name === '你' && top > was && !['小盲', '大盲'].includes(e.move)) {
      const due = Math.min(top - was, s.seats.find(x => x.name === '你').start - spent);
      if (due > 0) lines.push('<p>' + e.phase + ' · 你选择' + e.move + (e.amount || '') + '。当时底池 ' + pot +
        '，跟注需要 ' + due + '，占跟注后底池的 ' + (due / (pot + due) * 100).toFixed(1) + '%。</p>');
    }
    const amount = Number(e.amount || 0) - (e.move === '加注至' ? was : 0);
    pot += amount;
    paid[e.name] = was + amount;
    top = Math.max(top, paid[e.name]);
    if (e.move === '大盲') top = Math.max(2, top);
    if (e.name === '你') spent += amount;
  }
  return lines.length ? '<h3>决策时的底池赔率</h3>' + lines.join('') + '<small>仅列即时价格。后续下注、有效筹码和边池会影响实际收益。</small>' :
    '';
}

function review() {
  const s = state;
  let html = '<div class="metrics">' + metric('本手', sign(s.net), color(s.net)) + metric('结余', s.stacks['你']) +
    metric('总盈亏', sign(self().net), color(self().net)) + '</div>';
  html += pools() + priceReview(s);
  if (s.last_ten) {
    const t = s.last_ten.stats;
    html += '<h3>最近十手</h3><p>净盈亏 ' + sign(s.last_ten.net) + '，主动入池 ' + t[1] + ' 次，翻前加注 ' + t[2] + ' 次，摊牌 ' +
      t[5] + ' 次。</p>';
  }
  html += '<h3>手牌与行动</h3><p>' + esc(s.hole) + ' · ' + (esc(s.board) || '未发公共牌') + '</p>' + $('history')
    .innerHTML + '<div class="modalbuttons"><button class="secondary" id="verifyLink">查看封牌与重放</button></div>';
  pop('review', '第 ' + s.hand + ' 手回顾', html);
  $('verifyLink').onclick = seal;
}

function seal() {
  const s = state;
  if (!s?.hand) return;
  let data = {
    commitment: s.commitment
  };
  if (s.done) Object.assign(data, {
    proof: s.proof,
    moves: s.moves
  });
  if (s.policy_sha256) Object.assign(data, {
    policy_sha256: s.policy_sha256,
    post_policy_sha256: s.post_policy_sha256
  });
  const raw = JSON.stringify(data, null, 2);
  pop('seal', '第 ' + s.hand + ' 手 · 封牌核验', '<p>' + (s.done ?
      '核对开局摘要，用相同程序、权重及 Python 版本重放本手。凭据包含已结束的完整牌序，请妥善保存。' : '开局摘要已固定牌序和初始状态。结算后可在此核验并复制本手凭据。') +
    '</p><pre>' + esc(raw) +
    '</pre><p id="verdict"></p><div class="modalbuttons"><button class="secondary" id="copy">复制凭据</button>' +
    (s.done ? '<button class="primary" id="verify">核验并重放</button>' : '') + '</div>');
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(raw);
      $('copy').textContent = '已复制'
    } catch {
      $('verdict').textContent = '请手动选中上方凭据复制。'
    }
  };
  if (s.done) $('verify').onclick = async () => {
    const verdict = $('verdict');
    try {
      const d = await api('verify', {
        commitment: s.commitment,
        proof: s.proof,
        moves: s.moves
      });
      if (!d.verified) throw Error('未通过封牌核验');
      if (typeof d.replay === 'string') {
        verdict.textContent = d.replay;
        return
      }
      const same = ['log', 'stacks', 'net', 'pots', 'board'].every(k => JSON.stringify(s[k]) === JSON
        .stringify(d.replay[k]));
      verdict.textContent = same ? '封牌核验通过，行动、公共牌和结算重放一致。' : '封牌核验通过，重放结果与记录不符。';
    } catch (e) {
      verdict.textContent = e.message
    }
  };
}
$('seal').onclick = seal;
$('stats').onclick = $('toStats').onclick = () => {
  if (!book) return;
  const stats = book.stats,
    ratio = (n, d) => d ? (100 * n / d).toFixed(1) + '%' : '—';
  pop('stats', rooms[room] + ' · 战绩', '<div class="metrics">' + metrics() + '</div>' +
    '<p>仅统计已结算的手牌。补码计入投入，净盈亏已扣除补码。</p>' +
    '<h3>我的打法</h3><div class="metrics">' + metric('翻前加注率', ratio(stats[2], stats[0])) + metric('翻后进攻率',
      ratio(stats[3], stats[4])) + metric('摊牌次数', stats[5]) + '</div>' +
    '<table><thead><tr><th>玩家</th><th>筹码</th><th>累计补码</th><th>净盈亏</th></tr></thead><tbody>' + [...book
      .ledger
    ].sort((a, b) => b.net - a.net).map(r => '<tr><td>' + r.player + '</td><td>' + r.chips + '</td><td>' +
      r.rebuy + '</td><td class="' + color(r.net) + '">' + sign(r.net) + '</td></tr>').join('') +
    '</tbody></table>');
};
$('help').onclick = () => pop('help', '玩法与快捷键',
  '<p>六人无限注，盲注 1 / 2。每人起始 200 枚虚拟筹码，D 标记庄位。将鼠标停在头像上查看位置与风格。</p><h3>轮到你时</h3><p><kbd>F</kbd> 弃牌　<kbd>C</kbd> 过牌或跟注　<kbd>R</kbd> 下注或加注</p><h3>弃牌与亮牌</h3><p>弃牌后会快速播放剩余行动。按 <kbd>→</kbd> 或点「快进到亮牌」直接查看结算。六个人的底牌都会亮出，包括已弃牌者的底牌。点击「下一手」再发牌。也可在播放中点「快进到下一手」直接跳过。</p><h3>选择金额</h3><p>加注显示本轮投入的目标总额，包含已经投入的筹码。按底池比例选择时先计算跟注后的底池，再加上该比例的筹码。全下需二次确认。</p><h3>续局与核验</h3><p>关闭网页会保留进行中的牌局。用同一练习目录和同一 Python 版本即可继续。结算后可重放，进入下一手前请复制需要保留的凭据。不要同时在两个窗口行动。</p>'
  );

let trainingOffline = false, pollId = 0;
const hasValue = v => typeof v === 'number' && Number.isFinite(v);
const count = v => hasValue(v) ? fmt(v) : '—';
const rate = v => hasValue(v) ? sign(v.toFixed(2)) : '—';
const timestamp = v => hasValue(v) ? v * 1000 : Date.parse(v);
const activeJob = d => ['starting', 'training', 'evaluating'].includes(d?.state);

const trainingPhases = {
  phase3: {
    name: '第三阶段', title: '翻后 PPO',
    arms: {control: '原方案对照', aligned: '实战规则对齐', bb: '按大盲计分'}
  },
  phase4: {
    name: '第四阶段', title: '翻后训练',
    arms: {range: '手牌范围估计', plan: '跨轮下注规划', league: '自我博弈联赛'}
  }
};
const phaseInfo = d => Object.hasOwn(trainingPhases, d?.stage) ? trainingPhases[d.stage] : null;

function trainingTitle() {
  const phase = phaseInfo(training);
  if (phase) return phase.name + ' · ' + phase.title;
  return training?.enabled && training?.target ? '第二阶段 · 翻后 PPO' : '训练进度';
}

function syncWarning(d) {
  if (trainingOffline) return '本地服务连接中断，等待重新同步';
  if (!activeJob(d)) return '';
  const source = timestamp(d.updated_at), synced = timestamp(d.synced_at);
  const last = hasValue(synced) ? synced : source;
  if (!hasValue(last) || Date.now() - last > 45000) return '未收到最新进度，以下为上次快照';
  if (hasValue(source) && Date.now() - source > 180000) return '训练机已超过 3 分钟未更新';
  return '';
}

function trainingMeter(label, value, target, unit) {
  if (!hasValue(value) || !hasValue(target) || target <= 0) return '';
  const pct = Math.max(0, Math.min(100, value / target * 100));
  return '<div class="train-line"><span>' + label + ' ' + fmt(value) + ' / ' + fmt(target) + ' ' + unit +
    '</span><b>' + pct.toFixed(2) + '%</b></div><progress aria-label="' + label + '" value="' + pct +
    '" max="100"></progress>';
}

function trainingResult(d, key, label) {
  const delta = d[key + '_delta'];
  if (!hasValue(delta)) return '';
  const lo = d[key + '_lo'], hi = d[key + '_hi'];
  const interval = hasValue(lo) && hasValue(hi) ? '95% 区间 [' + rate(lo) + ', ' + rate(hi) + ']' : '';
  return '<div class="train-result"><div class="train-line"><b>' + label + '</b><strong class="' +
    color(delta) + '">' + rate(delta) + ' BB/100</strong></div><div class="train-line"><small>' +
    count(d[key + '_n']) + ' 组配对</small><small>' + interval + '</small></div></div>';
}

function branchTraining(d, phase) {
  const branch = Object.hasOwn(phase.arms, d.arm) ? phase.arms[d.arm] : '';
  const holdout = d.evaluating_holdout === true;
  const evaluating = d.state === 'evaluating';
  const valid = count(d.eval_done) + ' / ' + count(d.eval_total);
  const progress = evaluating ? trainingMeter(holdout ? '独立终验' : '本轮验证',
    d.eval_hands, d.eval_target, '组') : '';
  const remaining = hasValue(d.eval_target) && hasValue(d.eval_hands)
    ? fmt(Math.max(0, d.eval_target - d.eval_hands)) + ' 组' : '—';
  const current = evaluating ? metric('本轮剩余', remaining) :
    metric('训练手数 / 秒', hasValue(d.speed) ? fmt(Math.round(d.speed)) : '—');
  const overview = (evaluating ?
    '<p>评测期间按组更新，训练手数暂时不变。</p>' + progress : '') +
    '<div class="metrics">' + metric('累计更新', count(d.steps)) + current + metric('候选验证次数', valid) + '</div>';
  if (!branch || holdout || d.state === 'finished') return overview;
  return overview + '<div class="train-line"><b>' + branch + '</b><small>种子 ' + count(d.seed_index) +
    ' / 3　轮次 ' + count(d.round) + ' / 2</small></div>' +
    trainingMeter('本分支', d.arm_hands, d.arm_target, '手');
}

function phaseTwo(d) {
  const detail = d.state === 'evaluating' ? trainingMeter(d.stage === 'holdout' ? '独立检验' : '本轮评测',
    d.eval_done, d.eval_total, '组') : '';
  return '<div class="metrics">' + metric('训练轮次', count(d.epoch)) + metric('更新次数', count(d.steps)) +
    metric('训练手数 / 秒', hasValue(d.speed) ? fmt(Math.round(d.speed)) : '—') + '</div>' + detail +
    '<p>每 500 万手评测一次。连续 4 次未明显改善时提前停止，当前连续未改善 ' + count(d.stale) + ' 次。</p>';
}

function trainingBody() {
  const d = training || {};
  const phase = phaseInfo(d);
  const deployed = phase && d.state === 'finished' && d.passed === true && d.deployed === true;
  const version = deployed ? phase.name : '第一阶段';
  const current = '<span>阿尔法咖喱桌 · 现役' + version + '</span>';
  const warning = syncWarning(d);
  const notice = warning ? '<p class="train-warning" role="status">' + warning + '</p>' : '';
  if (!d.enabled || !d.state || d.state === 'waiting') {
    return '<div class="training-panel">' + notice + current + '<p>' + (d.enabled ?
      '正在等待训练机的状态更新。' : '未连接训练任务。启动服务时可用 --training-file 指定训练进度文件。') + '</p></div>';
  }
  const status = {
    training: '自我博弈中',
    evaluating: d.evaluating_holdout === true || d.stage === 'holdout' ? '独立终验中' : '候选验证中',
    finished: d.stop_reason === 'patience' ? '已提前停止' : '训练已结束',
    failed: '任务中断',
    starting: '准备中'
  };
  const title = Object.hasOwn(status, d.state) ? status[d.state] : '进度快照';
  const label = activeJob(d) && warning ? '上次状态 · ' + title : title;
  const tone = running() ? 'positive' : d.state === 'failed' ? 'negative' : '';
  const stamp = v => hasValue(timestamp(v)) ? new Date(timestamp(v)).toLocaleString('zh-CN', {hour12:false}) : '—';
  let gate = '候选策略须通过独立终验后才能用于实战。';
  if (phase && d.state === 'finished') {
    if (d.passed === false) gate = '独立终验未通过，保留现役策略。';
    if (d.passed === true) gate = deployed ? '独立终验通过，' + version + '策略已启用。' :
      d.deployed === false ? '独立终验通过，尚未部署。' : '独立终验通过，等待确认部署状态。';
  }
  const criteria = phase ? '终验要求收益增量的 95% 区间下界高于 0，两类对手的平均增量均为正，且各角色无显著退步。' :
    '翻前策略和翻后 PPO 各训练了 600 万手。';
  const latest = hasValue(d.latest_hands) ? '最近验证 · ' + fmt(d.latest_hands / 10000) + ' 万手' : '最近验证';
  const results = trainingResult(d, 'latest', latest) + trainingResult(d, 'holdout', '独立终验');
  const best = hasValue(d.best_delta_bb100) ? '<small>最佳验证 ' + rate(d.best_delta_bb100) + ' BB/100</small>' : '';
  return '<div class="training-panel">' + notice +
    '<div class="train-line"><strong class="' + tone + '">' + label + '</strong><small>' + esc(d.gpu || '') +
    '</small></div>' + trainingMeter('累计训练', d.hands, d.target, '手') +
    (phase ? branchTraining(d, phase) : phaseTwo(d)) +
    '<div class="train-policy">' + current + '<p>' + gate + '</p></div>' +
    (results || best ? '<div class="train-line"><small>相对第一阶段的收益增量</small>' + best + '</div>' + results : '') +
    '<p class="train-criteria">' + criteria + '</p><div class="train-line train-stamp"><small>训练机更新 ' +
    stamp(d.updated_at) + '</small><small>本机同步 ' + stamp(d.synced_at) + '</small></div></div>';
}

function running() {
  return activeJob(training) && !syncWarning(training);
}
async function progress() {
  const id = ++pollId;
  try {
    const r = await fetch('/api/training', {cache: 'no-store'});
    if (!r.ok) throw Error();
    const data = await r.json();
    if (id !== pollId) return;
    training = data;
    trainingOffline = false;
  } catch {
    if (id !== pollId) return;
    trainingOffline = true;
  }
  $('live').classList.toggle('on', !!running());
  if (modal === 'training') {
    document.querySelector('#popup h2').textContent = trainingTitle();
    $('content').innerHTML = trainingBody();
  }
}
$('training').onclick = () => {
  pop('training', trainingTitle(), trainingBody());
  progress()
};
async function init() {
  if (!preferred) {
    $('switch').disabled = true;
    busy = true;
    try {
      const b = await api('balance');
      if (!b.active) {
        const a = await api('balance', {
          table: 'alpha'
        });
        if (a.active) room = 'alpha';
      }
    } catch {} finally {
      busy = false
    }
  }
  await sync();
}
progress();
setInterval(progress, 10000);
init();
