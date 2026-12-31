const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=123, 'data-layout-version must be >= 123');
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
  const timers=[];
  const doc={
    body:bodyEl,
    documentElement:{dataset:{}},
    createElement:tag=>new FakeEl(tag),
    createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},
    addEventListener(){},
    querySelector:sel=>bodyEl.querySelector(sel),
    querySelectorAll:sel=>bodyEl.querySelectorAll(sel)
  };
  const ctx=vm.createContext({
    window:{addEventListener(){},screen:{width:1280,height:800}},
    document:doc,
    localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortSignal,
    fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length},clearTimeout(){},setInterval:()=>1,clearInterval(){},alert(){},
    types:{fire:'불꽃',normal:'노말',grass:'풀'},attackChart:{fire:'grass:2',normal:'normal:1'},
    catchImage:id=>'https://example.invalid/'+id+'.png',
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={parentMode,raidRoles,activeRole,settingsButtonLabel,settings,saveSettings,roleTuning,counterScaleFor,addEvent,profile,sync,open,close,openSettings,renderSettings,renderStudyStats,freshQuestion,submit,skipRaidQuestion,flushStudy,readStudyLog,computeTuningRecommendation,studyExportData,studyCsv,raidAttackPower,STUDY_TYPES,validEvent,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers};
}

