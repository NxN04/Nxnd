import { cp, mkdir, rm } from 'node:fs/promises';
await rm('public',{recursive:true,force:true});
await mkdir('public');
for(const p of ['index.html','styles.css','src','vendor']) await cp(p,'public/'+p,{recursive:true});
