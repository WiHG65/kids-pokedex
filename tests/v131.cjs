const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache consistency + inline script parse + V131/Secret Room CSS
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=131,'data-layout-version must be 131 or newer');
assert(html.includes('href="raid.css?v='+versionMatch[1]+'"'),'raid.css and layout versions match');
assert(html.includes('src="raid.js?v='+versionMatch[1]+'"'),'raid.js and layout versions match');
assert(html.includes('🗝️ 비밀 열쇠 +1!'),'index.html general catch surfaces key drops');
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart,html.indexOf('</script>',scriptStart)));
for(const sel of [
 '.raidSvgCue','.raidCueSvg','.raidSubjectAccordion','.raidTypeDetailCard','.raidPreviewBox',
 '.raidTypeRecBar','.raidBalanceSection','.raidSecretVaultCard','.raidSecretPortal',
 '.raidFlyingKey','.raidVaultDoor','.raidVaultNebula','.raidSecretBattle',
 '.raidSecretBoostBadge','.raidLootKey'
]){
 assert(css.includes(sel),`raid.css must include ${sel}`);
}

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
  this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.dataset={};
  this.style={setProperty(k,v){this[k]=v}};this.parentNode=null;this._text='';this._className='';
  this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.open=false;this.scrollTop=0;
  this.classList=new FakeClassList(this);this.events={};this.width=0;this.height=0;this.innerHTML='';
 }
 get firstChild(){return this.children[0]||null}
 get lastChild(){return this.children.at(-1)||null}
 get id(){return this.attrs.id||''}
 set id(v){this.attrs.id=String(v)}
 get className(){return this._className}
 set className(v){this._className=String(v||'');this.classList.set=new Set(this._className.split(/\s+/).filter(Boolean))}
 get textContent(){return this._text||this.children.map(c=>c.textContent).join('')}
 set textContent(v){this._text=String(v);this.children=[]}
 get isConnected(){return true}
 append(...nodes){for(const n of nodes){if(typeof n==='string'){const t=new FakeEl('#text');t._text=n;t.parentNode=this;this.children.push(t)}else if(n){if(n.parentNode)n.remove();n.parentNode=this;this.children.push(n)}}}
 replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes)}
 replaceWith(node){if(!this.parentNode)return;const i=this.parentNode.children.indexOf(this);if(i>=0){node.parentNode=this.parentNode;this.parentNode.children[i]=node;this.parentNode=null}}
 remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}
 setAttribute(k,v){this.attrs[k]=String(v)}
 getAttribute(k){return this.attrs[k]??null}
 addEventListener(name,fn){this.events[name]=fn}
 closest(sel){let cur=this;while(cur){if(cur.classList?.contains?.(sel.replace(/^\./,'')))return cur;cur=cur.parentNode}return null}
 getBoundingClientRect(){return {left:0,top:0,width:160,height:160}}
 cloneNode(){return new FakeEl(this.tagName)}
 toDataURL(){return 'data:image/png;base64,iVBORw0KGgo='}
 getContext(){return {clearRect(){},fillRect(){},strokeRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){},drawImage(){},fillText(){},save(){},restore(){},getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})}}
 querySelectorAll(sel){
  const out=[];
  const matchOne=(el,s)=>{
   if(!el||el.tagName==='#TEXT')return false;
   const mAttr=s.match(/^([.#]?[\w-]*)?\[data-([a-z-]+)(?:="([^"]+)")?\]$/);
   if(mAttr){const [,head,attr,val]=mAttr;if(head&&!matchOne(el,head))return false;const k=attr.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());return val===undefined?(k in el.dataset):el.dataset[k]===val}
   if(s.startsWith('#'))return el.id===s.slice(1);
   if(s.startsWith('.'))return el.classList.contains(s.slice(1));
   return el.tagName.toLowerCase()===s.toLowerCase();
  };
  const matchSel=(el,raw)=>{
   if(raw.includes('>')){const [a,b]=raw.split('>').map(x=>x.trim());return matchOne(el,b)&&matchOne(el.parentNode,a)}
   const parts=raw.split(/\s+/).filter(Boolean);
   if(parts.length===1)return matchOne(el,parts[0]);
   if(!matchOne(el,parts.at(-1)))return false;
   let p=el.parentNode;while(p){if(matchOne(p,parts[0]))return true;p=p.parentNode}return false;
  };
  const walk=node=>{for(const c of node.children){if(matchSel(c,sel))out.push(c);walk(c)}};
  walk(this);return out;
 }
 querySelector(sel){return this.querySelectorAll(sel)[0]||null}
}

let clock=new Date(2027,0,1,12,0,0).getTime();
class TestDate extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}

