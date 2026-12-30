// Cloudflare Workers module. Bind a private KV namespace as BACKUPS.
const MAX=512*1024,TTL=365*24*60*60;
const ORIGINS=new Set(['https://wihg65.github.io','https://localhost','http://localhost','capacitor://localhost','null']);
function response(value,status,origin){return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':origin||'https://wihg65.github.io','Vary':'Origin','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','X-Content-Type-Options':'nosniff'}})}
async function boundedJSON(request){
  if(Number(request.headers.get('Content-Length')||0)>MAX)throw new Error('size');
  const reader=request.body?.getReader();if(!reader)throw new Error('body');let count=0,parts=[];
  for(;;){const {done,value}=await reader.read();if(done)break;count+=value.byteLength;if(count>MAX){await reader.cancel();throw new Error('size')}parts.push(value)}
  const all=new Uint8Array(count);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.byteLength}return JSON.parse(new TextDecoder().decode(all))
}
const b64=/^[A-Za-z0-9+/]+={0,2}$/;
// Raid events use a separate append-only namespace. Legacy backup routes are unchanged.
const raidId=/^[a-zA-Z0-9_-]{1,100}$/;
function validRaidEnvelope(e){return e&&typeof e.id==='string'&&raidId.test(e.id)&&typeof e.iv==='string'&&e.iv.length===16&&b64.test(e.iv)&&typeof e.data==='string'&&e.data.length>=24&&e.data.length<=400000&&b64.test(e.data)}
async function handleRaid(path,body,env,origin){
 const prefix='raid:v1:'+body.key+':';
 if(path==='/v2/raid/push'){
  if(!Array.isArray(body.events)||body.events.length<1||body.events.length>8||!body.events.every(validRaidEnvelope)||new Set(body.events.map(e=>e.id)).size!==body.events.length)return response({error:'Invalid event batch'},400,origin);
  // Unique operation IDs make retransmission idempotent; no profile snapshot is overwritten.
  await Promise.all(body.events.map(e=>env.BACKUPS.put(prefix+e.id,JSON.stringify({id:e.id,iv:e.iv,data:e.data}))));
  return response({ok:true},200,origin)
 }
 if(body.cursor!==undefined&&(typeof body.cursor!=='string'||body.cursor.length>2048))return response({error:'Invalid cursor'},400,origin);
 const page=await env.BACKUPS.list({prefix,limit:20,...(body.cursor?{cursor:body.cursor}:{})});
 const values=await Promise.all(page.keys.map(k=>env.BACKUPS.get(k.name,'json')));
 return response({events:values.filter(validRaidEnvelope),cursor:page.list_complete?'':page.cursor},200,origin)
}
export default {async fetch(request,env){
  const origin=request.headers.get('Origin');if(origin&&!ORIGINS.has(origin))return response({error:'Origin not allowed'},403,null);
  const url=new URL(request.url);
  if(request.method==='OPTIONS')return response({},200,origin);
  if(request.method!=='POST'||!['/v1/save','/v1/load','/v2/raid/push','/v2/raid/pull'].includes(url.pathname))return response({error:'Not found'},404,origin);
  if(!env.BACKUPS)return response({error:'Backup storage not bound'},503,origin);
  let body;try{body=await boundedJSON(request)}catch{return response({error:'Invalid or oversized backup'},400,origin)}
  if(!body||typeof body.key!=='string'||!/^[a-f0-9]{64}$/.test(body.key))return response({error:'Invalid code'},400,origin);
  const key='backup:'+body.key;
  try{
    if(url.pathname.startsWith('/v2/raid/'))return await handleRaid(url.pathname,body,env,origin);
    if(url.pathname==='/v1/load'){const saved=await env.BACKUPS.get(key,'json');return saved?response({backup:saved},200,origin):response({error:'No backup'},404,origin)}
    const p=body.backup;if(!p||p.version!==1||typeof p.salt!=='string'||p.salt.length!==24||!b64.test(p.salt)||typeof p.iv!=='string'||p.iv.length!==16||!b64.test(p.iv)||typeof p.data!=='string'||p.data.length<24||p.data.length>MAX-512||!b64.test(p.data))return response({error:'Invalid encrypted payload'},400,origin);
    await env.BACKUPS.put(key,JSON.stringify({version:1,salt:p.salt,iv:p.iv,data:p.data}),{expirationTtl:TTL});
    return response({ok:true},200,origin)
  }catch{return response({error:'Backup storage unavailable'},503,origin)}
}};
