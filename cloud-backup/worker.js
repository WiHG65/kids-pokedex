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
const acctEnc=new TextEncoder(),acctDec=new TextDecoder();
const acctHex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const acctB64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
const acctUnb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function accountKeys(secret){const hash=async label=>crypto.subtle.digest('SHA-256',acctEnc.encode(label+':'+secret));return {mac:await crypto.subtle.importKey('raw',await hash('account-verifier'),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']),wrap:await crypto.subtle.importKey('raw',await hash('account-wrap'),{name:'AES-GCM'},false,['encrypt','decrypt'])}}
async function accountMAC(key,value){return acctHex(await crypto.subtle.sign('HMAC',key,acctEnc.encode(value)))}
function fromHex(s){return Uint8Array.from(s.match(/../g)||[],x=>parseInt(x,16))}
async function accountThrottle(db,key,bucket,limit){const row=await db.prepare('INSERT INTO account_attempts (k,bucket,n) VALUES (?,?,1) ON CONFLICT(k,bucket) DO UPDATE SET n=n+1 RETURNING n').bind(key,bucket).first();return !!row&&row.n<=limit}
async function handleAccount(path,body,env,origin,request){
 const db=env.ACCOUNT_DB;if(!db||typeof env.ACCOUNT_SECRET!=='string'||env.ACCOUNT_SECRET.length<32)return response({error:'로그인 서버 설정 필요 (ACCOUNT_DB, ACCOUNT_SECRET)'},503,origin);
 const {username,pin,role}=body||{};if(typeof username!=='string'||!/^[a-z0-9][a-z0-9_-]{3,39}$/.test(username)||typeof pin!=='string'||!/^\d{6}$/.test(pin)||!['dohu','minhu'].includes(role))return response({error:'아이디 또는 코드 형식이 올바르지 않아요.'},400,origin);
 if(path.endsWith('/register')&&!(typeof body.code==='string'&&/^[A-HJ-NP-Z2-9]{12}(?:[A-HJ-NP-Z2-9]{8})?$/.test(body.code)))return response({error:'기존 연결 키가 올바르지 않아요.'},400,origin);
 const keys=await accountKeys(env.ACCOUNT_SECRET),id=await accountMAC(keys.mac,'id:'+username),ip=await accountMAC(keys.mac,'ip:'+(request.headers.get('CF-Connecting-IP')||'unknown')),bucket=Math.floor(Date.now()/900000);
 // D1 writes use the primary database; uniqueness and increments are atomic.
 await db.prepare('DELETE FROM account_attempts WHERE bucket < ?').bind(bucket-96).run();
 const byIp=await accountThrottle(db,'ip:'+ip,bucket,30);const byId=await accountThrottle(db,'id:'+id,bucket,5);
 if(!byIp||!byId)return response({error:'입력 횟수 초과. 잠시 후 다시 시도하세요 (최대 15분).'},429,origin);
 const aad=acctEnc.encode(id+':'+role),proof=acctEnc.encode('pin:'+id+':'+role+':'+pin);
 if(path.endsWith('/register')){
  const iv=crypto.getRandomValues(new Uint8Array(12)),wrapped=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},keys.wrap,acctEnc.encode(body.code)),verifier=acctHex(await crypto.subtle.sign('HMAC',keys.mac,proof));
  const fingerprint=await accountMAC(keys.mac,'sync:'+body.code);
  const result=await db.prepare('INSERT INTO family_accounts (id,role,verifier,iv,wrapped,fingerprint) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id,role,verifier,acctB64(iv),acctB64(wrapped),fingerprint).run();
  if(!result.meta.changes)return response({error:'이미 등록된 아이디 또는 기존 계정이에요. 로그인으로 연결해 주세요.'},409,origin);
  return response({role,code:body.code},200,origin)
 }
 const row=await db.prepare('SELECT role,verifier,iv,wrapped FROM family_accounts WHERE id=?').bind(id).first();
 if(!row||row.role!==role||!await crypto.subtle.verify('HMAC',keys.mac,fromHex(row.verifier),proof))return response({error:'아이디와 코드를 확인해 주세요.'},401,origin);
 const code=acctDec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:acctUnb64(row.iv),additionalData:aad},keys.wrap,acctUnb64(row.wrapped)));
 return response({role,code},200,origin)
}

export default {async fetch(request,env){
  const origin=request.headers.get('Origin');if(origin&&!ORIGINS.has(origin))return response({error:'Origin not allowed'},403,null);
  const url=new URL(request.url);
  if(request.method==='OPTIONS')return response({},200,origin);
  if(request.method!=='POST'||!['/v1/save','/v1/load','/v2/raid/push','/v2/raid/pull','/v3/account/register','/v3/account/login'].includes(url.pathname))return response({error:'Not found'},404,origin);
  if(!env.BACKUPS)return response({error:'Backup storage not bound'},503,origin);
  let body;try{body=await boundedJSON(request)}catch{return response({error:'Invalid or oversized backup'},400,origin)}
  if(url.pathname.startsWith('/v3/account/')){try{return await handleAccount(url.pathname,body,env,origin,request)}catch{return response({error:'로그인 서버에 연결하지 못했어요. 설정 및 DB를 확인하세요.'},503,origin)}}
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

