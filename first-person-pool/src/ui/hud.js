// Everything drawn in HTML. Reads game state and reports what the player pressed.
import { legalBalls } from '../rules/versus.js';
import { POCKET_NAMES } from '../physics/table.js';
import { CONTROLS, RULES, PHYSICS } from './pages.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(on) {
    this.on = on; this.tab = 'Play'; this.toastUntil = 0;
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.currentTarget.blur(); fn(); });
    click('menuBtn', on.menu); click('mainBtn', on.main); click('standBtn', on.stand); click('guideBtn', on.guide);
    click('tipBtn', () => this.toggle('tipPanel')); click('undoBtn', on.undo);
    const setCall=()=>on.call(+$('callBall').value, $('callPocket').value==='' ? null : +$('callPocket').value);
    $('callBall').addEventListener('change',setCall); $('callPocket').addEventListener('change',setCall);
    click('tipReset', () => on.tip(0, 0));
    for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => this.closePops());
    $('elev').addEventListener('input', (e) => on.elev(+e.target.value));

    const drag = (el, move, end) => {
      let id = null, last = null;
      el.addEventListener('pointerdown', (e) => { id = e.pointerId; last = e; el.setPointerCapture(id); move(e, null); e.preventDefault(); });
      el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { move(e, last); last = e; } });
      for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, (e) => { if (e.pointerId === id) { id = null; end && end(t === 'pointerup'); } });
    };
    drag($('powerTrack'), (e, l) => { const r = $('powerTrack').getBoundingClientRect(), k = (e.clientY - r.top) / r.height; on.power(this.pull ? k : 1 - k, !l); }, (ok) => on.powerEnd(ok));
    drag($('fine'), (e, l) => { if (l) on.fine(e.clientX - l.clientX); });
    drag($('pad'), (e) => { const r = $('pad').getBoundingClientRect(), s = r.width / 2.2; on.tip((e.clientX - r.left - r.width / 2) / s, -(e.clientY - r.top - r.height / 2) / s); });
  }

  toggle(id) { const o = $(id).hidden; this.closePops(); $(id).hidden = !o; }
  open(id) { this.closePops(); $(id).hidden = false; }
  isOpen(id) { return !$(id).hidden; }
  closePops() { $('tipPanel').hidden = true; }

  toast(text, foul = false, ms = 4200) {
    const s = $('status'); s.textContent = text; s.hidden = !text; s.classList.toggle('foul', foul); $('score').hidden = !!text; this.toastUntil = performance.now() + ms; this.sticky = null;
  }
  hint(text) { if (performance.now() < this.toastUntil || this.sticky === text) return; const s = $('status'); this.sticky = text; s.textContent = text; s.hidden = !text; s.classList.remove('foul'); $('score').hidden = !!text; }

  update(g) {
    const playing = g.phase !== 'menu', down = g.phase === 'down', pick = ['stand', 'place', 'down'].includes(g.phase);
    $('bar').hidden = $('deck').hidden = !playing || g.phase === 'over';
    $('bar').hidden = !playing;
    $('tools').hidden = $('power').hidden = $('fine').hidden = !down;
    if (!pick) this.closePops();
    $('callPanel').hidden = !playing || !g.canCall || !pick || g.phase==='place';
    $('matchInfo').hidden = !playing || !g.versus;
    if (!playing) return;
    if(g.versus){
      const groups=g.game.groups.map((group,i)=>'P'+(i+1)+' '+(group||'open')).join(' · ');
      $('matchInfo').textContent=(g.room ? 'Room '+g.room.code+' · '+(!g.room.ready?'Waiting for friend':g.myTurn?'Your turn':'Opponent turn') : 'Player '+(g.game.player+1)+' to shoot')+' · '+groups;
      if(!$('callPanel').hidden){
        const ids=legalBalls(g.game,g.onTable()), key=ids.join(',');
        if(this.callKey!==key){this.callKey=key;$('callBall').replaceChildren(new Option('Choose ball',''), ...ids.map(id=>new Option(id+' ball',id)));}
        if(!$('callPocket').options.length)$('callPocket').replaceChildren(new Option('Choose pocket',''), ...POCKET_NAMES.map((name,i)=>new Option(name,i)));
        $('callBall').value=g.call?.ball||'';$('callPocket').value=g.call?.pocket??'';
      }
    }
    const table = g.onTable(), n = g.game.shots;
    $('shots').textContent = `${n} ${n === 1 ? 'shot' : 'shots'}`; $('left').textContent = `${table.length} left`;
    const main = $('mainBtn'), stand = $('standBtn'), undo = $('undoBtn');
    const label = { place: 'Place ball', stand: 'Line up shot', down: 'Shoot', stroke: '…', roll: 'Skip ahead' }[g.phase] || '';
    main.textContent = label; main.hidden = !label || (down && this.pull); main.disabled = !g.myTurn && g.phase !== 'roll' || g.phase === 'stroke' || (g.phase === 'place' && !g.placeOk) || (down && !g.limits.possible);
    stand.hidden = !(down || g.phase === 'stand' && (!g.versus || g.game.hand));
    stand.textContent = down ? 'Stand up' : 'Move ball';
    undo.hidden = g.versus || !(g.phase === 'stand' && g.undo);
    if (down) this.updateShot(g);
  }

  updateShot(g) {
    const s = g.shot, L = g.limits, pct = Math.round(s.power * 100);
    $('powerOut').textContent = `${pct}%`; $('powerTrack').setAttribute('aria-valuenow', pct);
    const [bar, knob] = $('powerTrack').children, y = `${s.power * 100}%`;
    $('power').classList.toggle('pull', this.pull); bar.style.height = y;
    if (this.pull) { knob.style.top = y; knob.style.bottom = 'auto'; } else { knob.style.bottom = y; knob.style.top = 'auto'; }
    $('powerWord').textContent = this.pull && !s.power ? 'Pull and release' : `${L.speed.toFixed(1)} m/s`;
    const el = L.elev * 180 / Math.PI, min = L.min * 180 / Math.PI;
    const dot = $('tipBtn').firstElementChild; dot.style.transform = `translate(${s.a * 33}px,${-s.b * 33}px)`;
    $('tipText').textContent = `Cue ${el.toFixed(0)}°${L.rest ? ', on the rest' : ''}`;
    $('dot').setAttribute('transform', `translate(${s.a * 100} ${-s.b * 100})`);
    $('tipName').textContent = tipName(s.a, s.b);
    $('elevOut').textContent = `${el.toFixed(1)}°`; if (document.activeElement !== $('elev')) $('elev').value = el;
    $('elevNote').textContent = !L.possible ? 'No room for the cue here' : min > 2 ? `Needs at least ${min.toFixed(1)}° to clear ${L.by === 'rail' ? 'the rail' : `the ${L.by} ball`}` : 'The cue is clear';
    const gb = $('guideBtn'), mode = g.settings.guide; gb.classList.toggle('on', mode !== 'off'); gb.lastElementChild.textContent = { off: 'Guide off', simple: 'Guide', full: 'Guide full' }[mode];
    $('fine').style.setProperty('--o', `${(s.aim * -4902) % 60}px`);
  }

  ask(title, text, options, pick) {
    const c = $('choice'); c.children[0].textContent = title; c.children[1].textContent = text;
    c.children[2].replaceChildren(...options.map((o, i) => { const b = document.createElement('button'); b.textContent = o.label; if (!i) b.className = 'go'; b.addEventListener('click', () => { c.hidden = true; pick(o.id); }); return b; }));
    c.hidden = false;
  }
  hideAsk() { $('choice').hidden = true; }

  onlineError(message) { const el=$('onlineError');if(el)el.textContent=message; }
  showMenu(g) { $('menu').hidden = false; this.closePops(); this.drawMenu(g); }
  hideMenu() { $('menu').hidden = true; }

  drawMenu(g) {
    const tabs = ['Play', 'Settings', 'Controls', 'Rules', 'Physics'];
    $('tabs').replaceChildren(...tabs.map((t) => { const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-selected', t === this.tab); b.addEventListener('click', () => { this.tab = t; this.drawMenu(g); }); return b; }));
    const p = $('page'); p.scrollTop = 0;
    if (this.tab === 'Controls') p.innerHTML = CONTROLS;
    else if (this.tab === 'Rules') p.innerHTML = RULES;
    else if (this.tab === 'Physics') p.innerHTML = PHYSICS;
    else if (this.tab === 'Play') {
      const btn = (cls, t, s, fn) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = `${t}<small>${s}</small>`; b.addEventListener('click', fn); return b; };
      const list = [];
      if (g.canResume) list.push(btn('go', 'Continue', 'Back to the table', this.on.resume));
      list.push(btn(g.canResume ? '' : 'go', 'Solo', 'Clear the table in as few shots as possible', ()=>this.on.start('solo')));
      list.push(btn('', 'Local 1v1', 'Two players on one device · 8-ball', ()=>this.on.start('versus')));
      list.push(btn('', 'Create online room', 'Share a private room code with a friend', ()=>this.on.online('create')));
      const join=document.createElement('div');join.className='join';join.innerHTML='<input id="roomCode" placeholder="8-character room code" maxlength="8" autocomplete="off" aria-label="Room code"><button>Join room</button><small id="onlineError" role="status"></small>';join.querySelector('button').onclick=()=>this.on.online('join',join.querySelector('input').value.trim());
      const d = document.createElement('div'); d.className = 'play'; d.append(...list,join); p.replaceChildren(d);
    } else {
      const d = document.createElement('div'); d.className = 'set';
      const seg = (key, name, opts) => {
        const f = document.createElement('fieldset'); f.innerHTML = `<legend>${name}</legend><div class="seg"></div>`;
        for (const [v, t] of opts) { const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-pressed', g.settings[key] === v); b.addEventListener('click', () => { this.on.setting(key, v); const y = p.scrollTop; this.drawMenu(g); p.scrollTop = y; }); f.lastElementChild.append(b); }
        d.append(f);
      };
      seg('guide', 'Cue ball guide', [['off', 'Off'], ['simple', 'To first hit'], ['full', 'Whole path']]);
      seg('stroke', 'Stroke', [['set', 'Set power, then shoot'], ['pull', 'Pull back and release']]);
      seg('quality', 'Graphics', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]);
      seg('aimSpeed', 'Aim speed', [[0.5, 'Slow'], [1, 'Normal'], [2, 'Fast']]);
      seg('watch', 'After the shot', [['rise', 'Stand up to watch'], ['stay', 'Stay down']]);
      seg('volume', 'Sound', [[0, 'Off'], [0.35, 'Quiet'], [0.8, 'Full']]);
      seg('cloth', 'Cloth', [['blue', 'Blue'], ['green', 'Green'], ['wine', 'Wine'], ['slate', 'Grey']]);
      seg('left', 'Player', [[false, 'Right-handed'], [true, 'Left-handed']]);
      seg('skin', 'Skin tone', [[0, 'Light'], [1, 'Tan'], [2, 'Brown'], [3, 'Dark']]);
      p.replaceChildren(d);
    }
  }
}

export function tipName(a, b) {
  const v = b > 0.06 ? 'Follow' : b < -0.06 ? 'Draw' : '', h = a > 0.06 ? 'right english' : a < -0.06 ? 'left english' : '';
  const amt = Math.hypot(a, b) > 0.38 ? 'Heavy ' : Math.hypot(a, b) < 0.2 ? 'Light ' : '';
  const t = [v.toLowerCase(), h].filter(Boolean).join(' and ');
  return t ? (amt + t).replace(/^./, (c) => c.toUpperCase()) : 'Centre ball';
}
