import { World, makeBall, ON } from './src/physics/engine.js';
import { rackEightBall, canPlaceCue, spotBall } from './src/physics/rack.js';
import { strike, clampTip, minElevation, maxCueSpeed, needsRest, powerToSpeed, LIMITS } from './src/physics/cue.js';
import { newMatch, validCall, afterVersusShot } from './src/rules/versus.js';
import { readOutcome } from './src/rules/outcome.js';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
const codegen=()=>crypto.randomUUID().replaceAll('-','').slice(0,8).toUpperCase();
export default { async fetch(req,env) {
  const u=new URL(req.url), parts=u.pathname.split('/').filter(Boolean);
  if(parts[0]!=='api'||parts[1]!=='rooms') return env.ASSETS.fetch(req);
  if(parts.length===2 && req.method==='POST') {
    const code=codegen(); return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request('https://room/'+code+'/create',{method:'POST'}));
  }
  const code=parts[2]?.toUpperCase();
  if(!/^[A-F0-9]{8}$/.test(code||'')) return fail('Invalid room code');
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request('https://room/'+code+'/'+(parts[3]||'state'),req));
}};
export class PoolRoom {
  constructor(ctx) { this.ctx=ctx; }
  async fetch(req) {
    return this.ctx.blockConcurrencyWhile(async()=>{
      const [code,action]=new URL(req.url).pathname.split('/').filter(Boolean);
      let state=await this.ctx.storage.get('room');
      const publicState=()=>({code,revision:state.revision,ready:state.tokens.length===2,game:state.game,balls:state.balls,seed:state.seed,last:state.last});
      if(action==='create'&&req.method==='POST'){
        if(state)return fail('Room already exists',409);
        const seed=Math.floor(Math.random()*2147483647);
        state={seed,revision:0,tokens:[crypto.randomUUID()],game:newMatch(),balls:rackEightBall(seed),last:null};
        await this.ctx.storage.put('room',state);
        return json({...publicState(),token:state.tokens[0],player:0});
      }
      if(!state)return fail('Room not found',404);
      if(action==='join'&&req.method==='POST'){
        if(state.tokens.length===2)return fail('Room is full',409);
        state.tokens.push(crypto.randomUUID());await this.ctx.storage.put('room',state);
        return json({...publicState(),token:state.tokens[1],player:1});
      }
      const token=req.headers.get('Authorization')?.slice(7), player=state.tokens.indexOf(token);
      if(player<0)return fail('Room access denied',403);
      if(action==='state'&&req.method==='GET')return json(publicState());
      if(action!=='shot'||req.method!=='POST')return fail('Unknown room action',404);
      if(state.tokens.length!==2||state.game.winner!==null||state.game.player!==player)return fail('Not your turn',409);
      const input=await req.json().catch(()=>null);
      if(!input||input.revision!==state.revision)return fail('Table changed; try again',409);
      const {call,shot,cue}=input;
      if(!shot||!['aim','a','b','power','elevUser'].every(k=>Number.isFinite(shot[k]))||shot.power<0||shot.power>1)return fail('Invalid stroke');
      const world=new World(state.balls.map(b=>({...makeBall(b.id,0,0),...b})));
      const cb=world.ball(0);
      if(state.game.hand){
        if(!cue||!Number.isFinite(cue.x)||!Number.isFinite(cue.y)||!canPlaceCue(world.balls,cue.x,cue.y,state.game.hand))return fail('Invalid cue ball placement');
        Object.assign(cb,makeBall(0,cue.x,cue.y));
      }
      const before=world.balls.filter(b=>b.id&&b.state===ON).map(b=>b.id);
      if(!validCall(state.game,before,call))return fail('Call a legal ball and pocket');
      const s={...shot,...clampTip(shot.a,shot.b)};
      const clearance=minElevation(world.balls,cb,s.aim,s.a,s.b);
      if(!clearance.possible)return fail('Cue is blocked');
      s.elev=Math.max(clearance.elev,Math.min(LIMITS.maxElev,Math.max(0,s.elevUser)));
      s.speed=powerToSpeed(s.power,maxCueSpeed(s.elev,needsRest(cb,s.aim)));
      const initial=world.balls.map(b=>({...b}));
      world.beginShot();strike(cb,s);world.settle();
      const result=afterVersusShot(state.game,readOutcome(world.events),before,call);
      for(const id of result.respot)spotBall(world.balls,id);
      state.game=result.game;state.balls=world.balls.map(b=>({...b}));
      if(result.rerack){state.seed=(state.seed*48271+11)%2147483647;state.balls=rackEightBall(state.seed);state.game={...state.game,broken:false,hand:'head'};}
      state.revision++;state.last={player,shot:s,initial,text:result.text,bad:result.bad};await this.ctx.storage.put('room',state);
      return json(publicState());
    });
  }
}
