// The controller: joins input, physics, rules, camera and interface.
import { R, STEP, TABLE, HEAD_X } from '../physics/constants.js';
import { World, makeBall, ON } from '../physics/engine.js';
import { strike, clampTip, minElevation, maxCueSpeed, needsRest, powerToSpeed, LIMITS } from '../physics/cue.js';
import { rackEightBall, canPlaceCue, findCueSpot, spotBall } from '../physics/rack.js';
import { predict } from '../physics/predict.js';
import { newGame, afterShot } from '../rules/solo.js';
import { newMatch, validCall, afterVersusShot } from '../rules/versus.js';
import { OnlineRoom } from './online.js';
import { readOutcome } from '../rules/outcome.js';
import { Stage } from '../render/stage.js';
import { Hud } from '../ui/hud.js';
import { Sound } from './audio.js';
import { standPose, downPose, watchPose, bearingBehind, bridgePose } from './player.js';

const KEY = 'first-person-pool';
const DEFAULTS = { guide: 'simple', stroke: 'set', quality: 'auto', aimSpeed: 1, watch: 'rise', volume: 0.8, cloth: 'blue', left: false, skin: 1 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => t * t * (3 - 2 * t);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* private mode */ } } };

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.settings = { ...DEFAULTS, ...store.get('-settings') };
    this.stage = new Stage(canvas); this.sound = new Sound();
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.phase = 'menu'; this.best = store.get('-best'); this.seed = (Date.now() % 1e9) | 0;
    this.game = newGame(); this.call = null; this.room = null; this.world = new World(rackEightBall(this.seed));
    this.shot = { aim: 0, a: 0, b: 0, power: 0.45, elevUser: 0, elev: 0.03, speed: 1 };
    this.limits = { possible: true, min: 0, elev: 0, speed: 1, rest: false, by: null };
    this.st = { th: Math.PI - 0.5, away: 0.75, height: 0.88 }; this.rise = 0.62;
    this.keys = new Set(); this.canResume = false; this.dirty = true; this.frames = [];
    this.hud = new Hud({
      menu: () => this.pause(), main: () => this.main(), stand: () => this.standBtn(), guide: () => this.cycleGuide(),
      undo: () => this.takeBack(), tip: (a, b) => this.setTip(a, b), elev: (d) => { this.shot.elevUser = d * Math.PI / 180; this.touch(true); },
      power: (p, first) => this.dragPower(p, first), powerEnd: (ok) => this.releasePower(ok), fine: (px) => this.turn(-px * 0.000204),
      resume: () => this.resume(), start: (mode) => this.startMode(mode), online: (action, code) => this.openOnline(action, code), call: (ball, pocket) => { this.call = {ball, pocket}; this.touch(); }, setting: (k, v) => this.setSetting(k, v)
    });
    this.bindInput();
    for (const k of Object.keys(DEFAULTS)) this.applySetting(k);
  }

  // ---------- start, save, settings ----------
  boot(saved) {
    const s = saved || store.get('-solo') || store.get('-versus');
    if (s && Array.isArray(s.balls) && s.balls.length === 16 && s.game) {
      try { this.load(s); this.canResume = true; } catch { this.world = new World(rackEightBall(this.seed)); this.game = newGame(); }
    }
    this.hud.showMenu(this);
    addEventListener('resize', () => { this.stage.resize(); this.dirty = true; });
    document.addEventListener('visibilitychange', () => { this.lastT = 0; });
    requestAnimationFrame((t) => this.frame(t));
  }
  save() {
    const src = this.before || this; // a shot in progress is saved as it stood before the stroke
    return { v: 2, seed: this.seed, game: src.game, balls: src.world.balls.map((b) => ({ ...b })), aim: this.shot.aim };
  }
  load(s) {
    this.seed = s.seed; this.game = { ...(s.game.mode === 'versus' ? newMatch() : newGame()), ...s.game };
    this.world = new World(s.balls.map((b) => ({ ...makeBall(b.id, 0, 0), ...b }))); this.shot.aim = s.aim || 0;
  }
  setSetting(k, v) { this.settings[k] = v; store.set('-settings', this.settings); this.applySetting(k); this.touch(true); }
  applySetting(k) {
    const s = this.settings, small = Math.min(screen.width, screen.height) < 700;
    if (k === 'quality') { this.stage.setQuality(s.quality === 'auto' ? (small ? 'medium' : 'high') : s.quality); this.frames = []; }
    if (k === 'cloth') this.stage.setCloth(s.cloth);
    if (k === 'skin') this.stage.setSkin(s.skin);
    if (k === 'volume') this.sound.volume = s.volume;
    if (k === 'stroke') { this.hud.pull = s.stroke === 'pull'; if (this.hud.pull) this.shot.power = 0; else if (!this.shot.power) this.shot.power = 0.45; }
    if (k === 'guide' && s.guide === 'off') this.stage.guide.hide();
  }
  cycleGuide() { const o = ['off', 'simple', 'full']; this.setSetting('guide', o[(o.indexOf(this.settings.guide) + 1) % 3]); }
  touch(shot = false) { this.dirty = true; if (shot) this.stale = true; }

  // ---------- game flow ----------
  get versus() { return this.game.mode === 'versus'; }
  get myTurn() { return !this.room || this.room.ready && this.game.player === this.room.player && !this.onlineBusy && this.game.winner === null; }
  get canCall() { return this.versus && this.game.broken && this.myTurn; }
  saveLocal() { if (!this.room) store.set(this.versus ? '-versus' : '-solo', this.save()); }
  startMode(mode) {
    this.leaveOnline(); this.hud.hideMenu(); this.canResume = true; this.paused = null;
    this.newRack(mode);
  }
  leaveOnline() { clearInterval(this.roomTimer); this.room = null; this.onlineBusy = false; this.onlineResult = null; }
  async openOnline(action, code) {
    if (this.connecting) return; this.connecting = true;
    try {
      const room = await (action === 'create' ? OnlineRoom.create() : OnlineRoom.join(code));
      this.leaveOnline(); this.room = room; this.paused = null; this.canResume = true;
      this.hud.hideMenu(); this.applyOnline(room);
      this.roomTimer = setInterval(() => this.pollRoom(), 1200);
    } catch(e) { this.hud.onlineError(e.message); } finally { this.connecting = false; }
  }
  async pollRoom() {
    const room=this.room;
    if (!room || this.onlineBusy || ['stroke','roll','menu','over'].includes(this.phase) || this.polling) return;
    this.polling=true;
    try { const data=await room.state(); if(this.room!==room)return;
      room.ready=data.ready;
      if(data.revision>room.revision) {
        if(data.last && data.revision===room.revision+1 && data.last.player!==room.player && this.phase!=='menu'){
          this.world=new World(data.last.initial.map(b=>({...makeBall(b.id,0,0),...b})));
          this.shot={...this.shot,...data.last.shot}; this.updateLimits(); this.onlineResult=data; this.startStroke();
        } else this.applyOnline(data);
      } else if(this.phase==='waiting' && this.myTurn) this.beginTurn(); else this.touch();
    } catch(e) { this.hud.toast(e.message,true); } finally { this.polling=false; }
  }
  applyOnline(data) {
    if(!this.room)return;
    this.room.revision=data.revision; this.room.ready=data.ready;
    this.seed=data.seed; this.game=data.game; this.world=new World(data.balls.map(b=>({...makeBall(b.id,0,0),...b})));
    this.stage.resetSlots(); this.before=this.undo=null; this.stroke=null; this.onlineResult=null; this.onlineBusy=false;
    this.walkTo(bearingBehind(this.world.ball(0),this.shot.aim));
    if(data.last?.text) this.hud.toast(data.last.text,data.last.bad);
    if(this.game.winner!==null) return this.finish();
    if(this.myTurn) this.beginTurn(); else {this.call=null; this.setPhase('waiting');}
  }
  newRack(mode = this.versus ? 'versus' : 'solo', player = 0) {
    this.seed = (this.seed * 48271 + 11) % 2147483647;
    this.world = new World(rackEightBall(this.seed)); this.game = mode === 'versus' ? newMatch(player) : newGame(); this.stage.resetSlots(); this.before = this.undo = null;
    this.hud.hideAsk(); this.shot.aim = 0; this.st.away = 0.7; this.walkTo(Math.PI - 0.35);
    this.hud.toast(this.versus ? 'Player '+(this.game.player+1)+' breaks' : 'Your break', false, 2200); this.beginTurn();
  }
  beginTurn() {
    this.call = null; this.shot.a = this.shot.b = 0; this.shot.elevUser = 0; this.before = null;
    if (this.settings.stroke === 'pull') this.shot.power = 0;
    this.stage.guide.hide();
    if (this.versus ? this.game.winner !== null : !this.onTable().length) return this.finish();
    if (this.game.hand || this.world.ball(0).state !== ON) this.pickUp(); else this.setPhase('stand');
    this.saveLocal(); this.touch(true);
  }
  setPhase(p) { this.phase = p; this.touch(true); }
  area() { return this.game.hand === 'head' || !this.game.broken ? 'head' : 'table'; }
  pickUp() {
    const c = this.world.ball(0), area = this.area();
    if (c.state !== ON || !canPlaceCue(this.world.balls, c.x, c.y, area)) { const s = findCueSpot(this.world.balls, area); Object.assign(c, makeBall(0, s.x, s.y)); }
    this.placeOk = true; this.setPhase('place');
  }
  finish() {
    this.phase = 'over'; this.hud.toast(''); this.undo = null;
    if(this.versus) {
      if(!this.room) store.set('-versus',null);
      this.canResume=false;
      const winner=this.game.winner+1, online=!!this.room;
      this.hud.ask('Player '+winner+' wins', '8-ball match complete.', [...(online?[]:[{id:'next',label:'New match'}]),{id:'menu',label:'Menu'}], id=>{if(id==='next')this.newRack('versus',1-this.game.winner);else{this.leaveOnline();this.phase='menu';this.hud.showMenu(this);}});
      this.touch(); return;
    }
    const n = this.game.shots, record = !this.best || n < this.best, old = this.best;
    if (record) { this.best = n; store.set('-best', n); }
    store.set('-solo', null); this.canResume = false;
    this.hud.ask('Table cleared', `${n} shots${this.game.scratches ? `, ${this.game.scratches} scratched` : ''}. ${record ? (old ? `New best, down from ${old}.` : 'That is your first score to beat.') : `Your best is ${old}.`}`,
      [{ id: 'next', label: 'Rack again' }, { id: 'menu', label: 'Menu' }], (id) => { if (id === 'next') this.newRack(); else { this.phase = 'menu'; this.hud.showMenu(this); } });
    this.touch();
  }
  pause() { if (this.phase === 'menu') return; if(this.onlineBusy || this.phase==='stroke'||this.phase==='roll')return; this.paused = this.phase; this.phase = 'menu'; this.hud.tab = 'Play'; this.canResume = true; this.hud.showMenu(this); this.touch(); }
  resume() {
    this.sound.wake(); this.hud.hideMenu();
    if (this.paused) { this.phase = this.paused; this.paused = null; this.touch(true); }
    else { this.walkTo(bearingBehind(this.world.ball(0), this.shot.aim)); if(this.myTurn)this.beginTurn();else this.setPhase('waiting'); }
  }

  // ---------- shot set-up ----------
  onTable() { return this.world.balls.filter((b) => b.id && b.state === ON).map((b) => b.id); }
  setTip(a, b) { Object.assign(this.shot, clampTip(a, b)); this.touch(true); }
  turn(d) { if (this.phase !== 'down') return; this.shot.aim = wrap(this.shot.aim + d); this.touch(true); }
  setPower(p) { this.shot.power = clamp(p, 0, 1); this.touch(true); }
  dragPower(p, first) { if (this.phase !== 'down') return; if (first) this.pulling = this.settings.stroke === 'pull'; this.setPower(p); }
  releasePower(ok) {
    if (!this.pulling) return; this.pulling = false;
    if (ok && this.shot.power > 0.04) { if (!this.shoot()) this.setPower(0); } else this.setPower(0);
  }

  // Works out what a person could do with this shot: cue clearance, reach and top speed.
  updateLimits() {
    const c = this.world.ball(0), s = this.shot, e = minElevation(this.world.balls, c, s.aim, s.a, s.b);
    const elev = clamp(Math.max(e.elev, s.elevUser), 0, LIMITS.maxElev), rest = needsRest(c, s.aim), max = maxCueSpeed(elev, rest);
    s.elev = elev; s.speed = powerToSpeed(s.power, max);
    this.limits = { possible: e.possible, min: e.elev, elev, speed: s.speed, rest, by: e.blockedBy };
    this.pose = bridgePose(this.world.balls, c, s, rest, this.settings.left);
  }

  main() {
    this.sound.wake();
    if (!this.myTurn && this.phase !== 'roll') return;
    if (this.phase === 'place') { if (this.placeOk) { this.setPhase('stand'); } }
    else if (this.phase === 'stand') this.getDown();
    else if (this.phase === 'down') this.shoot();
    else if (this.phase === 'roll') { this.skip = true; }
  }
  standBtn() { if (this.phase === 'down') this.standUp(); else if (this.phase === 'stand' && (!this.versus || this.game.hand)) this.pickUp(); }
  getDown() {
    const c = this.world.ball(0), p = standPose(this.st, c).eye;
    this.shot.aim = Math.atan2(c.y - p[1], c.x - p[0]); this.setPhase('down'); this.glide(0.75);
  }
  standUp() { this.hud.closePops(); this.st.th = bearingBehind(this.world.ball(0), this.shot.aim); this.stage.guide.hide(); this.setPhase('stand'); this.glide(0.7); }

  shoot() {
    if (this.phase !== 'down' || !this.myTurn) return false;
    this.updateLimits();
    if (!this.limits.possible) { this.hud.toast('No room for the cue. Try another angle.'); return false; }
    if(this.versus && !validCall(this.game,this.onTable(),this.call)){this.hud.toast('Call your ball and pocket first',true);return false;}
    if(this.room){
      this.onlineBusy=true;this.touch();
      const room=this.room, cb=this.world.ball(0);
      room.shoot(room.revision,this.call,this.shot,{x:cb.x,y:cb.y}).then(data=>{
        if(this.room!==room)return;this.onlineResult=data;this.shot={...this.shot,...data.last.shot};this.startStroke();
      }).catch(e=>{this.onlineBusy=false;this.hud.toast(e.message,true);this.touch();});
      return true;
    }
    return this.startStroke();
  }
  startStroke() {
    this.hud.closePops();
    if (this.stale && this.phase==='down') this.refreshGuide(Infinity);
    this.before = { world: this.world.clone(), game: { ...this.game }, aim: this.shot.aim, call: this.call };
    const pull = Math.min(this.pose.bridge - 0.03, 0.05 + 0.2 * this.shot.power);
    this.stroke = { t: 0, pull, from: this.pullGap(), hit: false }; this.fired = { ...this.shot }; this.struckFrom = { ...this.world.ball(0) };
    this.setPhase('stroke');
    return true;
  }
  pullGap() { return this.settings.stroke === 'pull' ? 0.012 + Math.min((this.pose?.bridge || 0.2) - 0.03, 0.05 + 0.2 * this.shot.power) * (this.shot.power > 0 ? 1 : 0) : 0.012; }

  // Returns the gap between tip and ball, and how far the cue has been lifted away.
  strokeStep(dt) {
    const s = this.stroke; s.t += dt;
    const back = s.from > 0.02 ? 0 : 0.5, hold = 0.12, fwd = Math.max(0.05, 2 * s.pull / this.fired.speed), t = s.t;
    if (t < back) { s.gap = s.from + (s.pull - s.from + 0.012) * ease(t / back); return; }
    if (t < back + hold) { s.gap = Math.max(s.from, s.pull + 0.012); return; }
    const f = (t - back - hold) / fwd, g0 = Math.max(s.from, s.pull + 0.012);
    if (f < 1) { s.gap = g0 * (1 - f * f); return; }
    if (!s.hit) { s.hit = true; this.fire(); }
    const a = (f - 1) * fwd; s.gap = -(0.03 + 0.09 * this.fired.power) * (1 - Math.exp(-a * 16)); s.lift = a > 0.45 ? (a - 0.45) * (a - 0.45) * 1.6 : 0;
    if (s.lift > 0.5) this.stroke = null;
  }
  fire() {
    const w = this.world; this.rollPose = downPose(this.struckFrom, this.fired, this.rise, this.limits.rest, this.settings.left);
    w.beginShot(); strike(w.ball(0), this.fired); this.heard = 0; this.skip = false; this.acc = 0;
    this.sound.play({ type: 'cue', v: this.fired.speed }); this.stage.guide.dim(true); this.phase = 'roll'; this.watchT = 0;
  }

  settled() {
    this.stroke = null; this.stage.guide.dim(false); this.stage.guide.hide();
    if(this.onlineResult){this.applyOnline(this.onlineResult);return;}
    const o = readOutcome(this.world.events), b = this.before; this.lastOutcome = o;
    this.st.th = bearingBehind(this.struckFrom, this.fired.aim); this.st.away = 0.7; this.glide(0.9);
    this.undo = b;
    const r = this.versus ? afterVersusShot(b.game,o,b.world.balls.filter(x=>x.id&&x.state===ON).map(x=>x.id),b.call) : afterShot(b.game, o, this.onTable().length); this.game = r.game;
    for (const id of r.respot) { spotBall(this.world.balls, id); this.stage.slots.delete(id); }
    if (r.text) this.hud.toast(r.text, r.bad, 2800);
    if(r.rerack){ const state={...this.game,broken:false,hand:'head'};this.newRack('versus',state.player);this.game=state;this.beginTurn();return;}
    this.beginTurn();
  }
  takeBack() {
    if (!this.undo || this.versus) return;
    this.world = this.undo.world; this.world.trackSpin = true; this.shot.aim = this.undo.aim; this.game = { ...this.game, hand: null, broken: this.undo.game.broken }; this.undo = null; // the shot still counts
    this.stage.resetSlots();
    this.walkTo(bearingBehind(this.world.ball(0), this.shot.aim)); this.beginTurn();
  }

  // ---------- prediction ----------
  refreshGuide(budget) {
    this.stale = false; if (this.settings.guide === 'off') return;
    const p = predict(this.world, this.shot, { mode: this.settings.guide, budgetMs: budget });
    this.prediction = p; this.stage.guide.show(p);
    this.partial = p.cut; this.partialAt = performance.now(); // ran out of time: finish once the player pauses
  }

  // ---------- camera ----------
  glide(sec) { if (this.view) this.tr = { from: this.view, t: 0, d: this.reduced.matches ? 0.01 : sec }; this.touch(); }
  walkTo(th) { this.walk = { from: this.st.th, d: wrap(th - this.st.th), t: 0, dur: this.reduced.matches ? 0.01 : 0.5 + Math.abs(wrap(th - this.st.th)) * 0.55 }; this.touch(); }
  viewTarget(dt) {
    const c = this.world.ball(0), on = c.state === ON;
    if (this.phase === 'down') return downPose(c, this.shot, this.rise, this.limits.rest, this.settings.left);
    if (this.phase === 'stroke') return downPose(this.struckFrom, this.fired, this.rise, this.limits.rest, this.settings.left);
    if (this.phase === 'roll') {
      if (this.settings.watch === 'stay') return this.rollPose;
      this.watchT += dt; const k = ease(clamp((this.watchT - 0.35) / 1.5, 0, 1)), f = this.focus ||= { x: c.x, y: c.y };
      if (on) { const s = Math.min(1, dt * 1.6); f.x += (c.x - f.x) * s; f.y += (c.y - f.y) * s; }
      return mix(this.rollPose, watchPose(this.rollPose, f), k);
    }
    this.focus = null;
    return standPose(this.st, on ? c : null);
  }
  stepView(dt) {
    if (this.walk) { const w = this.walk; w.t += dt / w.dur; this.st.th = w.from + w.d * ease(Math.min(1, w.t)); if (w.t >= 1) this.walk = null; this.dirty = true; }
    let v = this.viewTarget(dt);
    if (this.tr) { this.tr.t += dt / this.tr.d; if (this.tr.t >= 1) this.tr = null; else v = mix(this.tr.from, v, ease(this.tr.t)); this.dirty = true; }
    this.view = v;
  }

  // ---------- frame ----------
  frame(t) {
    requestAnimationFrame((n) => this.frame(n));
    const dt = this.lastT ? Math.min(0.05, (t - this.lastT) / 1000) : 1 / 60; this.lastT = t;
    this.tick(dt);
  }
  tick(dt) {
    if (this.phase !== 'menu') this.keyInput(dt);
    if (this.stroke) { this.strokeStep(dt); this.dirty = true; }
    if (this.phase === 'roll') {
      this.dirty = true;
      if (this.skip) { this.world.settle(); if (this.world.events.length > this.heard) this.heard = this.world.events.length; }
      this.acc += dt;
      while (this.acc >= STEP && this.world.moving()) { this.world.step(); this.acc -= STEP; }
      for (; this.heard < this.world.events.length; this.heard++) this.sound.play(this.world.events[this.heard]);
      if (!this.world.moving() && (!this.stroke || this.skip)) this.settled();
    }
    if (this.phase === 'down') {
      if (this.stale) { this.updateLimits(); this.refreshGuide(12); this.dirty = true; }
      else if (this.partial && performance.now() - this.partialAt > 130) { this.refreshGuide(Infinity); this.dirty = true; }
    }
    const intro = this.phase === 'menu' && !this.paused && !this.reduced.matches;
    if (intro) { this.st.th += dt * 0.05; this.dirty = true; }
    if (this.phase === 'place' || this.phase === 'stand' || this.phase === 'down' || this.phase === 'waiting') this.hud.hint(this.phase === 'place' ? (this.placeOk ? 'Ball in hand. Drag the cue ball' : 'The cue ball cannot go there') : '');
    if (!this.dirty) { this.idle = true; return; }
    this.dirty = false;
    this.stepView(dt); this.draw(dt); this.hud.update(this); this.measure(dt);
  }
  draw(dt) {
    const s = this.stage, w = this.world, c = w.ball(0);
    if (s.syncBalls(w, dt)) this.dirty = true;
    const cueShown = this.phase === 'down' || !!this.stroke; s.showRig(cueShown);
    if (this.stroke) s.poseCue(this.struckFrom, this.fired, this.pose, { gap: this.stroke.gap ?? 0.012, lift: this.stroke.lift || 0, left: this.settings.left });
    else if (this.phase === 'down') s.poseCue(c, this.shot, this.pose, { gap: this.pullGap(), left: this.settings.left });
    s.placeRing.visible = this.phase === 'place'; if (s.placeRing.visible) { s.placeRing.position.set(c.x, 0.0026, -c.y); s.placeRing.material.color.set(this.placeOk ? '#ffffff' : '#ff5a44'); }
    s.render(this.view.eye, this.view.look);
  }
  measure(dt) { // in Auto, step the graphics down if this device cannot keep up
    if (this.settings.quality !== 'auto' || this.idle) { this.idle = false; return; }
    this.frames.push(dt); if (this.frames.length < 90) return;
    const f = this.frames.sort((a, b) => a - b)[45]; this.frames = [];
    const order = ['low', 'medium', 'high'], i = order.indexOf(this.stage.quality);
    if (f > 1 / 34 && i > 0) { this.stage.setQuality(order[i - 1]); this.dirty = true; }
  }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas, pts = new Map(); let moved = 0, ball = false, pinch = 0;
    const ndc = (e) => [(e.clientX / c.clientWidth) * 2 - 1, 1 - (e.clientY / c.clientHeight) * 2];
    c.addEventListener('pointerdown', (e) => {
      this.sound.wake(); if (this.phase === 'menu') return;
      c.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; else moved = 99;
      if (this.phase === 'place' && pts.size === 1) { const q = this.world.ball(0), p = this.stage.pick(...ndc(e)); ball = !!p && Math.hypot(p.x - q.x, p.y - q.y) < 0.16; if (ball) this.grab = [q.x - p.x, q.y - p.y]; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); ball = false; }
    });
    c.addEventListener('pointermove', (e) => {
      const l = pts.get(e.pointerId); if (!l) return;
      const dx = e.clientX - l[0], dy = e.clientY - l[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.zoom((pinch - d) * 0.004); pinch = d; return; }
      if (moved < 5) return;
      if (ball) { const p = this.stage.pick(...ndc(e)); if (p) this.movePlace(p.x + this.grab[0], p.y + this.grab[1]); return; }
      if (this.phase === 'down') {
        // Slow drags are finer than fast ones.
        const v = Math.min(1, Math.abs(dx) / 14); this.turn(-dx * (0.00035 + 0.0019 * v) * this.settings.aimSpeed);
        this.rise = clamp(this.rise - dy * 0.0028, 0, 1); this.touch();
      } else if (this.phase === 'stand' || this.phase === 'place') { this.walk = null; this.st.th -= dx * 0.005; this.st.height = clamp(this.st.height + dy * 0.002, 0.4, 0.95); this.touch(); }
    });
    const up = (e) => { if (pts.delete(e.pointerId)) ball = false; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.phase === 'menu' || e.target.closest?.('.sheet,.pop')) return; const d = Math.sign(e.deltaY); if (this.phase === 'down' && this.settings.stroke === 'set') this.setPower(this.shot.power - d * 0.02); else this.zoom(d * 0.05); }, { passive: true });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (this.phase === 'menu') { if (k === 'escape' && this.paused) this.resume(); return; }
      if (e.target.matches?.('input,select,textarea')) return;
      if (e.target.matches?.('button') && (k === ' ' || k === 'enter')) return;
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
      this.keys.add(k); this.shift = e.shiftKey; if (e.repeat) return;
      if (k === ' ' || k === 'enter') this.main();
      else if (k === 'g') this.cycleGuide();
      else if (k === 'c') this.setTip(0, 0);
      else if (k === 'escape') { if (this.hud.isOpen('tipPanel')) this.hud.closePops(); else if (this.phase === 'down') this.standUp(); else this.pause(); }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.key.toLowerCase()); this.shift = e.shiftKey; });
    addEventListener('blur', () => this.keys.clear());
  }
  zoom(d) { if (this.phase === 'stand' || this.phase === 'place') { this.st.away = clamp(this.st.away + d, 0.42, 1.3); this.touch(); } }
  movePlace(x, y) {
    const c = this.world.ball(0), lx = TABLE.L / 2 - R - 0.002, ly = TABLE.W / 2 - R - 0.002;
    c.x = clamp(x, -lx, this.area() === 'head' ? HEAD_X : lx); c.y = clamp(y, -ly, ly);
    this.placeOk = canPlaceCue(this.world.balls, c.x, c.y, this.area()); this.touch(true);
  }
  keyInput(dt) {
    const k = this.keys; if (!k.size) { this.held = 0; return; }
    this.held = (this.held || 0) + dt;
    const ax = (a, b) => (k.has(b) ? 1 : 0) - (k.has(a) ? 1 : 0), fine = this.shift;
    if (this.phase === 'down') {
      const rate = fine ? 0.0012 : 0.008 + Math.min(1, this.held) * 0.22 * this.settings.aimSpeed, x = ax('arrowleft', 'arrowright') || ax('a', 'd');
      if (x) this.turn(-x * rate * dt);
      const y = ax('arrowdown', 'arrowup'); if (y) { this.rise = clamp(this.rise + y * dt * 0.8, 0, 1); this.touch(); }
      const p = ax('s', 'w'); if (p && this.settings.stroke === 'set') this.setPower(this.shot.power + p * dt * (fine ? 0.1 : 0.45));
      const e = ax('q', 'e'); if (e) { this.shot.elevUser = clamp(this.limits.elev + e * dt * 0.3, 0, LIMITS.maxElev); this.touch(true); }
      const i = ax('j', 'l'), j = ax('k', 'i'); if (i || j) this.setTip(this.shot.a + i * dt * 0.45, this.shot.b + j * dt * 0.45);
    } else if (this.phase === 'place' && (ax('arrowleft', 'arrowright') || ax('arrowdown', 'arrowup'))) {
      const c = this.world.ball(0), th = this.st.th, s = dt * (fine ? 0.05 : 0.3), r = ax('arrowleft', 'arrowright') * s, f = ax('arrowdown', 'arrowup') * s;
      this.movePlace(c.x - Math.cos(th) * f - Math.sin(th) * r, c.y - Math.sin(th) * f + Math.cos(th) * r);
    } else if (this.phase === 'stand' || this.phase === 'place') {
      const x = ax('a', 'd') || ax('arrowleft', 'arrowright'), y = ax('w', 's'); if (x) { this.walk = null; this.st.th += x * dt * 0.8; this.touch(); } if (y) this.zoom(y * dt * 0.6);
    }
  }
}

function mix(a, b, t) { const m = (p, q) => p.map((v, i) => v + (q[i] - v) * t); return { eye: m(a.eye, b.eye), look: m(a.look, b.look) }; }
