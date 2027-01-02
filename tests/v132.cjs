const assert=require('node:assert/strict');
const {makeClient,FakeEl,plain}=require('./v131.cjs');
const G1=12001,G2=12002,base=25,base2=6;
const p=(id,name,baseId=id)=>({id,name,types:[{type:{name:'electric'}}],species:{url:'pokemon-species/'+baseId},moves:id>1025?[]:[{move:{url:'move/el'}}],stats:id>1025?[]:[{stat:{name:'hp'},base_stat:80}]});
const sp=(id,name,form,formId)=>({id,name,names:[{language:{name:'ko'},name:'기본'+id}],varieties:[{is_default:true,pokemon:{name,url:'pokemon/'+id}},...(form?[{is_default:false,pokemon:{name:form,url:'pokemon/'+formId}}]:[])],is_legendary:[150,249,250,384,483,484,487,643,644,716,717,791,792,800,888,889,890,1007,1008,1024].includes(id),is_mythical:[151,493].includes(id)});
function createGet({failCatalog=false,failAll=false}={}){
 let catalogs=0;
 const get=async u=>{
  if(u==='pokemon?limit=2000'){catalogs++;if(failCatalog||failAll)throw Error('catalog failed');return {results:[{name:'example-gmax',url:'pokemon/'+G1},{name:'example-other-gmax',url:'pokemon/'+G2},{name:'example-mega',url:'pokemon/12003'},{name:'bad-gmax',url:'pokemon/1'},{name:'example-gmax',url:'pokemon/'+G1}]}};
  if(failAll)throw Error('network down');
  if(u==='move/el')return {name:'전기 공격',type:{name:'electric'},power:80};
  const id=Number(String(u).split('/').filter(Boolean).at(-1));
  if(String(u).includes('pokemon-species/'))return id===base?sp(base,'example','example-gmax',G1):id===base2?sp(base2,'example-other','example-other-gmax',G2):sp(id,'legend-'+id);
  if(id===G1)return p(G1,'example-gmax',base);
  if(id===G2)return p(G2,'example-other-gmax',base2);
  return p(id,id===base?'example':id===base2?'example-other':'legend-'+id);
 };
 return {get,count:()=>catalogs};
}
(async()=>{
 const fixture=createGet(),C=makeClient(null,new Map(),{get:fixture.get}),a=C.api;
 assert.equal(a.APP_VERSION,132);
 assert.equal(a.SECRET_ROOM_GMAX_CHANCE,0.30);
 const catalog=await a.secretRoomGmaxCatalog();assert.equal(catalog.length,2);await a.secretRoomGmaxCatalog();assert.equal(fixture.count(),1);
 const boss=await a.loadSecretRoomGmaxBoss(new Set([G2]),true);assert.equal(boss.id,G1);
 assert.equal(boss.baseId,base);assert.equal(boss.gmax,true);assert.equal(boss.tries,6);assert.equal(boss.stars,3);assert.equal(boss.secretRoom,true);
 assert(a.canChallenge(boss,1,'cooperative'));assert(!a.canChallenge(boss,99,'solo'));assert(!a.canChallenge({...boss,secretRoom:false},99,'cooperative'));
 const mon=a.cleanMon(boss);assert.deepEqual(plain(mon),{id:G1,name:'거다이맥스 기본25',baseId:base,mega:true,gmax:true});assert(a.validMon(mon));assert(!a.validMon({...mon,baseId:0}));
 a.addEvent('dohu','caught',{mon:{id:base,name:'기본'},route:'writing',xp:0},'base-catch');
 a.addEvent('dohu','caught',{mon,route:'raid',xp:50},'gmax-catch');
 assert.equal(a.profile('dohu').roster.length,2);assert(a.profile('dohu').roster.find(m=>m.id===G1).gmax);assert(!a.profile('minhu').roster.length);
 assert.equal((await a.loadSecretRoomGmaxBoss(new Set([G1]),true)).id,G2);
 assert.equal(await a.loadSecretRoomGmaxBoss(new Set([G1,G2]),true),null);
 const detail=await a.details(a.profile('dohu').roster.find(m=>m.id===G1),boss);assert.equal(detail.tier,'elite');assert.equal(detail.moves[0].power,80);assert.equal(detail.baseHP,80);
 // Fallback to ordinary secret boss if metadata endpoint is unavailable.
 const F=makeClient(null,new Map(),{get:createGet({failCatalog:true}).get});
 const oldRandom=Math.random;Math.random=()=>0.01;
 try{
  assert(F.api.SECRET_ROOM_BOSS_IDS.includes((await F.api.loadSecretRoomBoss()).id));
  const newBoss=await a.loadSecretRoomBoss();assert.equal(newBoss.id,G2,'unowned form favored when 30% branch selected');
  // Capture persists the exact form identity; a solo or non-secret battle cannot capture it.
  C.api.mockCapture();const battle={id:'gmax-capture-battle',roles:['dohu','minhu'],mode:'cooperative',secretRoom:true,boss:newBoss,phase:'capture',players:{dohu:{capture:0,ball:{key:'ultra',name:'하이퍼볼',chance:.8}},minhu:{capture:0,ball:{key:'ultra',name:'하이퍼볼',chance:.8}}}};
  a.setBattle(battle);a.capture('dohu',1);C.timers.findLast(t=>t.ms===1250).fn();
  assert(battle.players.dohu.caught);assert(a.profile('dohu').roster.find(m=>m.id===G2)?.gmax);
  const forged={...battle,id:'forged',roles:['dohu'],mode:'solo',secretRoom:false,players:{dohu:{capture:0,ball:{key:'ultra',name:'하이퍼볼',chance:.8}}}};a.setBattle(forged);a.capture('dohu',1);assert.equal(forged.players.dohu.capture,0);
 }finally{Math.random=oldRandom}
 // Real application envelope encryption/merge against a mock KV Worker.
 const fs=require('fs');
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
 const kv=new Map(),env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
 const fetcher=(url,opts)=>worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env);
 const A=makeClient(fetcher),B=makeClient(fetcher);
 for(const c of [A,B]){const st=c.api.settings();st.codes={dohu:'SECRETKEY333',minhu:'SECRETKEY222'};c.api.saveSettings(st)}
 A.api.addEvent('dohu','caught',{mon,route:'raid',xp:50,special:true},'gmax-sync');
 assert(await A.api.sync('dohu'));assert(await B.api.sync('dohu'));assert(await B.api.sync('dohu'));
 const synced=B.api.profile('dohu').roster[0];assert.equal(synced.id,G1);assert.equal(synced.baseId,base);assert.equal(synced.gmax,true);assert.equal(synced.count,1);assert.equal(synced.specialCount,1);
 assert.equal(B.api.profile('minhu').roster.length,0);
 console.log('PASS V132: secret-only form catalog and fallback, exact form storage, unowned priority, capture restriction, moves fallback and version compatibility');
})().catch(e=>{console.error(e);process.exit(1)});
