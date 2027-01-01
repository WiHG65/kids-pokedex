const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=125, 'data-layout-version must be >= 125');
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

function makeClient(fetcher){
  const bodyEl=new FakeEl('body');
  const store=new Map();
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
    crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortSignal,
    fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
    setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},setInterval:(fn,ms)=>{intervals.push({fn,ms});return intervals.length},clearInterval(){},alert(){},
    types:{fire:'불꽃',normal:'노말',grass:'풀'},attackChart:{fire:'grass:2',normal:'normal:1'},
    catchImage:id=>'https://example.invalid/'+id+'.png',
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={parentMode,raidRoles,activeRole,settingsButtonLabel,settings,saveSettings,roleDifficulty,roleTuning,setRoleConfig,configUpdates,counterScaleFor,addEvent,profile,sync,open,close,openSettings,renderSettings,renderStudyStats,freshQuestion,submit,skipRaidQuestion,flushStudy,readStudyLog,computeTuningRecommendation,studyExportData,studyCsv,raidAttackPower,STUDY_TYPES,validEvent,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers,intervals,listeners,docListeners};
}

(async()=>{
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
  const kv=new Map();
  const env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
  let offline=false;
  const fetcher=async(url,opts)=>{
    if(offline)throw Error('offline');
    return worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io'}}),env);
  };
  const roles=['dohu','minhu'],codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};
  const make=(active,shared=false)=>{
    const client=makeClient(fetcher),cfg=client.api.settings();
    cfg.active=active;cfg.deviceKind=shared?'large':'phone';cfg.deviceMode=shared?'shared':'personal';
    cfg.codes=Object.fromEntries(roles.filter(r=>shared||active==='parent'||r===active).map(r=>[r,codes[r]]));
    cfg.accounts=Object.fromEntries(Object.keys(cfg.codes).map(r=>[r,'test-'+r]));
    client.api.saveSettings(cfg);return client;
  };
  const P=make('parent'),D=make('dohu'),M=make('minhu'),T=make('',true);
  const plain=o=>JSON.parse(JSON.stringify(o));
  const openParent=c=>{
    c.api.openSettings();
    const [,a,b]=c.bodyEl.querySelector('.raidParentMath').textContent.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
    c.bodyEl.querySelector('input').value=String(+a*+b);
    c.bodyEl.querySelectorAll('button').find(x=>x.textContent==='설정 열기').onclick();
  };
  const change=(c,sel,value)=>{const el=c.bodyEl.querySelector(sel);assert(el,sel);el.value=String(value);el.onchange()};
  const difficulty=(c,r,subject,level)=>assert.deepEqual(plain(c.api.roleDifficulty(r)),{subject,level});
  const tuning=(c,r,counterScale,attackScale)=>assert.deepEqual(plain(c.api.roleTuning(r)),{counterScale,attackScale});
  const queued=async c=>{
    const ready=c.timers.filter(t=>[600,8000].includes(t.ms)&&!t.cancelled&&!t.fired);
    assert(ready.length,'config change schedules normal sync');
    for(const timer of ready){timer.fired=true;await timer.fn()}
  };

  // Existing local settings, including a different device's difficulty, aren't
  // silently uploaded by upgrade or the first automatic synchronization.
  const old=D.api.settings();old.difficulty.dohu={subject:'hangul',level:2};old.tuning.dohu={counterScale:0.9,attackScale:1.1};D.api.saveSettings(old);
  await D.api.sync('dohu');await P.api.sync('dohu');
  assert.equal(kv.size,0);difficulty(D,'dohu','hangul',2);tuning(D,'dohu',0.9,1.1);difficulty(P,'dohu','mixed',2);

  // Seed data before editing settings and keep both children separate.
  D.api.addEvent('dohu','caught',{mon:{id:1,name:'fixture'},route:'writing',xp:10},'fixture-dohu-caught');
  M.api.addEvent('minhu','study',{mode:'solo',stats:[{s:'math',k:'math:count',l:1,h:0,n:6,ok:2,sk:4,w:10,ms:120000,maxMs:30000}]},'fixture-minhu-study');
  await D.api.sync('dohu');await M.api.sync('minhu');
  await P.api.sync('dohu');await P.api.sync('minhu');
  openParent(P);
  assert(P.api.parentMode());
  change(P,'[data-config-subject="dohu"]','math');
  change(P,'[data-config-stage="dohu"]','3-1');
  change(P,'[data-config-subject="minhu"]','english');
  change(P,'[data-config-stage="minhu"]','5-1');
  assert(P.bodyEl.querySelector('[data-raid-sync="dohu"]').textContent.includes('동기화 대기'));
  await queued(P);
  // V126 throttles automatic scans after a recent pull. Focus/online still
  // schedule a quota-aware check; explicit sync requests apply remote settings immediately.
  D.listeners.focus();await queued(D);
  M.listeners.online();await queued(M);
  await D.api.sync('dohu');await M.api.sync('minhu');
  const poll=T.intervals.find(x=>x.ms===60000);assert(poll);poll.fn();
  // Wait for already-started async polling, without invoking a different code path.
  await Promise.all(roles.map(r=>T.api.sync(r)));
  difficulty(D,'dohu','math',1);difficulty(M,'minhu','english',2);
  difficulty(T,'dohu','math',1);difficulty(T,'minhu','english',2);
  assert.equal(D.api.configUpdates('minhu').length,0);
  assert.equal(M.api.configUpdates('dohu').length,0);
  assert.equal(D.api.freshQuestion('dohu',null,'solo').subject,'math');
  assert.equal(D.api.freshQuestion('dohu',null,'solo').level,1);
  assert.equal(T.api.freshQuestion('minhu',null,'cooperative').subject,'english');
  assert.equal(T.api.freshQuestion('minhu',null,'cooperative').level,2);
  assert.equal(D.api.profile('dohu').roster[0].count,1);
  assert.equal(T.api.profile('minhu').study.totals.n,6);
  tuning(D,'dohu',0.9,1.1); // unedited legacy balance stays local

  // Explicitly publish a currently displayed value, including unchanged defaults.
  P.bodyEl.querySelector('[data-share-difficulty="dohu"]').onclick();
  await queued(P);await D.api.sync('dohu');
  difficulty(D,'dohu','math',1);
  P.bodyEl.querySelectorAll('.raidStudyOpenBtn')[0].onclick();
  change(P,'[data-tuning-field="counterScale"]',1.4);
  change(P,'[data-tuning-field="attackScale"]',0.85);
  await queued(P);await D.api.sync('dohu');await T.api.sync('dohu');
  tuning(D,'dohu',1.4,0.85);tuning(T,'dohu',1.4,0.85);
  assert.equal(T.api.counterScaleFor(['dohu','minhu']),1.4);
  assert.deepEqual(plain(D.api.studyExportData('dohu').difficulty),{subject:'math',level:1});
  assert.deepEqual(plain(D.api.studyExportData('dohu').tuning),{counterScale:1.4,attackScale:0.85});
  // Both recommendation and reset buttons now send their values to the child.
  P.bodyEl.querySelector('[data-study-role-tab="minhu"]').onclick();
  const rec=P.bodyEl.querySelector('[data-apply-rec]');assert(!rec.disabled);rec.onclick();
  await queued(P);await M.api.sync('minhu');tuning(M,'minhu',1.4,1.2);
  P.bodyEl.querySelectorAll('button').find(b=>b.textContent==='↺ 기본값(140%·120%)').onclick();
  await queued(P);await M.api.sync('minhu');tuning(M,'minhu',1.4,1.2);
  tuning(D,'dohu',1.4,0.85);

  // Edits while offline survive, then merge per field without reverting unrelated
  // values. Remote updates also refresh currently open parent-setting controls.
  P.bodyEl.querySelectorAll('button').find(b=>b.textContent==='↩ 부모 설정으로').onclick();
  offline=true;
  change(P,'[data-config-stage="dohu"]','5-1');
  await queued(P);assert(P.bodyEl.querySelector('[data-raid-sync="dohu"]').textContent.includes('로컬 보존'));
  D.api.setRoleConfig('dohu',{subject:'hangul'});
  offline=false;
  await D.api.sync('dohu');
  P.listeners.online();await queued(P);await P.api.sync('dohu');
  await D.api.sync('dohu');await T.api.sync('dohu');
  difficulty(P,'dohu','hangul',2);difficulty(D,'dohu','hangul',2);difficulty(T,'dohu','hangul',2);
  assert.equal(P.bodyEl.querySelector('[data-config-subject="dohu"]').value,'hangul');
  assert.equal(P.bodyEl.querySelector('[data-config-stage="dohu"]').value,'5-1');

  // Same-field revisions converge using timestamp + ID, never duplicate a catch.
  P.api.setRoleConfig('dohu',{level:1});
  await P.api.sync('dohu');await D.api.sync('dohu');difficulty(D,'dohu','hangul',1);
  D.api.setRoleConfig('dohu',{level:2});
  await D.api.sync('dohu');await P.api.sync('dohu');difficulty(P,'dohu','hangul',2);
  const at=Date.now()+1000;
  P.api.addEvent('dohu','raidConfig',{at,config:{level:1}},'tie-a');
  D.api.addEvent('dohu','raidConfig',{at,config:{level:2}},'tie-z');
  await P.api.sync('dohu');await D.api.sync('dohu');await P.api.sync('dohu');difficulty(P,'dohu','hangul',2);difficulty(D,'dohu','hangul',2);
  // New explicit edit wins over a known clock-ahead revision.
  P.api.setRoleConfig('dohu',{level:1});await P.api.sync('dohu');await D.api.sync('dohu');difficulty(D,'dohu','hangul',1);
  assert.equal(D.api.profile('dohu').roster[0].count,1);
  assert.equal(M.api.profile('minhu').study.totals.n,6);

  // Reject invalid data; a newly connected device only pulls settings and
  // doesn't initialize an event or overwrite them with its own defaults.
  const valid=patch=>P.api.validEvent({id:'fake',at:1,kind:'raidConfig',config:patch});
  for(const patch of [{},{level:3},{subject:'bad'},{attackScale:9},{counterScale:'1'},{deviceMode:'shared'},null,[]])assert(!valid(patch));
  const N=make('dohu'),before=kv.size;await N.api.sync('dohu');assert.equal(kv.size,before);
  difficulty(N,'dohu','hangul',1);tuning(N,'dohu',1.4,0.85);
  assert.equal(N.api.profile('dohu').roster[0].count,1);
  console.log('PASS V125: remote per-child difficulty, balance and recommendation/reset, legacy fallback, focus/online/poll, offline recovery, field-level conflict resolution, idempotent encrypted sync, child isolation and data preservation');
})().catch(e=>{console.error(e);process.exit(1)});