function makeClient(fetcher,store=new Map(),opts={}){
 const bodyEl=new FakeEl('body'),timers=[],intervals=[],docListeners={},winListeners={},spoken=[],alerts=[];
 const synth={speaking:false,pending:false,cancels:0,cancel(){this.cancels++;this.speaking=false},speak(u){spoken.push(u)}};
 const doc={body:bodyEl,documentElement:{dataset:{}},createElement:tag=>new FakeEl(tag),createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},hidden:false,addEventListener(k,fn){(docListeners[k]||=[]).push(fn)},querySelector:sel=>bodyEl.querySelector(sel),querySelectorAll:sel=>bodyEl.querySelectorAll(sel)};
 const win={addEventListener(k,fn){(winListeners[k]||=[]).push(fn)},screen:opts.screen||{width:1280,height:800},speechSynthesis:synth};
 function SpeechSynthesisUtterance(text){this.text=text;this.lang='';this.onend=null;this.onerror=null}
 const defaultGet=async u=>{
  if(opts.failBossGet&&String(u).includes('pokemon/'))throw new Error('network down');
  if(u==='move/el')return {name:'10만볼트',type:{name:'electric'},power:90};
  if(u==='move/ps')return {name:'사이코키네시스',type:{name:'psychic'},power:95};
  if(String(u).includes('pokemon-species/')){
   const id=Number(String(u).split('/').pop());
   const isMyth=[151,251,385,386,491,492,493,494,649,719,801,802,807].includes(id);
   const isLeg=[150,249,250,382,383,384,483,484,487,643,644,716,717,718,791,792,800,888,889,890,1007,1008,1024].includes(id);
   return {id,name:'보스'+id,names:[{language:{name:'ko'},name:'보스'+id}],is_legendary:isLeg,is_mythical:isMyth,varieties:[{is_default:true,pokemon:{url:'pokemon/'+id}}]};
  }
  const m=String(u).match(/pokemon\/(\d+)/);
  const id=m?Number(m[1]):150;
  return {id,name:'보스'+id,types:[{type:{name:'psychic'}}],species:{url:'pokemon-species/'+id},moves:[{move:{url:'move/ps'}}],stats:[{stat:{name:'hp'},base_stat:106}],sprites:{front_default:'https://example.invalid/'+id+'.png'}};
 };
 const ctx=vm.createContext({
  window:win,navigator:{onLine:true},document:doc,SpeechSynthesisUtterance,
  localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortController,AbortSignal,Date:TestDate,confirm:()=>true,alert:m=>alerts.push(m),
  fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
  setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},
  clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},
  setInterval:(fn,ms)=>{intervals.push({fn,ms,cleared:false});return intervals.length},
  clearInterval(id){if(intervals[id-1])intervals[id-1].cleared=true},
  types:{electric:'전기',ground:'땅',fire:'불꽃',water:'물',grass:'풀',normal:'노말',psychic:'에스퍼',dragon:'드래곤'},
  attackChart:{electric:'ground:0 water:2',fire:'grass:2 water:0.5',water:'fire:2 ground:2 grass:0.5',grass:'water:2 ground:2 fire:0.5',psychic:'psychic:0.5',normal:'normal:1'},
  catchImage:id=>'https://example.invalid/'+id+'.png',
  get:opts.get||defaultGet,
  ko:x=>x.names?.find(n=>n.language?.name==='ko')?.name||x.name,
  getCatchCollection:()=>[],getCatchItems:()=>0,getCatchEvolutionChoices:async()=>[{id:26,name:'라이츄'}],openLegacyBackupSettings(){}
 });
 const instrumented=source.replace(
  'window.FamilyRaid={deviceMode',
  'window.test={APP_VERSION,CURRICULUM_STAGES,stageByIndex,stageIndex,stepStage,isValidStage,CHILD_BIRTH,childFullAge,recommendedAgeStage,DEFAULT_CHILD_CONFIG,RAID_BALANCE_DEFAULTS,RAID_BALANCE_LIMITS,QUESTION_CATALOG,STUDY_TYPES,SUBJECT_NAMES,SECRET_ROOM_KEY_COST,SECRET_ROOM_BOSS_IDS,SECRET_KEY_DROP_GENERAL,SECRET_KEY_DROP_RAID,roleConfig,roleStage,effectiveTypeConfig,effectiveRaidBalance,effectiveRaidStarBalance,battleRaidBalance,raidGradeRule,computeRaidBossStats,raidBattleTiming,raidCounterDamage,raidHealth,raidAttackPower,damageFor,saveRaidBalancePatch,setRoleConfig,settings,saveSettings,validEvent,validConfigPatch,defaultQuestionTypes,enabledQuestionTypes,availableQuestionTypes,weightedPickType,question,previewQuestion,freshQuestion,raidQuestionSpeech,buildClockSvg,recommendTypeStage,recordStudyAttempt,flushStudy,studyExportData,studyCsv,bossTierChoices,canChallenge,buildBoss,perceivedBossStars,computeAdjustedBossHp,startRaid,bossAttack,submit,finalizeSubmit,skipRaidQuestion,capture,raidCaptureMax,captureFor,keysFor,teamKeys,spendTeamKeys,loadSecretRoomBoss,loadSecretRoomGmaxBoss,secretRoomGmaxCatalog,details,cleanMon,validMon,SECRET_ROOM_GMAX_CHANCE,openSecretRoom,playSecretRoomEntrance,secretRoomVaultCard,renderRaidMenu,renderBossBoard,renderLobby,renderBattle,renderSettings,renderStudyStats,playerPanel,sync,profile,addEvent,events,selectedParty,togglePartyMon,getRoot:()=>root,setRoot:v=>{root=v},getBattle:()=>battle,setBattle:v=>{battle=v},getPreviewBoss:()=>previewBoss,setPreviewBoss:v=>{previewBoss=v},setReady:v=>{ready=v},setParentUnlocked:v=>{parentUnlocked=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
 );
 const ballCode=html.slice(html.indexOf('const CATCH_BALLS='),html.indexOf('const CATCH_PROGRESS_KEY='));
 vm.runInContext(jamoCode+'\n'+ballCode+'\n'+html.match(/function boostedCatchChance\([^\n]+/)[0]+'\nconst CATCH_ITEM_CAP=.95,CATCH_ITEM_BOOST=.20;\n'+instrumented,ctx);
 return {api:ctx.window.test,bodyEl,doc,store,timers,intervals,synth,spoken,alerts};
}