(async()=>{
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
  const kv=new Map();
  const env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
  const fetcher=async(url,opts)=>worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env);

  const A=makeClient(fetcher), B=makeClient(fetcher);
  const setup=cl=>{const cfg=cl.api.settings();cfg.deviceKind='large';cfg.deviceMode='shared';cfg.codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};cl.api.saveSettings(cfg)};
  setup(A);setup(B);

  // 2. Verify question typeKey & level tagging
  const seenKeys=new Set();
  for(const [role,subj,lvl] of [['minhu','math',1],['dohu','math',2],['minhu','hangul',1],['dohu','hangul',2],['minhu','english',1],['dohu','english',2]]){
    const cfg=A.api.settings();cfg.difficulty[role]={subject:subj,level:lvl};A.api.saveSettings(cfg);
    for(let i=0;i<40;i++){
      const q=A.api.freshQuestion(role,null,'solo');
      assert(q.typeKey && A.api.STUDY_TYPES[q.typeKey], `missing valid typeKey for ${role}/${subj}/L${lvl}`);
      assert.equal(q.level,lvl);
      seenKeys.add(q.typeKey);
    }
  }
  for(const k of ['math:count','math:calc','math:blank','hangul:jamo','hangul:emoji','english:case','english:recognize','english:link'])assert(seenKeys.has(k),`missing ${k}`);
  assert(seenKeys.size>=8,'at least 8 question types must be tagged');

  // 3. Battle telemetry: wrongs, solve time, manual skip, auto-skip, and win flush
  const mon={practice:true,types:['normal'],moves:[{name:'공격',type:'normal',power:60}],monLevel:1,power:0,strength:1};
  const now=Date.now();
  const q1={typeKey:'math:count',subject:'math',level:1,hand:false,title:'개수 세기',answer:'5',keys:['1','2','3','4','5']};
  const q2={typeKey:'hangul:jamo',subject:'hangul',level:1,hand:false,title:'빈칸 채우기',answer:'ㄱ',keys:['ㄱ','ㄴ']};
  const soloBattle={
    id:'study-battle-1',roles:['minhu'],mode:'solo',hp:100,phase:'battle',
    boss:{id:1,name:'이상해씨',hp:100,types:['normal'],attack:5,tries:2,catchBase:0.5,catchAim:0.5},
    team:{minhu:mon},study:{},
    players:{minhu:{correct:0,energy:0,hp:100,maxHp:100,streak:0,input:'',q:q1,qAt:now-4200,locked:false,feedback:'',capture:0,wrong:0,keyGroup:0}},
    attackCount:0
  };
  A.api.setBattle(soloBattle);
  A.api.mockCapture();
  // Wrong once, then solve q1
  soloBattle.players.minhu.input='3';
  A.api.submit('minhu');
  assert.equal(soloBattle.players.minhu.wrong,1);
  soloBattle.players.minhu.input='5';
  A.api.submit('minhu');
  A.timers.findLast(t=>t.ms===620).fn();
  // Replace next question with q2, then fail 3 times to trigger auto-skip
  soloBattle.players.minhu.q=q2;
  soloBattle.players.minhu.qAt=Date.now()-9500;
  for(let i=0;i<3;i++){soloBattle.players.minhu.input='ㄴ';A.api.submit('minhu')}
  // Manual skip on q3
  soloBattle.players.minhu.q={...q1};
  soloBattle.players.minhu.qAt=Date.now()-3000;
  A.api.skipRaidQuestion('minhu',false);
  // Finish battle by dropping boss HP to 1 and solving
  soloBattle.hp=1;
  soloBattle.players.minhu.q={...q1};
  soloBattle.players.minhu.qAt=Date.now()-5000;
  soloBattle.players.minhu.input='5';
  A.api.submit('minhu');
  A.timers.findLast(t=>t.ms===620).fn();
  assert.equal(soloBattle.phase,'capture');

  const minhuStudy=A.api.profile('minhu').study;
  assert.equal(minhuStudy.sessions,1,'1 study session flushed on battle win');
  assert.equal(minhuStudy.soloSessions,1);
  assert.equal(minhuStudy.totals.n,4,'4 total questions attempted (2 solved + 1 auto-skip + 1 manual skip)');
  assert.equal(minhuStudy.totals.ok,2,'2 solved');
  assert.equal(minhuStudy.totals.sk,2,'2 skipped');
  assert.equal(minhuStudy.totals.w,4,'4 total wrongs (1 on q1 + 3 on auto-skipped q2)');
  assert(minhuStudy.totals.ms>=15000,'solve time recorded accurately');
  assert.equal(A.api.profile('dohu').study.totals.n,0,'dohu study stays isolated from minhu');
  assert.equal(A.api.readStudyLog('minhu').length,4,'local detailed log recorded 4 individual attempts');

  // 4. Encrypted cloud sync of study events across devices
  assert.equal(await A.api.sync('minhu'),true);
  assert.equal(await B.api.sync('minhu'),true);
  assert.equal(B.api.profile('minhu').study.totals.n,4,'study summary must sync encrypted across devices');
  assert.equal(B.api.profile('minhu').study.totals.w,4);
  assert.equal(B.api.profile('dohu').study.totals.n,0);

  // 5. Recommendation engine & tuning scale mechanics
  const slowRec=A.api.computeTuningRecommendation({
    totals:{n:10,ok:5,sk:5,w:14,ms:190000,maxMs:32000},
    buckets:[{s:'hangul',k:'hangul:word',label:'한글 듣고 쓰기',l:2,h:0,n:6,ok:2,sk:4,w:12,ms:120000,maxMs:32000}]
  });
  assert.equal(slowRec.ready,true);
  assert(slowRec.counterScale>=1.2,'slow/high-wrong child should be recommended longer counter interval');
  assert(slowRec.attackScale>=1.1,'struggling child should be recommended higher attack scale');
  assert.equal(slowRec.weak[0].k,'hangul:word');

  const fastRec=A.api.computeTuningRecommendation({
    totals:{n:12,ok:12,sk:0,w:0,ms:54000,maxMs:7000},
    buckets:[{s:'math',k:'math:calc',label:'계산하기',l:2,h:0,n:12,ok:12,sk:0,w:0,ms:54000,maxMs:7000}]
  });
  assert.equal(fastRec.ready,true);
  assert(fastRec.counterScale<=0.85,'very fast/accurate child should be recommended shorter counter interval');
  assert(fastRec.attackScale<=0.9,'very fast/accurate child should be recommended lower attack scale');

  // Verify attack power & counter scale math
  const baseAtk=A.api.raidAttackPower(8,2,1.4,4,1);
  const tunedUp=A.api.raidAttackPower(8,2,1.4,4,1.2);
  const tunedDown=A.api.raidAttackPower(8,2,1.4,4,0.8);
  assert(tunedUp>baseAtk && tunedDown<baseAtk,'attackScale must scale raidAttackPower cleanly');
  const cfgT=A.api.settings();cfgT.tuning={dohu:{counterScale:0.8,attackScale:0.9},minhu:{counterScale:1.2,attackScale:1.1}};A.api.saveSettings(cfgT);
  assert.equal(A.api.counterScaleFor(['dohu']),0.8);
  assert.equal(A.api.counterScaleFor(['minhu']),1.2);
  assert.equal(A.api.counterScaleFor(['dohu','minhu']),1.0);

  // 6. Parent settings -> multiplication gate -> study stats dashboard -> apply rec -> back to settings
  A.api.openSettings();
  const gm=A.bodyEl.querySelector('.raidParentMath').textContent.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
  A.bodyEl.querySelector('input').value=String(Number(gm[1])*Number(gm[2]));
  A.bodyEl.querySelectorAll('button').find(b=>b.textContent==='설정 열기').onclick();
  const openStudyBtns=A.bodyEl.querySelectorAll('.raidStudyOpenBtn');
  assert.equal(openStudyBtns.length,2,'shared settings must show study stats button for both children');
  // Seed enough data on minhu for recommendation button to be enabled
  A.api.addEvent('minhu','study',{mode:'solo',stats:[{s:'math',k:'math:count',l:1,h:0,n:6,ok:3,sk:3,w:9,ms:110000,maxMs:25000}]},'extra-study');
  openStudyBtns[1].onclick();
  assert(A.bodyEl.querySelector('.raidStudyScreen'),'clicking stats button must open study stats dashboard');
  assert(A.bodyEl.querySelector('.raidStudyTable'),'stats table must render when study data exists');
  const applyBtn=A.bodyEl.querySelector('[data-apply-rec]');
  assert(applyBtn && !applyBtn.disabled,'apply recommendation button must be enabled with >= 5 questions');
  applyBtn.onclick();
  assert(A.api.roleTuning('minhu').counterScale>1,'applying recommendation must update tuning settings');
  // Return to parent settings without re-locking parentUnlocked
  A.bodyEl.querySelectorAll('button').find(b=>b.textContent==='↩ 부모 설정으로').onclick();
  assert(A.bodyEl.querySelector('.raidSettingsGrid'),'returning from study stats must return directly to parent settings');

  // 7. JSON & CSV export integrity
  const exported=A.api.studyExportData('minhu');
  assert.equal(exported.role,'minhu');
  assert(exported.syncedSummary.totals.n>=10);
  assert.equal(exported.localRecentLog.length,4);
  const csv=A.api.studyCsv('minhu');
  assert(csv.startsWith('\uFEFF') && csv.includes('개수 세기') && csv.includes('한글 빈칸') && csv.includes('3회오답스킵'));

  // Parent personal device can manage both without changing the active child.
  const P=makeClient(fetcher);
  const cfgP=P.api.settings();cfgP.deviceKind='phone';cfgP.deviceMode='personal';cfgP.active='parent';cfgP.codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};cfgP.accounts={dohu:'parent-test-dohu',minhu:'parent-test-minhu'};P.api.saveSettings(cfgP);
  assert(P.api.parentMode());assert.equal(P.api.activeRole(),null);assert.equal(P.api.raidRoles().length,0);
  assert(P.api.settingsButtonLabel().includes('엄빠'));
  P.api.openSettings();
  const gate=P.bodyEl.querySelector('.raidParentMath').textContent.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
  P.bodyEl.querySelector('input').value=String(Number(gate[1])*Number(gate[2]));
  P.bodyEl.querySelectorAll('button').find(b=>b.textContent==='설정 열기').onclick();
  assert(P.bodyEl.querySelector('[data-parent-user="parent"]'));
  assert.equal(P.bodyEl.querySelectorAll('.raidStudyOpenBtn').length,2);
  await A.api.sync('minhu');
  A.api.addEvent('dohu','study',{mode:'solo',stats:[{s:'math',k:'math:count',l:1,h:0,n:2,ok:2,sk:0,w:0,ms:5000,maxMs:3000}]},'dohu-test-study');
  await A.api.sync('dohu');
  await P.bodyEl.querySelector('[data-parent-sync]').onclick();
  assert.equal(P.api.profile('dohu').study.totals.n,2);
  assert.equal(P.api.profile('minhu').study.totals.n,10);
  assert(P.bodyEl.querySelector('[data-parent-study="dohu"]').textContent.includes('2문제'));
  P.bodyEl.querySelectorAll('.raidStudyOpenBtn')[0].onclick();
  assert(P.bodyEl.querySelector('[data-study-current="dohu"]'));
  A.api.addEvent('dohu','study',{mode:'solo',stats:[{s:'math',k:'math:count',l:1,h:0,n:1,ok:1,sk:0,w:0,ms:2000,maxMs:2000}]},'dohu-new-study');
  await A.api.sync('dohu');await P.api.sync('dohu');
  assert(P.bodyEl.querySelector('.raidStudyKpis').textContent.includes('3문제'));
  assert(P.api.parentMode());
  P.bodyEl.querySelectorAll('button').find(b=>b.textContent==='↩ 부모 설정으로').onclick();
  P.bodyEl.querySelector('[data-parent-user="minhu"]').onclick();
  assert.equal(P.api.activeRole(),'minhu');assert.equal(P.bodyEl.querySelectorAll('.raidStudyOpenBtn').length,1);
  console.log('PASS V124 parent phone, both accounts, sync summary and live study refresh, child mode isolation');

  console.log('PASS V123 study telemetry, per-type stats, encrypted sync, tuning recommendations/scales, parent dashboard, and JSON/CSV export');
})().catch(e=>{console.error(e);process.exit(1)});
