const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=126, 'data-layout-version must be >= 126');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart, html.indexOf('</script>', scriptStart)));
assert(css.includes('.raidStudyTable'), 'raid.css must style study stats table');
assert(css.includes('.raidTuningCard'), 'raid.css must style tuning card');

class FakeClassList{
  constructor(el){this.el=el;this.set=new Set()}
  add(...xs){for(const x of xs)if(x)this.set.add(x);this._sync()}
  remove(...xs){for(const x of xs)this.set.delete(x);this._sync()}
  toggle(x,force){if(force===undefined)this.set.has(x)?this.set.delete(x):this.set.add(x);else if(force)this.set.add(x);else this.set.delete(x);this._sync();return this.set.has(x)}
  contains(x){return this.set.has(x)}
  _sync(){this.el._className=[...this.set].join(' ')}
}
class FakeEl{
  constructor(tag){
    this.tagName=tag.toUpperCase();
    this.children=[];
    this.attrs={};
    this.dataset={};
    this.style={setProperty(){}};
    this.parentNode=null;
    this._text='';
    this._className='';
    this.innerHTML='';
    this.value='';
    this.checked=false;
    this.disabled=false;
    this.hidden=false;
    this.classList=new FakeClassList(this);
  }
  get firstChild(){return this.children[0]||null}
  get id(){return this.attrs.id||''}
  set id(v){this.attrs.id=String(v)}
  get className(){return this._className}
  set className(v){
    this._className=String(v||'');
    this.classList.set=new Set(this._className.split(/\s+/).filter(Boolean));
  }
  get textContent(){return this._text || this.children.map(c=>c.textContent).join('')}
  set textContent(v){this._text=String(v);this.children=[]}
  get isConnected(){return true}
  append(...nodes){
    for(const n of nodes){
      if(typeof n==='string'){const t=new FakeEl('#text');t._text=n;t.parentNode=this;this.children.push(t)}
      else if(n){n.parentNode=this;this.children.push(n)}
    }
  }
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes)}
  replaceWith(node){
    if(!this.parentNode)return;
    const i=this.parentNode.children.indexOf(this);
    if(i>=0){node.parentNode=this.parentNode;this.parentNode.children[i]=node;this.parentNode=null}
  }
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]??null}
  addEventListener(){}
  querySelectorAll(sel){
    const out=[];
    const match=el=>{
      if(sel.startsWith('#'))return el.id===sel.slice(1);
      if(sel.startsWith('.'))return el.classList.contains(sel.slice(1));
      const m=sel.match(/^\[data-([a-z-]+)="([^"]+)"\]$/);
      if(m){const k=m[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return el.dataset[k]===m[2]}
      const m2=sel.match(/^\[data-([a-z-]+)\]$/);
      if(m2){const k=m2[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return k in el.dataset}
      return el.tagName.toLowerCase()===sel.toLowerCase();
    };
    const walk=node=>{
      for(const c of node.children){
        if(match(c))out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel){return this.querySelectorAll(sel)[0]||null}
}

let clock=Date.now();
class TestDate extends Date{
  constructor(...args){super(...(args.length?args:[clock]))}
  static now(){return clock}
}
function makeClient(fetcher,store=new Map()){
  const bodyEl=new FakeEl('body');
  const timers=[],intervals=[],listeners={},docListeners={};
  const doc={
    body:bodyEl,
    documentElement:{dataset:{}},
    createElement:tag=>new FakeEl(tag),
    createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},
    hidden:false,addEventListener:(event,fn)=>{docListeners[event]=fn},
    querySelector:sel=>bodyEl.querySelector(sel),
    querySelectorAll:sel=>bodyEl.querySelectorAll(sel)
  };
  const ctx=vm.createContext({
    window:{addEventListener:(event,fn)=>{listeners[event]=fn},screen:{width:1280,height:800}},
    document:doc,
    localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortSignal,Date:TestDate,
    fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
    setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},setInterval:(fn,ms)=>{intervals.push({fn,ms});return intervals.length},clearInterval(){},alert(){},
    types:{fire:'불꽃',normal:'노말',grass:'풀'},attackChart:{fire:'grass:2',normal:'normal:1'},
    catchImage:id=>'https://example.invalid/'+id+'.png',
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={parentMode,raidRoles,activeRole,settingsButtonLabel,settings,saveSettings,roleDifficulty,roleTuning,setRoleConfig,configUpdates,counterScaleFor,addEvent,profile,sync,autoSyncRoles,readSyncMeta,credentials,nextPullDelay,open,close,openSettings,renderSettings,renderStudyStats,freshQuestion,submit,skipRaidQuestion,flushStudy,readStudyLog,computeTuningRecommendation,studyExportData,studyCsv,raidAttackPower,STUDY_TYPES,validEvent,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers,intervals,listeners,docListeners};
}

(async()=>{
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
  const kv=new Map(),counts={list:0,read:0,write:0,pull:0,push:0},requests=[];
  let failure=null;
  const env={BACKUPS:{
    get:async k=>{counts.read++;return kv.has(k)?JSON.parse(kv.get(k)):null},
    put:async(k,v)=>{counts.write++;kv.set(k,v)},
    list:async({prefix,limit,cursor})=>{
      counts.list++;const keys=[...kv.keys()].filter(k=>k.startsWith(prefix)).sort(),off=Number(cursor)||0;
      return {keys:keys.slice(off,off+limit).map(name=>({name})),list_complete:off+limit>=keys.length,cursor:String(off+limit)};
    }
  }};
  const fetcher=async(url,opts)=>{
    const path=new URL(url).pathname.split('/').at(-1);
    if(path==='pull'||path==='push'){counts[path]++;requests.push({path,body:JSON.parse(opts.body)})}
    if(failure&&failure.path===path)return new Response('{}',{status:failure.status});
    return worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io'}}),env);
  };
  const codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};
  const make=(active='dohu',store)=>{
    const c=makeClient(fetcher,store);
    if(!c.store.has('familyRaidSettingsV1')){
      const cfg=c.api.settings();cfg.active=active;cfg.deviceKind=active==='shared'?'large':'phone';cfg.deviceMode=active==='shared'?'shared':'personal';cfg.codes={...codes};cfg.accounts={dohu:'test-dohu',minhu:'test-minhu'};c.api.saveSettings(cfg);
    }
    return c;
  };
  const meta=async(c,r='dohu')=>c.api.readSyncMeta(r,(await c.api.credentials(codes[r])).lookup);
  const snap=()=>({...counts});
  const same=(old,keys)=>keys.forEach(k=>assert.equal(counts[k],old[k],k+' should not consume quota'));
  const queued=async c=>{
    const ready=c.timers.filter(t=>[600,8000].includes(t.ms)&&!t.cancelled&&!t.fired);
    for(const timer of ready){timer.fired=true;await timer.fn()}
  };
  const catchEvent=(c,id)=>c.api.addEvent('dohu','caught',{mon:{id:1,name:'fixture'},route:'writing',xp:0},id);
  const plain=o=>JSON.parse(JSON.stringify(o));
  const A=make('dohu'),B=make('dohu');
  // First migration/full sync must save all pre-existing events and preserve
  // old IDs, then a second device must retrieve all paginated history.
  for(let i=0;i<45;i++)catchEvent(A,'old-'+i);
  assert(await A.api.sync('dohu'));
  assert.equal(counts.write,45,'45 individual KV writes');
  assert.equal(counts.list,1);
  assert(await B.api.sync('dohu'));
  assert.equal(counts.list,4,'45 envelopes require three pages of 20');
  assert.equal(B.api.profile('dohu').roster[0].count,45);
  assert.equal((await meta(B)).lastPages,3);
  assert.equal((await meta(B)).nextPull-(await meta(B)).lastPull,45*60000);
  assert.deepEqual(plain(B.api.autoSyncRoles()),['dohu'],'personal phone must not poll the other linked profile');
  assert.deepEqual(plain(make('parent').api.autoSyncRoles()),['dohu','minhu']);

  // Repeated app reactivation, idle minute ticks, and reloads have no KV traffic
  // at all before the persisted cooldown. This also protects mobile focus loops.
  const initial=snap();
  for(let i=0;i<30;i++){
    clock+=60000;
    B.listeners.focus();B.docListeners.visibilitychange();await queued(B);
    assert(await B.api.sync('dohu','auto'));
  }
  same(initial,['list','read','write','pull','push']);
  const restarted=make('dohu',B.store);
  restarted.listeners.online();await queued(restarted);
  same(initial,['list','read','write','pull','push']);
  assert.equal(restarted.api.profile('dohu').roster[0].count,45);

  // A few local captures and remote configuration changes are batched into
  // direct pushes: no repeated list scan and no reupload of acknowledged IDs.
  const old=snap();
  for(let i=0;i<4;i++)catchEvent(restarted,'new-'+i);
  assert(restarted.timers.some(t=>t.ms===8000&&!t.cancelled));
  await queued(restarted);
  same(old,['list','read','pull']);
  assert.equal(counts.write-old.write,4);assert.equal(counts.push-old.push,1);
  assert.equal(requests.at(-1).body.events.length,4);
  const C=make('dohu',restarted.store),afterPush=snap();
  C.listeners.focus();await queued(C);same(afterPush,['list','read','write','pull','push']);
  C.api.setRoleConfig('dohu',{subject:'math',level:1});
  await queued(C);same(afterPush,['list','read','pull']);
  assert.equal(counts.write-afterPush.write,1);
  // Manual sync always reconciles new data; existing captures never duplicate.
  await A.api.sync('dohu');
  assert.deepEqual(plain(A.api.roleDifficulty('dohu')),{subject:'math',level:1});
  assert.equal(A.api.profile('dohu').roster[0].count,49);
  const D=make('dohu');await D.api.sync('dohu');
  assert.deepEqual(plain(D.api.roleDifficulty('dohu')),{subject:'math',level:1});

  // Automatic scan on the next adaptive deadline picks up remote settings.
  const due=(await meta(D)).nextPull;
  A.api.setRoleConfig('dohu',{subject:'english',level:2});
  await queued(A);
  clock=due-1;
  const preDue=snap();assert(await D.api.sync('dohu','auto'));same(preDue,['list','read','write','pull','push']);
  clock=due;
  const poll=D.intervals.find(x=>x.ms===60000);assert(poll);poll.fn();
  // Wait for the in-flight auto poll. Same call must coalesce rather than scan again.
  await D.api.sync('dohu','auto');
  assert.deepEqual(plain(D.api.roleDifficulty('dohu')),{subject:'english',level:2});
  assert.equal(counts.list-preDue.list,3);

  // Failures preserve local changes and back off even after reload or repeated
  // focus callbacks. Retry after 15 minutes without a full scan if still fresh.
  const F=make('dohu',D.store);
  failure={path:'push',status:503};
  catchEvent(F,'offline-event');await queued(F);
  assert.equal(F.api.profile('dohu').roster[0].count,50);
  const failed=await meta(F);
  assert.equal(failed.retryUntil-clock,15*60000);
  const failCounts=snap();
  const again=make('dohu',F.store);
  for(let i=0;i<10;i++){clock+=60000;again.listeners.focus();await queued(again);await again.api.sync('dohu','auto')}
  same(failCounts,['list','read','write','pull','push']);
  failure=null;clock=failed.retryUntil;
  await again.api.sync('dohu','auto');
  same(failCounts,['list','read','pull']);
  assert.equal(counts.write-failCounts.write,1);
  await A.api.sync('dohu');assert.equal(A.api.profile('dohu').roster[0].count,50);

  // Fresh device must not upload old V125 local events before reconciliation.
  const G=make('dohu');catchEvent(G,'old-0');
  failure={path:'pull',status:429};const blocked=snap();
  assert.equal(await G.api.sync('dohu','auto'),false);
  assert.equal(counts.write,blocked.write);assert.equal(counts.pull,blocked.pull+1);
  G.listeners.focus();await queued(G);
  assert.equal(counts.pull,blocked.pull+1);
  failure=null;await G.api.sync('dohu');
  assert.equal(G.api.profile('dohu').roster[0].count,50);
  assert.equal(counts.write,blocked.write,'server-acknowledged historical event never rewritten');

  // Concurrent explicit refresh during a due automatic full sync must coalesce.
  clock=(await meta(G)).nextPull;
  const race=snap();await Promise.all([G.api.sync('dohu','auto'),G.api.sync('dohu'),G.api.sync('dohu')]);
  assert.equal(counts.list-race.list,3,'one full scan, no duplicate concurrent scan');
  console.log('PASS V126: paginated cooldown, 30 idle minute ticks and restart zero KV operations, batched push-only, persisted acknowledgements, remote config, 429/503 backoff, safe legacy reconciliation, account separation, and concurrent scan coalescing');
})().catch(e=>{console.error(e);process.exit(1)});