const plain=x=>JSON.parse(JSON.stringify(x));

if(require.main===module)(async()=>{
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
 const kv=new Map(),env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
 const makeFetcher=(log=[])=>async(url,opts)=>{log.push({url,body:opts?.body?JSON.parse(opts.body):null});return worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env)};

 // 2. 18-stage curriculum structure & age-based defaults (2027-01-01 + birthday evolution)
 {
  clock=new Date(2027,0,1,12,0,0).getTime();
  const C=makeClient(),a=C.api;
  assert.equal(a.APP_VERSION,Number(versionMatch[1]));
  assert.equal(a.CURRICULUM_STAGES.length,18);
  assert.equal(a.CURRICULUM_STAGES[0].id,'3-1');
  assert.equal(a.CURRICULUM_STAGES[17].id,'8-3');
  assert.equal(a.stepStage('3-1',1),'3-2');
  assert.equal(a.stepStage('3-3',1),'4-1');
  assert.equal(a.stepStage('8-3',1),'8-3');
  assert.equal(a.stepStage('3-1',-1),'3-1');
  // No invented day-of-month
  assert.deepEqual(plain(a.CHILD_BIRTH.dohu),{year:2021,month:6});
  assert.deepEqual(plain(a.CHILD_BIRTH.minhu),{year:2023,month:3});
  assert.equal(a.childFullAge('dohu',new Date(2027,0,1)),5);
  assert.equal(a.childFullAge('minhu',new Date(2027,0,1)),3);
  assert.equal(a.recommendedAgeStage('dohu',new Date(2027,0,1)),'5-1');
  assert.equal(a.recommendedAgeStage('minhu',new Date(2027,0,1)),'3-1');
  const dc=a.roleConfig('dohu'),mc=a.roleConfig('minhu');
  assert.equal(dc.stage,'5-1');assert.equal(dc.handRatio,35);assert.equal(dc.traceRatio,0);assert.equal(dc.counterScale,1.4);assert.equal(dc.attackScale,1.2);
  assert.equal(mc.stage,'3-1');assert.equal(mc.handRatio,0);assert.equal(mc.traceRatio,15);assert.equal(mc.counterScale,1.4);assert.equal(mc.attackScale,1.2);
  // Birthday passes -> recommended updates, parent-explicit stage does NOT auto-change
  a.setRoleConfig('dohu',{stage:'5-2'});
  clock=new Date(2027,6,1,12,0,0).getTime(); // 2027-07-01: Dohu turns 6, Minhu turns 4
  assert.equal(a.recommendedAgeStage('dohu'), '6-1');
  assert.equal(a.recommendedAgeStage('minhu'), '4-1');
  assert.equal(a.roleConfig('dohu').stage,'5-2','parent-explicit stage never auto-changes on birthday');
  assert.equal(a.roleConfig('minhu').stage,'4-1','unmodified default tracks age recommendation');
  clock=new Date(2027,0,1,12,0,0).getTime();
 }

 // 3. All 53 types fuzzed across supported stages + preview parity + real stage progression
 {
  const C=makeClient(),a=C.api;
  const keys=Object.keys(a.QUESTION_CATALOG);
  assert.equal(keys.length,65,'65 curriculum question types across 8 domains');
  assert.deepEqual(Object.keys(a.SUBJECT_NAMES),['math','hangul','english','logic','nature','safety','social','art']);
  for(const typeKey of keys){
   const meta=a.QUESTION_CATALOG[typeKey];
   const minIdx=a.stageIndex(meta.minStage),maxIdx=a.stageIndex(meta.maxStage);
   const sampleStages=[...new Set([meta.minStage,a.stageByIndex(Math.floor((minIdx+maxIdx)/2)),meta.maxStage])];
   for(const st of sampleStages){
    for(const role of ['minhu','dohu']){
     const q=a.previewQuestion(typeKey,st,role);
     assert(q && q.typeKey===typeKey,`previewQuestion failed for ${typeKey}@${st}`);
     assert(q.answer!==undefined && String(q.answer).length>=1,`${typeKey}@${st} missing answer`);
     if(q.choiceOnly){
      assert(Array.isArray(q.keys)&&q.keys.length>=2,`${typeKey}@${st} choiceOnly must have keys`);
      assert(q.keys.includes(q.answer),`${typeKey}@${st} keys must include answer`);
      assert.equal(new Set(q.keys).size,q.keys.length,`${typeKey}@${st} choice keys must be unique`);
     }
     const sp=a.raidQuestionSpeech({...q,subject:meta.subject},false);
     assert(sp && sp.text && sp.text.length>0,`${typeKey}@${st} must have non-empty speech`);
    }
   }
  }
  // Real progression checks: Minhu (3-1) vs Dohu (5-1) vs upper stages (6-1/7-1)
  for(let i=0;i<15;i++){
   const odd3=a.previewQuestion('logic:odd','3-1','minhu');
   const odd5=a.previewQuestion('logic:odd','5-1','dohu');
   assert(odd3.keys.length===3 && odd5.keys.length===4);
   assert(odd5.title.includes('종류'),'Dohu 5-1 logic:odd uses category classification instead of simple visual');

   const pat3=a.previewQuestion('logic:pattern','3-1','minhu');
   const p3=pat3.visual.split(' ');
   assert.equal(p3[0],p3[2],'3-1 pattern is ABAB');

   const seq3=a.previewQuestion('math:seq','3-1','minhu');
   const n3=seq3.visual.split(' → ').map(Number);
   assert.equal(n3[1]-n3[0],1,'3-1 math:seq is +1');
   const seq5=a.previewQuestion('math:seq','5-1','dohu');
   const n5=seq5.visual.split(' → ').map(Number);
   assert(Math.abs(n5[1]-n5[0])>=1,'5-1 math:seq valid step');

   const mem3=a.previewQuestion('logic:memory','3-1','minhu');
   const mem5=a.previewQuestion('logic:memory','5-1','dohu');
   assert.equal(mem3.visual.split(' ').length,2,'3-1 memory has 2 items');
   assert(mem5.visual.split(' ').length>=3,'5-1 memory has 3+ items');

   const sz3=a.previewQuestion('logic:size','3-1','minhu');
   const sz5=a.previewQuestion('logic:size','5-1','dohu');
   assert(sz3.sizeChoice&&sz5.svgVisual);
   assert.equal(sz3.keys.length,2,'3-1 size compares 2 items');
   assert.equal(sz5.keys.length,4,'5-1 size compares 4 items');

   const cl5=a.previewQuestion('math:clock','5-1','dohu');
   assert.equal(cl5.clockMinute||0,0,'5-1 clock is sharp hour only');
   assert(a.buildClockSvg(cl5.clockHour,0).includes('x2="70" y2="20"'));
   const cl6=a.previewQuestion('math:clock','6-1','dohu');
   assert([0,30].includes(cl6.clockMinute||0),'6-1 clock uses 0 or 30 min');
  }
  let saw5Min=false;
  for(let i=0;i<60;i++){const cl7=a.previewQuestion('math:clock','7-1','dohu');if((cl7.clockMinute||0)%5===0&&(cl7.clockMinute||0)!==0&&(cl7.clockMinute||0)!==30)saw5Min=true}
  assert(saw5Min,'7-1 clock includes 5-minute intervals');
 }

 // 4. Per-type overrides, weights, zero-enabled guard, in-progress immunity & parent settings UI
 {
  const C=makeClient(),a=C.api;
  a.setRoleConfig('dohu',{
   stage:'5-1',subject:'mixed',
   questionTypes:['math:calc','math:clock','english:wordChoice'],
   typeOverrides:{
    'math:calc':{stage:'6-2',weight:300},
    'math:clock':{stage:'4-1',weight:50},
    'english:wordChoice':{stage:'6-1',weight:50}
   }
  });
  assert.equal(a.effectiveTypeConfig('dohu','math:calc').stage,'6-2');
  assert.equal(a.effectiveTypeConfig('dohu','math:clock').stage,'4-1');
  assert.equal(a.effectiveTypeConfig('dohu','english:wordChoice').stage,'6-1');
  // Weight distribution check (300 vs 50 in math)
  let calcHits=0,clockHits=0;
  for(let i=0;i<240;i++){
   const pick=a.weightedPickType('dohu',['math:calc','math:clock'],a.roleConfig('dohu'));
   if(pick==='math:calc')calcHits++;else clockHits++;
  }
  assert(calcHits>clockHits*2,'weight 300 appears substantially more often than weight 50');
  // Zero-enabled guard: invalid empty array rejected by validConfigPatch and enabledQuestionTypes never empty
  assert(!a.validConfigPatch({questionTypes:[]}));
  assert(a.enabledQuestionTypes('dohu').length>0);
  // Active battle question is NOT overwritten when remote config changes
  const activeQ=a.freshQuestion('dohu',null,'cooperative');
  const b={id:'inprog',phase:'battle',mode:'cooperative',roles:['dohu','minhu'],players:{dohu:{q:activeQ},minhu:{q:a.freshQuestion('minhu',null,'cooperative')}}};
  a.setBattle(b);
  a.setRoleConfig('dohu',{stage:'7-2',questionTypes:['life:season']});
  assert.equal(a.getBattle().players.dohu.q,activeQ,'remote config does not mutate active question');
  const nextQ=a.freshQuestion('dohu',null,'cooperative');
  assert.equal(nextQ.typeKey,'nature:season');assert.equal(nextQ.stage,'7-2');
  // Settings UI renders 8 domain accordions, preview boxes, and raid balance editors
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
  a.renderSettings();
  const accs=root.querySelectorAll('.raidSubjectAccordion');
  assert(accs.length>=8,'8 subject accordions rendered');
  accs[0].open=true;accs[0].ontoggle?.();
  assert(root.querySelectorAll('.raidPreviewBox').length>0,'live preview boxes rendered');
  assert(root.querySelector('.raidBalanceSection'),'raid balance section rendered');
 }

 // 5. Multi-device encrypted sub-key merge (typeOverrides & raidBalance) + single-event batching
 {
  const A=makeClient(makeFetcher()),B=makeClient(makeFetcher());
  for(const x of [A,B]){const st=x.api.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'MERGEKEY2345',minhu:'MERGEKEY5678'};x.api.saveSettings(st)}
  const beforeEv=Object.keys(A.api.events().dohu||{}).length;
  A.api.setRoleConfig('dohu',{stage:'5-2',typeOverrides:{'math:calc':{stage:'6-2',weight:150}},raidBalance:{solo:{bossHpScale:1.15}}});
  assert.equal(Object.keys(A.api.events().dohu||{}).length,beforeEv+1,'multi-field parent edit batches into 1 event');
  clock+=1000;
  B.api.setRoleConfig('dohu',{typeOverrides:{'math:clock':{stage:'4-1'}},raidBalance:{cooperative:{bossHpScale:0.88}}});
  await A.api.sync('dohu');await B.api.sync('dohu');await A.api.sync('dohu');
  assert.equal(A.api.roleConfig('dohu').typeOverrides['math:calc'].stage,'6-2');
  assert.equal(A.api.roleConfig('dohu').typeOverrides['math:clock'].stage,'4-1');
  assert.equal(B.api.roleConfig('dohu').typeOverrides['math:calc'].stage,'6-2');
  assert.equal(B.api.roleConfig('dohu').typeOverrides['math:clock'].stage,'4-1');
  assert.equal(A.api.effectiveRaidBalance('solo',['dohu']).bossHpScale,1.15);
  assert.equal(A.api.effectiveRaidBalance('cooperative',['dohu','minhu']).bossHpScale,0.88);
  assert.equal(B.api.effectiveRaidBalance('solo',['dohu']).bossHpScale,1.15);
  assert.equal(B.api.effectiveRaidBalance('cooperative',['dohu','minhu']).bossHpScale,0.88);
 }

 // 6. Study telemetry (st/re/eu/life) + strict 20-sample approval-only recommendTypeStage
 {
  const C=makeClient(),a=C.api;
  // Legacy V127 record ignored by V131 recommendation
  a.addEvent('dohu','study',{mode:'cooperative',v:127,stats:[{s:'math',k:'math:calc',l:2,h:1,n:30,ok:5,sk:0,w:25,ms:300000,maxMs:20000}]},'v127-old');
  assert.equal(a.recommendTypeStage('dohu','math:calc','5-1',a.profile('dohu').study).status,'hold','<20 V131 samples -> hold');
  // 20 fast accurate V131 samples -> up
  a.addEvent('dohu','study',{mode:'cooperative',v:131,stats:[{s:'math',k:'math:calc',l:2,st:'5-1',h:0,n:20,ok:19,sk:0,w:1,re:0,eu:0,ms:110000,maxMs:8000}]},'v131-up');
  const upRec=a.recommendTypeStage('dohu','math:calc','5-1',a.profile('dohu').study);
  assert.equal(upRec.status,'up');assert.equal(upRec.targetStage,'5-2');
  assert.equal(a.effectiveTypeConfig('dohu','math:calc').stage,'5-1','recommendation never auto-mutates config');
  // 20 accurate but slow -> keep
  a.addEvent('dohu','study',{mode:'cooperative',v:131,stats:[{s:'life',k:'life:season',l:2,st:'5-1',h:0,n:20,ok:19,sk:0,w:1,re:0,eu:0,ms:360000,maxMs:25000}]},'v131-slow');
  assert.equal(a.recommendTypeStage('dohu','life:season','5-1',a.profile('dohu').study).status,'keep');
  // 20 low accuracy due to handwriting recognition errors -> keep (do not downgrade)
  a.addEvent('dohu','study',{mode:'cooperative',v:131,stats:[{s:'hangul',k:'hangul:jamo',l:2,st:'5-1',h:1,n:20,ok:10,sk:0,w:12,re:10,eu:0,ms:220000,maxMs:16000}]},'v131-recog');
  const recogRec=a.recommendTypeStage('dohu','hangul:jamo','5-1',a.profile('dohu').study);
  assert.equal(recogRec.status,'keep','recognition errors prevent false downgrade');
  // 20 real wrongs (<70%) -> down
  a.addEvent('dohu','study',{mode:'cooperative',v:131,stats:[{s:'english',k:'english:wordChoice',l:2,st:'5-1',h:0,n:20,ok:11,sk:0,w:10,re:0,eu:0,ms:180000,maxMs:12000}]},'v131-down');
  const downRec=a.recommendTypeStage('dohu','english:wordChoice','5-1',a.profile('dohu').study);
  assert.equal(downRec.status,'down');assert.equal(downRec.targetStage,'4-3');
  // Parent approval button applies recommended stage
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
  a.renderStudyStats('dohu','stages');
  const approve=root.querySelector('[data-apply-type-rec="dohu:math:calc"]');
  assert(approve,'approval button rendered in stages study tab');
  approve.onclick();
  assert.equal(a.effectiveTypeConfig('dohu','math:calc').stage,'5-2','parent approval applies recommended stage');
  // Export contains V131 fields
  const exp=a.studyExportData('dohu');
  assert.equal(exp.appVersion,a.APP_VERSION);
  assert(exp.syncedSummary.subjects.nature.n===20,'legacy life:season normalized into nature subject');
  assert(a.studyCsv('dohu').includes('5-1'),'CSV includes stage');
 }

 // 7. Ironclad solo legendary/mythical restriction + independent solo/coop raid balance
 {
  const C=makeClient(),a=C.api;
  const st=a.settings();st.deviceKind='personal';st.deviceMode='solo';st.active='dohu';a.saveSettings(st);
  assert(!a.bossTierChoices(99,'solo').includes('legendary'));
  assert(!a.bossTierChoices(99,'solo').includes('mythical'));
  assert(a.bossTierChoices(20,'cooperative').includes('legendary'));
  assert(a.bossTierChoices(20,'cooperative').includes('mythical'));
  // Out-of-range balance patch rejected; valid boundary values apply independently to solo only
  assert(!a.validConfigPatch({raidBalance:{solo:{bossHpScale:0.5}}}),'out-of-range bossHpScale rejected');
  assert(!a.validConfigPatch({raidBalance:{solo:{catchBonus:0.5}}}),'out-of-range catchBonus rejected');
  a.setRoleConfig('dohu',{raidBalance:{solo:{bossHpScale:0.6,bossAttackScale:0.6,counterScale:1.8,playerAttackScale:1.6,catchBonus:0.25}}});
  const sBal=a.effectiveRaidBalance('solo',['dohu']),cBal=a.effectiveRaidBalance('cooperative',['dohu','minhu']);
  assert.equal(sBal.bossHpScale,0.6,'valid solo HP scale min 0.6 applied');
  assert.equal(sBal.catchBonus,0.25,'valid solo catchBonus max +0.25 applied');
  assert.equal(cBal.bossHpScale,1,'cooperative balance stays independent of solo');
  const legBoss={id:150,name:'뮤츠',tier:'legendary',types:['psychic'],hp:250,attack:14,tries:5};
  const mythBoss={id:151,name:'뮤',tier:'mythical',types:['psychic'],hp:280,attack:15,tries:5};
  assert.equal(a.canChallenge(legBoss,99,'solo'),false);
  assert.equal(a.canChallenge(mythBoss,99,'solo'),false);
  assert.equal(a.canChallenge(legBoss,10,'cooperative'),true);
  // startRaid blocks solo legendary even if previewBoss forced
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);
  a.setPreviewBoss(legBoss);a.togglePartyMon('dohu',{id:25,name:'피카츄',practice:true});a.setReady({dohu:true});
  await a.startRaid();
  assert.equal(a.getBattle(),null,'startRaid refuses solo legendary');
  // capture() blocks solo legendary
  a.setBattle({id:'cheat',phase:'capture',mode:'solo',roles:['dohu'],boss:legBoss,players:{dohu:{capture:0,ball:{key:'master',name:'마스터볼',chance:0.9}}}});
  a.capture('dohu',1);
  assert.equal(a.getBattle().players.dohu.capture,0,'capture refuses solo legendary');
  // Perceived boss stars reflect mode & balance
  const ordBoss={id:25,name:'피카츄',tier:'ordinary',types:['electric'],hp:100,attack:8,tries:3};
  assert.equal(a.perceivedBossStars(ordBoss,'solo',{bossHpScale:1,bossAttackScale:1}),1);
  assert.equal(a.perceivedBossStars(mythBoss,'cooperative',{bossHpScale:1.3,bossAttackScale:1.2}),3);
 }

 // 8. 10-Key Secret Legendary Room (drop, pool, spend dedup, solo guard, network-fail safety, portal VFX, +1/+2 boost, minCorrect=4, real-odds capture)
 {
  const A=makeClient(makeFetcher()),B=makeClient(makeFetcher());
  for(const x of [A,B]){const st=x.api.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'SECRETKEY333',minhu:'SECRETKEY222'};x.api.saveSettings(st)}
  // Accumulate 6 keys on Dohu and 4 keys on Minhu via captureFor (keyDrop=true)
  for(let i=0;i<6;i++){const r=A.api.captureFor('dohu',1+i,'포켓몬'+i,'silhouette',false,false,true);assert.equal(r.key,true)}
  for(let i=0;i<4;i++){const r=A.api.captureFor('minhu',20+i,'포켓몬M'+i,'silhouette',false,false,true);assert.equal(r.key,true)}
  assert.equal(A.api.keysFor('dohu'),6);
  assert.equal(A.api.keysFor('minhu'),4);
  assert.equal(A.api.teamKeys(),10);
  // Sync keys to device B
  await A.api.sync('dohu');await A.api.sync('minhu');
  await B.api.sync('dohu');await B.api.sync('minhu');
  assert.equal(B.api.teamKeys(),10,'keys sync across devices');

  // Solo mode cannot open secret room even with 10 keys
  const S=makeClient();const sst=S.api.settings();sst.deviceKind='personal';sst.deviceMode='solo';sst.active='dohu';S.api.saveSettings(sst);
  for(let i=0;i<10;i++)S.api.captureFor('dohu',1+i,'포켓몬'+i,'silhouette',false,false,true);
  assert.equal(S.api.teamKeys(),10);
  const sRoot=new FakeEl('div');S.bodyEl.append(sRoot);S.api.setRoot(sRoot);
  S.api.renderRaidMenu();
  const sVault=sRoot.querySelector('.raidSecretVaultCard');
  assert(sVault&&sVault.textContent.includes('2인 협동 전용'),'solo raid menu shows locked secret room card');
  await S.api.openSecretRoom();
  assert.equal(S.api.teamKeys(),10,'solo openSecretRoom spends 0 keys');

  // Network failure while loading boss spends 0 keys
  const F=makeClient(null,new Map(),{failBossGet:true});
  const fst=F.api.settings();fst.deviceKind='large';fst.deviceMode='shared';F.api.saveSettings(fst);
  for(let i=0;i<10;i++)F.api.captureFor(i<5?'dohu':'minhu',1+i,'포켓몬'+i,'silhouette',false,false,true);
  const fRoot=new FakeEl('div');F.bodyEl.append(fRoot);F.api.setRoot(fRoot);
  await F.api.openSecretRoom();
  assert.equal(F.api.teamKeys(),10,'failed boss load spends 0 keys');

  // Successful openSecretRoom on device A: loads boss, spends 10 keys fairly (5+5 or 6+4), plays portal VFX with 10 flying keys & doors
  const aRoot=new FakeEl('div');A.bodyEl.append(aRoot);A.api.setRoot(aRoot);
  A.api.renderRaidMenu();
  const readyVault=aRoot.querySelector('.raidSecretVaultCard');
  assert(readyVault&&readyVault.classList.contains('ready'),'ready vault card rendered when teamKeys>=10');
  const openPromise=A.api.openSecretRoom();
  await new Promise(r=>setTimeout(r,20));
  // Portal overlay is mounted with 10 flying keys & doors
  const portal=A.bodyEl.querySelector('.raidSecretPortal');
  assert(portal,'portal entrance overlay mounted');
  assert.equal(portal.querySelectorAll('.raidFlyingKey').length,10,'10 golden keys fly into lock');
  assert.equal(portal.querySelectorAll('.raidVaultDoor').length,2,'vault double doors present');
  // Click skip button to finish entrance immediately
  portal.querySelector('.raidVaultSkip').onclick();
  await openPromise;
  assert.equal(A.api.teamKeys(),0,'10 keys spent on secret room entry');
  assert(A.api.getPreviewBoss()&&A.api.getPreviewBoss().secretRoom===true,'previewBoss marked secretRoom');
  assert(A.api.SECRET_ROOM_BOSS_IDS.includes(A.api.getPreviewBoss().id),'boss chosen from SECRET_ROOM_BOSS_IDS');

  // Spend dedup across devices: duplicate roomId never double-spends
  assert(!A.api.spendTeamKeys(10,'dup-room'),'cannot spend when keys < 10');
  A.api.captureFor('dohu',99,'테스트','silhouette',false,false,true); // 1 key
  await A.api.sync('dohu');await A.api.sync('minhu');
  await B.api.sync('dohu');await B.api.sync('minhu');
  assert.equal(B.api.teamKeys(),1,'key spend synced cleanly to device B without double deduction');

  // Start Secret Room battle and verify +1/+2 stage boost, skip continuity, minCorrect=4, winXp=70, capture real odds +10%p
  A.api.togglePartyMon('dohu',A.api.profile('dohu').roster[0]);
  A.api.togglePartyMon('minhu',A.api.profile('minhu').roster[0]);
  A.api.setReady({dohu:true,minhu:true});
  await A.api.startRaid();
  const sb=A.api.getBattle();
  assert(sb && sb.secretRoom===true,'secret room battle started');
  assert.equal(sb.minCorrect,4,'secret room requires at least 4 answers per child');
  assert.equal(sb.boss.tries,6,'secret room grants 6 capture tries');
  assert(aRoot.querySelector('.raidSecretBattle'),'secret battle theme class applied');
  // Check +1/+2 boost across 30 questions for both children
  const dBaseIdx=A.api.stageIndex('5-1'),mBaseIdx=A.api.stageIndex('3-1');
  let sawBoost1=false,sawBoost2=false;
  for(let i=0;i<30;i++){
   const dq=A.api.freshQuestion('dohu',null,'cooperative');
   const meta=A.api.QUESTION_CATALOG[dq.typeKey];
   const maxI=A.api.stageIndex(meta.maxStage),rawI=Math.max(A.api.stageIndex(meta.minStage),Math.min(maxI,dBaseIdx));
   const diff=A.api.stageIndex(dq.stage)-rawI;
   if(rawI<maxI)assert(diff>=1&&diff<=2,`secret room question must boost +1/+2 stages (got +${diff} on ${dq.typeKey})`);
   if(dq.secretBoost===1)sawBoost1=true;
   if(dq.secretBoost===2)sawBoost2=true;
   // Skip preserves boosted stage & badge
   const skipped=A.api.freshQuestion('dohu',dq,'cooperative',true);
   assert.equal(skipped.stage,dq.stage,'skip preserves boosted stage');
   assert.equal(skipped.secretBoost,dq.secretBoost,'skip preserves secretBoost');
  }
  assert(sawBoost1&&sawBoost2,'secret room produces both +1 and +2 boosted questions');
  // Secret room panel displays boost badge
  const dPanel=A.api.playerPanel('dohu');
  assert(dPanel.querySelector('.raidSecretBoostBadge'),'boost badge rendered in battle panel');
  // Capture max includes +10%p sanctuary bonus and still obeys real odds on last throw
  sb.phase='capture';
  sb.players.dohu.ball={key:'ultra',name:'하이퍼볼',chance:0.35};sb.players.dohu.boost=false;sb.players.dohu.capture=5;
  const maxC=A.api.raidCaptureMax('dohu',sb.players.dohu);
  assert(maxC>=0.449&&maxC<=0.95,'secret room adds +10%p capture bonus safely');
  A.api.mockCapture();
  const realRand=Math.random;Math.random=()=>0.99;
  try{
   A.api.capture('dohu',1);
   A.timers.findLast(t=>t.ms===1250).fn();
   assert.equal(sb.players.dohu.fled,true,'secret room last throw still uses real odds and can flee');
  }finally{Math.random=realRand}
 }

 // 9. Legacy V129/V130 data preservation
 {
  const C=makeClient(),a=C.api;
  a.addEvent('dohu','caught',{mon:{id:150,name:'뮤츠'},route:'raid',xp:600,special:true},'leg-cap-1');
  a.addEvent('dohu','train',{monId:150,xp:200},'leg-tr-1');
  a.addEvent('dohu','study',{mode:'cooperative',stats:[{s:'math',k:'math:calc',l:2,h:1,n:100,ok:50,sk:40,w:20,ms:1000000,maxMs:20000}]},'leg-st-1');
  const pr=a.profile('dohu');
  assert.equal(pr.roster.length,1);
  assert.equal(pr.roster[0].specialCount,1);
  assert(pr.roster[0].monLevel>1);
  assert.equal(pr.study.totals.n,100);
  assert.equal(pr.study.unrecordedCount,100);
 }

 console.log('PASS V131: 18-stage curriculum, age-based defaults & birthday preservation, 53-type fuzz & real progression, per-type overrides/weights, multi-device sub-key merge, approval-only 20-sample recs, ironclad solo legendary guard, independent solo/coop balance, 10-key Secret Legendary Room portal/+1~2 boost/coop/capture, and legacy data preservation');
})().catch(e=>{console.error(e);process.exit(1)});

module.exports={makeClient,FakeEl,plain};
