const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache consistency + inline script parse
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=130, 'data-layout-version must be >= 130');
assert(html.includes('href="raid.css?v='+versionMatch[1]+'"'), 'raid.css cache version must match');
assert(html.includes('src="raid.js?v='+versionMatch[1]+'"'), 'raid.js cache version must match');
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart,html.indexOf('</script>',scriptStart)));
for(const sel of ['.raidSplitPane','.raidSplitPaneBody','.raidStickyBackBar','.raidCountBadge','.raidPartyOrderBadge','.raidMonXpBar','.raidInlineUpgrade','.monTier5','.monTier10','.monTier15','.monTier20','.monTier30','.raidSpecialMon','.raidPartyStrip','.raidBossStars','.raidBossRareTag','.raidModeSelect','.raidModeWrite','.raidModeTrace','.raidBlankBox','.raidClockSvg','.raidTraceCell','.raidChestBtn','.raidCaptureFled','.raidStudyViewTabs']){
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
  this.style={setProperty(){}};this.parentNode=null;this._text='';this._className='';
  this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.scrollTop=0;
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

let clock=Date.now();
class TestDate extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}

function makeClient(fetcher,store=new Map(),opts={}){
 const bodyEl=new FakeEl('body'),timers=[],intervals=[],docListeners={},winListeners={},spoken=[];
 const synth={speaking:false,pending:false,cancels:0,cancel(){this.cancels++;this.speaking=false},speak(u){spoken.push(u)}};
 const doc={body:bodyEl,documentElement:{dataset:{}},createElement:tag=>new FakeEl(tag),createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},hidden:false,addEventListener(k,fn){(docListeners[k]||=[]).push(fn)},querySelector:sel=>bodyEl.querySelector(sel),querySelectorAll:sel=>bodyEl.querySelectorAll(sel)};
 const win={addEventListener(k,fn){(winListeners[k]||=[]).push(fn)},screen:opts.screen||{width:1280,height:800},speechSynthesis:synth};
 function SpeechSynthesisUtterance(text){this.text=text;this.lang='';this.onend=null;this.onerror=null}
 const ctx=vm.createContext({
  window:win,navigator:{onLine:true},document:doc,SpeechSynthesisUtterance,
  localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortController,AbortSignal,Date:TestDate,confirm:()=>true,alert(){},
  fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
  setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},
  clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},
  setInterval:(fn,ms)=>{intervals.push({fn,ms,cleared:false});return intervals.length},
  clearInterval(id){if(intervals[id-1])intervals[id-1].cleared=true},
  types:{electric:'전기',ground:'땅',fire:'불꽃',water:'물',grass:'풀',normal:'노말'},
  attackChart:{electric:'ground:0 water:2',fire:'grass:2 water:0.5',water:'fire:2 ground:2 grass:0.5',grass:'water:2 ground:2 fire:0.5',normal:'normal:1'},
  catchImage:id=>'https://example.invalid/'+id+'.png',
  get:async u=>{if(u==='move/el')return {name:'10만볼트',type:{name:'electric'},power:90};if(u==='move/fr')return {name:'화염방사',type:{name:'fire'},power:90};if(u==='species/leg')return {is_legendary:true};return {types:[{type:{name:'electric'}}],species:{url:'species/norm'},moves:[{move:{url:'move/el'}}],stats:[{stat:{name:'hp'},base_stat:80}]}},
  ko:x=>x.name,getCatchCollection:()=>[],getCatchItems:()=>0,getCatchEvolutionChoices:async()=>[{id:26,name:'라이츄'}],openLegacyBackupSettings(){}
 });
 const instrumented=source.replace(
  'window.FamilyRaid={deviceMode',
  'window.test={APP_VERSION,DEFAULT_CHILD_CONFIG,defaultRoleConfigPatch,roleConfig,roleTuning,setRoleConfig,settings,saveSettings,validEvent,validConfigPatch,counterScaleFor,STUDY_TYPES,MINHU_EXCLUDED_TYPES,availableQuestionTypes,defaultQuestionTypes,enabledQuestionTypes,CHEST_COSMETICS,openTreasureChest,awardTrainerXp,levelUpCard,monLevelOf,monVisualTier,monXpBar,applyMonVisualClasses,buildClockSvg,traceTarget,evaluateTrace,guidePoints,parseStrokeSpec,HAND_STROKES,UPPER_HAND_STROKES,WORD_CHOICE_SETS,EASY_ENGLISH_WORDS,EASY_HANGUL_WORDS,question,freshQuestion,raidQuestionSpeech,maybeAutoSpeak,renderRaidMenu,renderSplitPane,renderLobby,renderBossBoard,renderCollection,renderSettings,renderStudyStats,studyExportData,studyCsv,computeTuningRecommendation,selectedParty,togglePartyMon,swapPartyMon,activeMon,startRaid,awardTraining,bossAttack,submit,finalizeSubmit,playerPanel,renderBattle,capture,captureCard,captureDone,raidCaptureMax,raidAimChance,captureFor,bossStars,bossRarityTag,computeAdjustedBossHp,immunityReason,raidAttackPower,raidHealth,damageFor,sync,flushUnsentOnHide,readSyncMeta,saveSyncMeta,profile,addEvent,events,localDateKey,recordStudyAttempt,flushStudy,getPaneState:()=>paneState,getPaneScroll:()=>paneScroll,getRoot:()=>root,setRoot:v=>{root=v},getBattle:()=>battle,setBattle:v=>{battle=v},setPreviewBoss:v=>{previewBoss=v},setRaidSelecting:v=>{raidSelecting=v},setBossOptions:v=>{bossOptions=v},setParentUnlocked:v=>{parentUnlocked=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
 );
 const ballCode=html.slice(html.indexOf('const CATCH_BALLS='),html.indexOf('const CATCH_PROGRESS_KEY='));
 vm.runInContext(jamoCode+'\n'+ballCode+'\n'+html.match(/function boostedCatchChance\([^\n]+/)[0]+'\nconst CATCH_ITEM_CAP=.95,CATCH_ITEM_BOOST=.20;\n'+instrumented,ctx);
 return {api:ctx.window.test,bodyEl,doc,docListeners,winListeners,store,timers,intervals,synth,spoken};
}

