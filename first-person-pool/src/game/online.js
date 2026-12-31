const request = async (path, data, token) => {
  const res = await fetch('/api/rooms' + path, { method: data === undefined ? 'GET' : 'POST', headers: { ...(data === undefined ? {} : {'Content-Type':'application/json'}), ...(token ? {'Authorization':'Bearer '+token} : {}) }, ...(data === undefined ? {} : {body:JSON.stringify(data)}) });
  let out; try { out = await res.json(); } catch { throw new Error('Online rooms are not available on this server.'); }
  if (!res.ok) throw new Error(out.error || 'Room request failed');
  return out;
};
export class OnlineRoom {
  static async create() { return new OnlineRoom(await request('', {})); }
  static async join(code) { return new OnlineRoom(await request('/'+code.toUpperCase()+'/join', {})); }
  constructor(info) { Object.assign(this, info); }
  state() { return request('/'+this.code, undefined, this.token); }
  shoot(revision, call, shot, cue) { return request('/'+this.code+'/shot', {revision, call, shot, cue}, this.token); }
}