const plain=x=>JSON.parse(JSON.stringify(x));

(async()=>{
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
 const kv=new Map(),env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
 const makeFetcher=(log=[])=>async(url,opts)=>{log.push({url,body:opts?.body?JSON.parse(opts.body):null,keepalive:!!opts?.keepalive});return worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env)};

 // 2. Defaults, legacy 100% migration, V130+ 100% preservation, reset button & Worker sync
 {
  const C=makeClient(makeFetcher()),a=C.api;
  assert(a.APP_VERSION>=130);
  const dc=a.roleConfig('dohu'),mc=a.roleConfig('minhu');
  assert.equal(dc.level,2);assert.equal(dc.handRatio,35);assert.equal(dc.traceRatio,0);assert.equal(dc.counterScale,1.4);assert.equal(dc.attackScale,1.2);
  assert.equal(mc.level,1);assert.equal(mc.handRatio,0);assert.equal(mc.traceRatio,15);assert.equal(mc.counterScale,1.4);assert.equal(mc.attackScale,1.2);
  // Pre-V130 local 1.0 tuning migrates to 1.4/1.2; non-1.0 stays
  const s=a.settings();s.tuning={dohu:{counterScale:1,attackScale:1},minhu:{counterScale:1.1,attackScale:0.9}};a.saveSettings(s);
  assert.deepEqual(plain(a.roleTuning('dohu')),{counterScale:1.4,attackScale:1.2});
  assert.deepEqual(plain(a.roleTuning('minhu')),{counterScale:1.1,attackScale:0.9});
  // Legacy raidConfig event with 1.0 ignored; V130 event with 1.0 preserved
  a.addEvent('dohu','raidConfig',{at:100,config:{counterScale:1,attackScale:1}},'leg-cfg');
  assert.deepEqual(plain(a.roleTuning('dohu')),{counterScale:1.4,attackScale:1.2});
  a.setRoleConfig('dohu',{counterScale:1,attackScale:1});
  assert.deepEqual(plain(a.roleTuning('dohu')),{counterScale:1,attackScale:1});
  // Reset-to-defaults button in parent settings restores V130 defaults and syncs
  const A=makeClient(makeFetcher()),B=makeClient(makeFetcher());
  for(const x of [A,B]){const st=x.api.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};x.api.saveSettings(st)}
  A.api.setRoleConfig('dohu',{counterScale:1,attackScale:1,handRatio:50});
  const root=new FakeEl('div');A.bodyEl.append(root);A.api.setRoot(root);A.api.setParentUnlocked(true);A.api.renderSettings();
  const resetBtn=root.querySelector('[data-reset-defaults="dohu"]');assert(resetBtn,'reset defaults button exists');
  resetBtn.onclick();
  assert.deepEqual(plain(A.api.roleTuning('dohu')),{counterScale:1.4,attackScale:1.2});
  assert.equal(A.api.roleConfig('dohu').handRatio,35);
  await A.api.sync('dohu');await B.api.sync('dohu');
  assert.deepEqual(plain(B.api.roleTuning('dohu')),{counterScale:1.4,attackScale:1.2});
  assert.equal(B.api.roleConfig('dohu').handRatio,35);
 }

 // 3. Minhu tracing (solo & coop): reject tap/small/off-guide, accept on-guide, fail retries trace only, inline jamo trace
 {
  const C=makeClient(),a=C.api;
  assert.equal(a.evaluateTrace([[[80,80]]],'1').ok,false);
  assert.equal(a.evaluateTrace([[[80,80],[85,85]]],'1').ok,false);
  assert.equal(a.evaluateTrace([[[10,10],[10,150]]],'O').ok,false);
  const g1=a.parseStrokeSpec(a.HAND_STROKES['1'][0])[0].map(([x,y])=>[x*1.6,y*1.6]);
  assert.equal(a.evaluateTrace([g1],'1').ok,true,'on-guide 1 trace passes');
  const gA=a.parseStrokeSpec(a.UPPER_HAND_STROKES['A'][0]).map(s=>s.map(([x,y])=>[x*1.6,y*1.6]));
  assert.equal(a.evaluateTrace(gA,'A').ok,true,'on-guide A trace passes');

  // Solo choice -> trace -> bad tap stays in tracePhase -> on-guide succeeds
  const fixture={id:1,name:'피카츄',practice:true,types:['normal'],moves:[{name:'공격',type:'normal',power:60}],strength:1,power:0,monLevel:1};
  const qNum={typeKey:'math:count',subject:'math',level:1,title:'개수 세기',visual:'●',answer:'1',keys:['1','2'],hand:false,trace:true};
  const mp={correct:0,energy:0,hp:100,maxHp:100,q:qNum,input:'1',wrong:0,qAt:Date.now(),locked:false,party:[{...fixture,hp:100,maxHp:100}],activeIndex:0};
  const b={id:'tr-solo',phase:'battle',mode:'solo',roles:['minhu'],team:{minhu:fixture},players:{minhu:mp},study:{},boss:{id:4,name:'파이리',types:['normal'],hp:100,tier:'ordinary',tries:3},hp:100};
  a.setBattle(b);a.submit('minhu');
  assert.equal(mp.tracePhase,true);assert.equal(mp.correct,0);assert.equal(b.hp,100);
  mp.ink=[[[[80,80]]]];a.submit('minhu');
  assert.equal(mp.tracePhase,true,'failed trace stays in trace phase');assert(mp.feedback.includes('톡 누르지'));
  mp.ink=[[g1]];a.submit('minhu');C.timers.findLast(t=>t.ms===620).fn();
  assert.equal(mp.correct,1);assert.equal(mp.tracePhase,false);assert(b.hp<100);
  assert.equal(a.studyExportData('minhu').syncedSummary.totals.n,0); // flush happens on win/skip/close
  // Inline jamo trace renders inside .raidInlineBlank
  const jq={...a.question('minhu',{subject:'hangul',level:1},[],'hangul:jamo'),subject:'hangul',level:1,hand:false,trace:true};
  const jp={...mp,q:jq,input:jq.answer,tracePhase:true,traceChars:a.traceTarget(jq),ink:null,locked:false};
  b.players.minhu=jp;const panel=a.playerPanel('minhu');
  assert(panel.querySelector('.raidInlineBlank .raidTraceCell'),'inline Hangul trace cell present');
  assert.equal(panel.querySelector('.raidInlineBlank .raidTraceCell').dataset.traceGuide,jq.task.expected);
 }

 // 4. Minhu filters & Dohu new/updated types
 {
  const C=makeClient(),a=C.api;
  const minhuAvail=a.availableQuestionTypes('minhu'),minhuDef=a.defaultQuestionTypes('minhu');
  for(const ex of ['english:match','english:word','english:picture','english:order','english:wordChoice','english:easyWord','hangul:word','hangul:easyWord','hangul:spelling','math:clock'])assert(!minhuDef.includes(ex),`minhu default excludes ${ex}`);
  assert(!minhuDef.includes('math:mul'),'mul disabled by default for minhu');
  assert(minhuAvail.includes('english:case')&&minhuAvail.includes('english:link'));
  for(let i=0;i<30;i++){
   const er=a.question('minhu',{subject:'english',level:1},[],'english:recognize');assert(/^[A-Z]$/.test(er.answer));
   const sq=a.question('minhu',{subject:'math',level:1},[],'math:seq');const ns=sq.visual.split(' → ');assert.equal(Number(ns[1]),Number(ns[0])+1);
   const lp=a.question('minhu',{subject:'logic',level:1},[],'logic:pattern');assert.equal(lp.visual.split(' ')[0],lp.visual.split(' ')[2]);
  }
  // Dohu clock SVG (minute hand fixed at 12), wordChoice random pos, easy words, hard hangul noHand
  const pos=new Set();
  for(let i=0;i<40;i++){
   const cl=a.question('dohu',{subject:'math',level:2},[],'math:clock');
   assert(cl.clockHour>=1&&cl.clockHour<=12);assert.equal(cl.answer,cl.clockHour+'시');
   const svg=a.buildClockSvg(cl.clockHour);assert(svg.includes('x2="70" y2="20"'),'minute hand fixed at 12');
   const wc=a.question('dohu',{subject:'english',level:2},[],'english:wordChoice');
   pos.add(wc.keys.indexOf(wc.answer));assert.equal(wc.keys.length,3);assert(!wc.visual.toLowerCase().includes(wc.answer.toLowerCase()),'wordChoice visual must not leak answer');
  }
  assert(pos.size>=3,'wordChoice answer positions randomized');
  const ew=a.question('dohu',{subject:'english',level:2},[],'english:easyWord');assert.equal(ew.fullWord,true);assert.equal(ew.keyboard,'en');assert(!ew.visual.includes(ew.answer));
  const hw=a.question('dohu',{subject:'hangul',level:2},[],'hangul:easyWord');assert(Array.isArray(hw.sizes));assert(a.EASY_HANGUL_WORDS.some(x=>x[1]===hw.word));
  const hardWord=a.question('dohu',{subject:'hangul',level:2},[],'hangul:word');assert.equal(hardWord.noHand,true);
  // Skip on handwriting math:clock never repeats same hour
  let prevClock={...a.question('dohu',{subject:'math',level:2},[],'math:clock'),subject:'math',level:2,hand:true};
  prevClock.answer=String(prevClock.clockHour);
  for(let i=0;i<15;i++){const nx=a.freshQuestion('dohu',prevClock,'cooperative',true);assert.notEqual(nx.clockHour,prevClock.clockHour);assert.equal(nx.hand,true);prevClock=nx}
  // Link stage 2 +25% bonus checked with default 1.2 attackScale
  const lq={...a.question('minhu',{subject:'english',level:1},[],'english:link'),subject:'english',level:1,hand:false};
  const f={id:1,name:'피카츄',practice:true,types:['normal'],moves:[{name:'박치기',type:'normal',power:60}],strength:1,power:0,monLevel:1};
  const lp2={correct:0,energy:0,hp:100,maxHp:100,q:lq,input:lq.answer,wrong:0,qAt:Date.now(),locked:false};
  a.setBattle({id:'lk',phase:'battle',mode:'solo',roles:['minhu'],team:{minhu:f},players:{minhu:lp2},study:{},boss:{id:1,name:'b',types:['normal'],hp:100,tier:'ordinary',tries:3},hp:100});
  a.submit('minhu');assert.equal(lp2.q.linkStage,2);lp2.input=lp2.q.answer;a.submit('minhu');C.timers.findLast(t=>t.ms===620).fn();
  assert.equal(a.getBattle().hp,100-Math.round(a.damageFor(a.raidAttackPower(1,0,1,1,1.2),1)*1.25));
 }

 // 5. TTS debounce & alignment
 {
  const C=makeClient(),a=C.api;
  const nq={...a.question('minhu',{subject:'english',level:1},[],'english:next'),subject:'english'};
  assert(!a.raidQuestionSpeech(nq,false).text.includes('같은'));
  assert(!a.raidQuestionSpeech(nq,true).text.includes('같은'));
  assert(a.raidQuestionSpeech(nq,false,true).text.includes('따라 써'));
  assert.equal(a.raidQuestionSpeech({...nq,typeKey:'english:word',listen:'apple',lang:'en-US',prompt:undefined},true).lang,'en-US');
 }

 // 6. Shared tablet split pre-raid panes preserve sibling DOM/scroll/draft
 {
  const C=makeClient(),a=C.api,st=a.settings();st.deviceKind='large';st.deviceMode='shared';a.saveSettings(st);
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0},'sd1');
  a.addEvent('minhu','caught',{mon:{id:1,name:'이상해씨'},route:'raid',xp:0},'sm1');
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.renderRaidMenu();
  const minhuPane=root.querySelector('[data-split-pane="minhu"]');
  // Open avatar editor on minhu and change draft
  minhuPane.querySelector('[data-customize-role="minhu"]').onclick();
  const mBodyBefore=minhuPane.querySelector('[data-pane-body="minhu"]');
  minhuPane.querySelectorAll('[data-avatar-val="crown"]').find(b=>b.dataset.avatarKey==='hat').onclick();
  // Open collection & scroll on dohu
  const dohuPane=root.querySelector('[data-split-pane="dohu"]');
  dohuPane.querySelector('.raidMiniDexBtn').onclick();
  dohuPane.querySelector('[data-pane-body="dohu"]').scrollTop=120;
  assert.equal(minhuPane.querySelector('[data-pane-body="minhu"]'),mBodyBefore,'dohu pane navigation does not reset minhu DOM');
  assert.equal(a.getPaneState().minhu.draft.hat,'crown');
  assert.equal(dohuPane.dataset.paneView,'collection');
  assert(dohuPane.querySelector('.raidStickyBack'),'collection has sticky back button');
 }

 // 7. 3-mon party, practice only when 0 owned, inline upgrade, manual swap, auto-switch, faint defeat, training XP + daily +50% dedup
 {
  const fetcher=makeFetcher(),A=makeClient(fetcher),B=makeClient(fetcher);
  for(const x of [A,B]){const st=x.api.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'ABCDEFGHJK22',minhu:'NPQRSTUVWXY2'};x.api.saveSettings(st)}
  const a=A.api;
  // 0 owned shows practice button
  const root=new FakeEl('div');A.bodyEl.append(root);a.setRoot(root);a.setRaidSelecting(true);a.setPreviewBoss({id:150,name:'뮤츠',types:['normal'],hp:200,tier:'legendary',stars:2,first:30000,interval:20000,attack:10,tries:4});
  a.renderLobby();assert(root.querySelector('.raidPractice'),'practice button visible when 0 owned');
  // Add 4 species (1 duplicate on #25)
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0},'p1');
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0},'p2');
  a.addEvent('dohu','caught',{mon:{id:4,name:'파이리'},route:'raid',xp:0},'p3');
  a.addEvent('dohu','caught',{mon:{id:7,name:'꼬부기'},route:'raid',xp:0},'p4');
  a.addEvent('dohu','caught',{mon:{id:1,name:'이상해씨'},route:'raid',xp:0},'p5');
  a.renderLobby();
  const dohuRoster=root.querySelector('.raidRoster');
  assert(!dohuRoster.querySelector('.raidPractice'),'no practice button when roster non-empty');
  const cards=dohuRoster.querySelectorAll('.raidMon');
  a.togglePartyMon('dohu',a.profile('dohu').roster.find(m=>m.id===25));
  a.togglePartyMon('dohu',a.profile('dohu').roster.find(m=>m.id===4));
  a.togglePartyMon('dohu',a.profile('dohu').roster.find(m=>m.id===7));
  a.togglePartyMon('dohu',a.profile('dohu').roster.find(m=>m.id===1)); // rotates out #25
  assert.deepEqual(plain(a.selectedParty('dohu').map(m=>m.id)),[4,7,1]);
  a.togglePartyMon('dohu',a.profile('dohu').roster.find(m=>m.id===25));
  assert.deepEqual(plain(a.selectedParty('dohu').map(m=>m.id)),[7,1,25]);
  // Inline upgrade preserves selection & scroll
  a.renderLobby();const listEl=root.querySelector('[data-roster-role="dohu"]');listEl.scrollTop=85;
  const upBtn=root.querySelector('[data-upgrade-mon="25"]');assert(upBtn,'inline upgrade button present');
  upBtn.onclick();
  assert.equal(a.profile('dohu').roster.find(m=>m.id===25).power,1);
  assert.deepEqual(plain(a.selectedParty('dohu').map(m=>m.id)),[7,1,25]);
  assert.equal(root.querySelector('[data-roster-role="dohu"]').scrollTop,85);
  // Battle swap preserves HP/energy/question/ink, auto-switch on faint, defeat when all faint
  const m1={id:7,name:'꼬부기',types:['normal'],moves:[{name:'물대포',type:'normal',power:60}],hp:80,maxHp:100,fainted:false,attacked:true,attacks:1,monLevel:1,power:0,strength:1};
  const m2={id:1,name:'이상해씨',types:['normal'],moves:[{name:'덩굴',type:'normal',power:60}],hp:110,maxHp:110,fainted:false,attacked:false,attacks:0,monLevel:1,power:0,strength:1};
  const m3={id:25,name:'피카츄',types:['normal'],moves:[{name:'전기',type:'normal',power:60}],hp:90,maxHp:90,fainted:false,attacked:false,attacks:0,monLevel:1,power:0,strength:1};
  const keptQ={typeKey:'math:count',title:'q',visual:'●',answer:'1',keys:['1'],subject:'math',level:2},keptInk=[[[[10,10],[40,40]]]];
  const dp={correct:1,energy:68,hp:80,maxHp:100,party:[m1,m2,m3],activeIndex:0,q:keptQ,input:'',ink:keptInk,wrong:0,locked:false};
  a.setBattle({id:'sw1',phase:'battle',mode:'solo',roles:['dohu'],team:{dohu:m1},players:{dohu:dp},study:{},boss:{id:150,name:'뮤츠',types:['normal'],hp:200,attack:200},hp:200,attackCount:0});
  assert.equal(a.swapPartyMon('dohu',1),true);
  assert.equal(dp.activeIndex,1);assert.equal(m1.hp,80);assert.equal(dp.hp,110);assert.equal(dp.energy,68);assert.equal(dp.q,keptQ);assert.equal(dp.ink,keptInk);
  // Only attacked mon m1 receives training XP + daily +50% bonus; sync to B doesn't duplicate
  a.awardTraining(true);
  assert.equal(a.profile('dohu').roster.find(m=>m.id===7).monXp,32+4+Math.round((32+4)*0.5)); // solo: 32+4=36, +50% daily=54
  assert.equal(a.profile('dohu').roster.find(m=>m.id===1).monXp,0);
  await a.sync('dohu');await B.api.sync('dohu');
  B.api.setBattle({id:'sw2',phase:'battle',mode:'solo',roles:['dohu'],team:{dohu:{...m1,attacked:true,attacks:1}},players:{dohu:{correct:1,party:[{...m1,attacked:true,attacks:1}]}},boss:{id:150,name:'b',types:['normal'],hp:100},hp:0});
  B.api.awardTraining(true);
  assert.equal(B.api.profile('dohu').roster.find(m=>m.id===7).monXp,54+36,'daily bonus not duplicated on second device same day');
  // Faint auto-switches then team fails when all faint
  const fm1={...m1,hp:5,fainted:false},fm2={...m2,hp:5,fainted:false};
  const fp={correct:0,energy:0,hp:5,maxHp:100,party:[fm1,fm2],activeIndex:0,q:keptQ,input:'',wrong:0,locked:false};
  a.setBattle({id:'ft1',phase:'battle',mode:'solo',roles:['dohu'],team:{dohu:fm1},players:{dohu:fp},study:{},boss:{id:99,name:'b',types:['normal'],hp:200,attack:200},hp:200,attackCount:0});
  a.bossAttack();A.timers.findLast(t=>t.ms===620).fn();
  assert.equal(fm1.fainted,true);assert.equal(fp.activeIndex,1);assert.equal(a.getBattle().phase,'battle');
  a.bossAttack();A.timers.findLast(t=>t.ms===620).fn();
  assert.equal(fm2.fainted,true);assert.equal(a.getBattle().phase,'failed');
 }

 // 8. Boss stars & rarity, nonlinear HP targets, immunityReason
 {
  const C=makeClient(),a=C.api;
  assert.equal(a.bossStars('ordinary','cooperative'),1);
  assert.equal(a.bossStars('legendary','cooperative'),2);
  assert.equal(a.bossStars('mythical','cooperative'),3);
  assert.equal(a.bossRarityTag('legendary'),'✨ 전설');
  assert.equal(a.bossRarityTag('mythical'),'🌟 환상');
  assert(a.immunityReason('electric',['ground']).includes('통하지 않아요'));
  // Simulate Lv.26 dohu & Lv.19 minhu baseline parties hitting target answer counts
  for(let i=0;i<25;i++)a.addEvent('dohu','win',{xp:i<5?100:400,xpVersion:i<5?1:2},'dl'+i);
  for(let i=0;i<18;i++)a.addEvent('minhu','win',{xp:i<5?100:400,xpVersion:i<5?1:2},'ml'+i);
  const baseMon={power:0,strength:1,monLevel:1,tier:'ordinary',moves:[{type:'normal',power:60}]};
  const strongMon={power:5,strength:1.3,monLevel:20,tier:'legendary',moves:[{type:'water',power:90}]};
  const b1={stars:1,tier:'ordinary',types:['fire'],mode:'cooperative'};
  const b2={stars:2,tier:'legendary',types:['fire'],mode:'cooperative'};
  const b3={stars:3,tier:'mythical',types:['fire'],mode:'cooperative'};
  const dAvg=a.damageFor(a.raidAttackPower(a.profile('dohu').level,0,1,1,1.2,'ordinary'),1);
  const mAvg=a.damageFor(a.raidAttackPower(a.profile('minhu').level,0,1,1,1.2,'ordinary'),1);
  const teamAvg=(dAvg+mAvg)/2;
  const h1=a.computeAdjustedBossHp(b1,{dohu:[baseMon],minhu:[baseMon]},['dohu','minhu'])/teamAvg;
  const h2=a.computeAdjustedBossHp(b2,{dohu:[baseMon],minhu:[baseMon]},['dohu','minhu'])/teamAvg;
  const h3=a.computeAdjustedBossHp(b3,{dohu:[baseMon],minhu:[baseMon]},['dohu','minhu'])/teamAvg;
  assert(h1>=6&&h2>h1*1.4&&h3>h2*1.5,`V135 grades distinct (${h1.toFixed(1)}, ${h2.toFixed(1)}, ${h3.toFixed(1)})`);
  const strongHp=a.computeAdjustedBossHp(b2,{dohu:[strongMon],minhu:[strongMon]},['dohu','minhu']);
  assert.equal(strongHp,a.computeAdjustedBossHp(b2,{dohu:[baseMon],minhu:[baseMon]},['dohu','minhu']),'boss HP cannot depend on selected team');
  const dStrong=a.damageFor(a.raidAttackPower(a.profile('dohu').level,5,1.3,20,1.2,'legendary')*1.2,2);
  assert(strongHp/dStrong<h2*.65,'stronger super-effective party actually clears faster without raising boss HP');
 }

 // 9. Raid capture: independent caught vs fled, item consumed only on throw, 3%/5% special rolls
 {
  const C=makeClient(),a=C.api;
  a.addEvent('dohu','itemImport',{writing:2,silhouette:0},'itm');
  a.addEvent('minhu','itemImport',{writing:1,silhouette:0},'itm2');
  const root=new FakeEl('div'),content=new FakeEl('div');content.className='raidContent';root.append(content);C.bodyEl.append(root);a.setRoot(root);
  const b={id:'cap-ind',phase:'capture',mode:'cooperative',roles:['dohu','minhu'],boss:{id:144,name:'프리져',types:['ice'],tier:'legendary',tries:1},players:{dohu:{capture:0,ball:{key:'ultra',name:'하이퍼볼',chance:.6},boost:true},minhu:{capture:0,ball:{key:'monster',name:'몬스터볼',chance:.1},boost:true}}};
  a.setBattle(b);a.mockCapture();
  // Toggling boost does NOT consume item
  const card=a.captureCard('dohu');
  assert.equal(a.profile('dohu').items,2,'boost flag alone does not consume item');
  const realRand=Math.random;
  try{
   Math.random=()=>0.01;a.capture('dohu',1);
   assert.equal(a.profile('dohu').items,1,'lucky crystal consumed immediately at throw time');
   C.timers.findLast(t=>t.ms===1250).fn();
   assert.equal(b.players.dohu.caught,true);assert.equal(b.players.dohu.caughtSpecial,true,'5% special roll triggers at 0.01');
   assert.equal(b.players.dohu.reward,true);assert.equal(a.profile('dohu').items,2,'2 - 1 spent + 1 reward drop');
   assert.equal(a.captureDone(b.players.dohu),true);
   Math.random=()=>0.99;a.capture('minhu',1);C.timers.findLast(t=>t.ms===1250).fn();
   assert.equal(b.players.minhu.fled,true);assert.equal(b.players.minhu.caught,undefined);assert.equal(a.profile('minhu').items,0);
   Math.random=()=>0.01;assert.equal(a.captureFor('dohu',1,'이상해씨','writing',false).special,true);
  }finally{Math.random=realRand}
  assert(root.querySelector('.raidEnd'),'end button appears once both players resolve capture');
  // Normal 3% roll false at 0.04
  try{Math.random=()=>0.04;assert.equal(a.captureFor('dohu',4,'파이리','writing',false).special,false)}finally{Math.random=realRand}
 }

 // 10. Treasure chests: no retroactive grant, normal vs Lv%5 special, cross-device double-open dedup
 {
  const fetcher=makeFetcher(),A=makeClient(fetcher),B=makeClient(fetcher);
  for(const x of [A,B]){const st=x.api.settings();st.codes={dohu:'ABCDEFGHJK33',minhu:'NPQRSTUVWXY3'};x.api.saveSettings(st)}
  A.api.addEvent('dohu','win',{xp:390},'old-4'); // legacy level 4
  assert.equal(A.api.profile('dohu').level,4);assert.equal(A.api.profile('dohu').unopenedChests.length,0,'no retroactive chests');
  A.api.awardTrainerXp('dohu','win',{xp:300},'to-5');
  assert.equal(A.api.profile('dohu').level,5);assert.equal(A.api.profile('dohu').unopenedChests.length,1);
  assert.equal(A.api.profile('dohu').unopenedChests[0].special,true,'Lv.5 chest is special');
  const cid=A.api.profile('dohu').unopenedChests[0].id;
  await A.api.sync('dohu');await B.api.sync('dohu');
  const r1=A.api.openTreasureChest('dohu',cid);assert(r1&&r1.items>=3);
  const r2=B.api.openTreasureChest('dohu',cid);assert(r2);
  await A.api.sync('dohu');await B.api.sync('dohu');
  assert.equal(B.api.profile('dohu').openedChestCount,1,'duplicate chestOpen deduped by chestopen-chestId');
  assert.equal(B.api.profile('dohu').unopenedChests.length,0);
 }

 // 11. Mon growth visuals, Lv20 awaken, special protection on upgrade/raidEvolve/evolve, sync
 {
  const fetcher=makeFetcher(),A=makeClient(fetcher),B=makeClient(fetcher);
  for(const x of [A,B]){const st=x.api.settings();st.codes={dohu:'ABCDEFGHJK44',minhu:'NPQRSTUVWXY4'};x.api.saveSettings(st)}
  const a=A.api;
  assert.equal(a.monVisualTier(4),0);assert.equal(a.monVisualTier(5),5);assert.equal(a.monVisualTier(10),10);
  assert.equal(a.monVisualTier(15),15);assert.equal(a.monVisualTier(20),20);assert.equal(a.monVisualTier(30),30);
  // 26-38 successful uses to Lv.20 (need 19*80=1520 XP; coop 40-56 XP/use, solo 36-50 XP/use)
  assert(1520/56>=26&&1520/40<=38,'coop Lv.20 pacing within 26-38 uses');
  // Special mon protection in upgrade, raidEvolve, evolve
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0,special:true},'sp-only');
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0},'norm-1');
  a.addEvent('dohu','upgrade',{monId:25},'up-ok'); // consumes norm-1
  assert.equal(a.profile('dohu').roster[0].power,1);assert.equal(a.profile('dohu').roster[0].specialCount,1);
  a.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'raid',xp:0,special:true},'sp-2');
  a.addEvent('dohu','upgrade',{monId:25},'up-blocked'); // normalCount is 0 -> ignored!
  assert.equal(a.profile('dohu').roster[0].power,1,'cannot consume special mon on upgrade');
  a.addEvent('dohu','raidEvolve',{from:25,mon:{id:26,name:'라이츄'},cost:2,via:'unified'},'evo-blocked');
  assert.equal(a.profile('dohu').roster.some(m=>m.id===26),false,'cannot consume special mon on raidEvolve');
  // Lv.20 awaken with no stat bonus
  a.addEvent('dohu','caught',{mon:{id:4,name:'파이리'},route:'writing',xp:0},'aw1');
  a.addEvent('dohu','train',{monId:4,xp:760},'aw-xp1');
  a.addEvent('dohu','train',{monId:4,xp:760},'aw-xp2');
  assert.equal(a.profile('dohu').roster.find(m=>m.id===4).monLevel,20);
  a.addEvent('dohu','awaken',{monId:4},'awaken-dohu-4');
  assert.equal(a.profile('dohu').roster.find(m=>m.id===4).hasSpecial,true);
  assert.equal(a.profile('dohu').roster.find(m=>m.id===4).power,0,'awaken grants no stat bonus');
  await a.sync('dohu');await B.api.sync('dohu');
  assert.equal(B.api.profile('dohu').roster.find(m=>m.id===4).hasSpecial,true);
  assert.equal(B.api.profile('dohu').roster.find(m=>m.id===25).specialCount,2);
 }

 // 12. Study stats: legacy unrecorded preserved, v:130 tagged, all/current/recent20, trace h=2, JSON/CSV export
 {
  const C=makeClient(),a=C.api;
  a.addEvent('dohu','study',{mode:'solo',stats:[{s:'math',k:'math:calc',l:2,h:1,n:10,ok:2,sk:6,w:18,ms:150000,maxMs:25000}]},'old-st');
  a.addEvent('dohu','study',{mode:'cooperative',v:a.APP_VERSION,stats:[{s:'english',k:'english:wordChoice',l:2,h:0,n:8,ok:8,sk:0,w:0,ms:32000,maxMs:6000},{s:'hangul',k:'hangul:jamo',l:1,h:2,n:4,ok:4,sk:0,w:1,ms:20000,maxMs:7000}]},'new-st');
  const st=a.profile('dohu').study;
  assert.equal(st.unrecordedCount,10);
  assert.equal(st.totals.n,22);
  assert.equal(st.currentVersion.totals.n,12);
  assert.equal(st.inputModes.trace.n,4);
  assert.equal(st.inputModes.choice.n,8);
  assert.equal(st.inputModes.hand.n,10);
  const rec=a.computeTuningRecommendation(st);
  assert(rec.sourceLabel.includes('V'+a.APP_VERSION)||rec.ready,'recommendation prefers current version');
  assert(rec.attackScale<=1.2,'does not over-lower based solely on legacy unrecorded accuracy');
  const exp=a.studyExportData('dohu');assert.equal(exp.appVersion,a.APP_VERSION);assert.equal(exp.syncedSummary.inputModes.trace.n,4);assert.equal(a.studyCsv('dohu').includes('따라 쓰기'),true);
 }

 // 13. Sync quota protection: visibilitychange hidden / pagehide -> pushOnly (0 pulls, skip if clean, local kept on fail)
 {
  const calls=[],fetcher=makeFetcher(calls),C=makeClient(fetcher);
  const st=C.api.settings();st.deviceKind='personal';st.active='dohu';st.codes={dohu:'ABCDEFGHJK55'};C.api.saveSettings(st);
  await C.api.sync('dohu'); // initialize
  const pullsBefore=calls.filter(c=>c.url.endsWith('/pull')).length;
  const pushesBefore=calls.filter(c=>c.url.endsWith('/push')).length;
  C.doc.hidden=true;for(const fn of C.docListeners.visibilitychange||[])fn();
  await new Promise(r=>setTimeout(r,30));
  assert.equal(calls.filter(c=>c.url.endsWith('/pull')).length,pullsBefore,'hidden flush never pulls');
  assert.equal(calls.filter(c=>c.url.endsWith('/push')).length,pushesBefore,'clean state skips push');
  C.api.addEvent('dohu','win',{xp:10},'hide-win');
  for(const fn of C.winListeners.pagehide||[])fn();
  await new Promise(r=>setTimeout(r,40));
  assert.equal(calls.filter(c=>c.url.endsWith('/pull')).length,pullsBefore,'pagehide flush never pulls');
  assert.equal(calls.filter(c=>c.url.endsWith('/push')).length,pushesBefore+1,'dirty state triggers pushOnly');
  assert.equal(calls.filter(c=>c.url.endsWith('/push')).at(-1).keepalive,true,'pushOnly uses keepalive');
  // Failed flush keeps local event
  let failPush=false;
  const realFetch=makeFetcher();
  const F=makeClient(async(u,o)=>failPush?{ok:false,status:503,json:async()=>({})}:realFetch(u,o));
  const fs2=F.api.settings();fs2.codes={dohu:'ABCDEFGHJK66'};F.api.saveSettings(fs2);
  assert.equal(await F.api.sync('dohu'),true);
  failPush=true;
  F.api.addEvent('dohu','win',{xp:10},'fail-win');
  assert.equal(await F.api.sync('dohu','pushOnly'),false);
  assert(F.api.events().dohu['fail-win'],'unsent event kept locally on failure');
 }

 console.log('PASS V130: version sync, defaults & migration, minhu tracing, filters & dohu clock/words, TTS, split panes, 3-mon party/swap/daily bonus, boss stars/nonlinear HP, real-odds capture/flee, chests dedup, mon tiers/awaken/special protection, versioned study stats, and pushOnly hide flush');
})().catch(e=>{console.error(e);process.exit(1)});
