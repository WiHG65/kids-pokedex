const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const {FakeEl,plain}=require('./v131.cjs');
const aiAnalysis=require('../js/ai-analysis.js');

const html=fs.readFileSync('index.html','utf8');
const source=fs.readFileSync('raid.js','utf8');
const css=fs.readFileSync('raid.css','utf8');
const curriculumMd=fs.readFileSync('CURRICULUM.md','utf8');
const prepareMjs=fs.readFileSync('mobile/prepare.mjs','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version, cache consistency, shared docs, and mobile packaging
const currentVersion=Number(html.match(/data-layout-version="(\d+)"/)?.[1]);
assert(currentVersion>=134,'data-layout-version must be at least 134');
assert(html.includes('href="raid.css?v='+currentVersion+'"'),'raid.css cache version mismatch');
assert(html.includes('src="raid.js?v='+currentVersion+'"'),'raid.js cache version mismatch');
assert(prepareMjs.includes('ai-analysis.js'),'mobile/prepare.mjs must bundle js/ai-analysis.js');
for(const word of ['누리과정','8개','18단계','3-1','4-3','directTrace','choiceTrace','copyModel','hintWrite','freeWrite','wordWrite','math:shape','social:emotion','art:mix']){
 assert(curriculumMd.includes(word),`CURRICULUM.md missing ${word}`);
}
for(const sel of ['.raidLastPlay','.raidCopyModelBadge','.raidWriteHintBadge','.raidAiBtn','.raidAiModalBackdrop','.raidAiCard_up','.raidAiCard_down','.raidAiCard_keep','.raidAiDetailPanel','.raidAiFooter']){
 assert(css.includes(sel),`raid.css missing ${sel}`);
}

let clock=new Date('2027-01-02T06:32:00Z').getTime(); // KST 2027-01-02 15:32
class TestDate extends Date{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}}

function makeV134Client({fetcher=null,store=new Map(),aiToken='',attachAi=true}={}){
 const bodyEl=new FakeEl('body'),headEl=new FakeEl('head'),timers=[],intervals=[],spoken=[],alerts=[];
 const synth={speaking:false,pending:false,cancels:0,cancel(){this.cancels++;this.speaking=false},speak(u){spoken.push(u)}};
 const doc={body:bodyEl,head:headEl,documentElement:{dataset:{}},createElement:tag=>new FakeEl(tag),createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},hidden:false,addEventListener(){},querySelector:sel=>bodyEl.querySelector(sel),querySelectorAll:sel=>bodyEl.querySelectorAll(sel)};
 const win={addEventListener(){},screen:{width:1280,height:800},speechSynthesis:synth};
 if(attachAi)win.PokedexAiAnalysis=aiAnalysis;
 function SpeechSynthesisUtterance(text){this.text=text;this.lang='';this.onend=null;this.onerror=null}
 if(aiToken)store.set('dexGeminiToken',aiToken);
 const storage={get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const ctx=vm.createContext({
  window:win,navigator:{onLine:true},document:doc,SpeechSynthesisUtterance,localStorage:storage,
  crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortController,AbortSignal,Date:TestDate,
  confirm:()=>true,alert:m=>alerts.push(m),
  fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
  setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},
  clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},
  setInterval:(fn,ms)=>{intervals.push({fn,ms,cleared:false});return intervals.length},
  clearInterval(id){if(intervals[id-1])intervals[id-1].cleared=true},
  types:{electric:'전기',ground:'땅',fire:'불꽃',water:'물',grass:'풀',normal:'노말',psychic:'에스퍼',dragon:'드래곤'},
  attackChart:{electric:'ground:0 water:2',fire:'grass:2 water:0.5',water:'fire:2 ground:2 grass:0.5',grass:'water:2 ground:2 fire:0.5',psychic:'psychic:0.5',normal:'normal:1'},
  catchImage:id=>'https://example.invalid/'+id+'.png',
  get:async()=>({}),ko:x=>x.name||'',getCatchCollection:()=>[],getCatchItems:()=>0,
  getCatchEvolutionChoices:async()=>[],openLegacyBackupSettings(){}
 });
 const instrumented=source.replace(
  'window.FamilyRaid={deviceMode',
  'window.test={APP_VERSION,SUBJECT_NAMES,QUESTION_CATALOG,STUDY_TYPES,LEGACY_TYPE_ALIASES,V134_NEW_TYPES,MINHU_EXCLUDED_TYPES,CURRICULUM_STAGES,HAND_STROKES,UPPER_HAND_STROKES,kstParts,formatKstDateTime,normalizeTypeKey,lastPlayTimestamp,roleConfig,effectiveTypeConfig,setRoleConfig,settings,saveSettings,validEvent,validConfigPatch,defaultQuestionTypes,enabledQuestionTypes,availableQuestionTypes,question,previewQuestion,freshQuestion,raidQuestionSpeech,maybeAutoSpeak,traceTarget,evaluateTrace,answersEqual,parseStrokeSpec,recordStudyAttempt,flushStudy,recommendTypeStage,studyExportData,studyCsv,addEvent,events,profile,project,renderSettings,openAiAnalysisModal,triggerDailyAiAnalysis,buildAiAnalysisContext,playerPanel,submit,finalizeSubmit,skipRaidQuestion,sync,close,handwritingPad,floatHit,clearFxArtifacts,getFxTimerCount:()=>fxTimers.size,getRoot:()=>root,setRoot:v=>{root=v},getBattle:()=>battle,setBattle:v=>{battle=v},setParentUnlocked:v=>{parentUnlocked=v}};window.FamilyRaid={deviceMode'
 );
 const ballCode=html.slice(html.indexOf('const CATCH_BALLS='),html.indexOf('const CATCH_PROGRESS_KEY='));
 vm.runInContext(jamoCode+'\n'+ballCode+'\n'+html.match(/function boostedCatchChance\([^\n]+/)[0]+'\nconst CATCH_ITEM_CAP=.95,CATCH_ITEM_BOOST=.20;\n'+instrumented,ctx);
 return {api:ctx.window.test,bodyEl,doc,store,storage,timers,spoken,alerts};
}

(async()=>{
 aiAnalysis._resetInFlightForTest();

 // 2. 8 domains, 65 types fuzz across stages + skip non-repetition + preview parity
 {
  const C=makeV134Client(),a=C.api;
  assert.equal(a.APP_VERSION,currentVersion);
  assert.deepEqual(Object.keys(a.SUBJECT_NAMES),['math','hangul','english','logic','nature','safety','social','art']);
  const keys=Object.keys(a.QUESTION_CATALOG);
  assert.equal(keys.length,65,'must have 65 types across 8 domains');
  assert.equal(a.V134_NEW_TYPES.size,12,'12 new V134 question types');
  const stageIds=a.CURRICULUM_STAGES.map(s=>s.id);
  assert.equal(stageIds.length,18);
  for(const k of keys){
   const spec=a.QUESTION_CATALOG[k];
   const minIdx=stageIds.indexOf(spec.minStage),maxIdx=stageIds.indexOf(spec.maxStage);
   const testStages=[...new Set([spec.minStage,stageIds[Math.floor((minIdx+maxIdx)/2)],spec.maxStage])];
   for(const st of testStages){
    for(const role of ['minhu','dohu']){
     const q=a.previewQuestion(k,st,role);
     assert(q && q.typeKey===k,`preview failed for ${k}@${st}`);
     assert(q.answer!==undefined&&String(q.answer).length>=1,`missing answer for ${k}@${st}`);
     if(q.choiceOnly){
      assert(Array.isArray(q.keys)&&q.keys.length>=2,`missing keys for ${k}@${st}`);
      assert.equal(new Set(q.keys.map(String)).size,q.keys.length,`duplicate options for ${k}@${st}`);
      assert(q.keys.map(String).includes(String(q.answer)),`answer not in keys for ${k}@${st}`);
     }
     if(q.typeKey==='english:wordChoice')assert(!String(q.visual||'').toLowerCase().includes(String(q.answer).toLowerCase()));
     if(q.typeKey==='english:easyWord')assert(!String(q.visual||'').toLowerCase().includes(String(q.answer).toLowerCase()));
    }
   }
  }
  // Skip non-repetition on all 12 new V134 types
  for(const nk of a.V134_NEW_TYPES){
   a.setRoleConfig('dohu',{stage:'5-1',questionTypes:[nk]});
   let prev=a.freshQuestion('dohu',null,'cooperative');
   for(let i=0;i<6;i++){
    const next=a.freshQuestion('dohu',prev,'cooperative',true);
    assert.equal(next.typeKey,nk);
    const sig=x=>x.svgSig||x.title+':'+x.visual+':'+x.answer;
    assert.notEqual(sig(next),sig(prev),`skip repeated same question for ${nk}`);
    prev=next;
   }
  }
  console.log('  OK: 8 domains / 65 types fuzz & skip stability');
 }

 // 3. Legacy life:* alias lossless migration (config, overrides, study stats, recommend, export)
 {
  const C=makeV134Client(),a=C.api;
  a.addEvent('dohu','raidConfig',{at:100,config:{subject:'life',questionTypes:['life:season','life:traffic'],typeOverrides:{'life:season':{stage:'6-1',weight:150}}},configVersion:133},'leg-cfg');
  const cfg=a.roleConfig('dohu');
  assert.equal(cfg.subject,'nature','legacy life subject maps to nature');
  assert(cfg.questionTypes.includes('nature:season')&&cfg.questionTypes.includes('safety:traffic'),'legacy life:* questionTypes preserved under new keys');
  assert.equal(cfg.typeOverrides['nature:season'].stage,'6-1');
  assert.equal(cfg.typeOverrides['nature:season'].weight,150);
  // Pre-V134 list auto-enables new V134 types inside defaultRange without dropping explicit picks
  assert(cfg.questionTypes.includes('art:mix')||cfg.questionTypes.includes('social:emotion'),'V134 new types auto-enabled for pre-V134 saved lists');
  assert.equal(a.effectiveTypeConfig('dohu','life:season',cfg).stage,'6-1');
  // Legacy study event with s:'life' and k:'life:season'
  a.addEvent('dohu','study',{mode:'cooperative',v:131,stats:[{s:'life',k:'life:season',l:2,st:'5-1',h:0,n:20,ok:19,sk:0,w:1,re:0,eu:0,ms:100000,maxMs:7000}]},'leg-study');
  const p=a.profile('dohu');
  assert.equal(p.study.subjects.nature.n,20,'legacy life:season study stats counted under nature');
  assert.equal(a.recommendTypeStage('dohu','nature:season','5-1',p.study).status,'up');
  assert.equal(a.studyExportData('dohu').syncedSummary.subjects.nature.n,20);
  console.log('  OK: legacy life:* alias lossless compatibility');
 }

 // 4. Minhu 6-stage Hangul/English writing ladder + lenient evaluateTrace + inputMode override
 {
  const C=makeV134Client(),a=C.api;
  // Lenient trace accepts slightly imperfect child stroke, still blocks tap/small/off-guide
  assert.equal(a.evaluateTrace([[[80,80]]],'1').ok,false,'tap rejected');
  assert.equal(a.evaluateTrace([[[80,80],[86,86]]],'1').ok,false,'tiny scribble rejected');
  assert.equal(a.evaluateTrace([[[10,10],[10,150]]],'O').ok,false,'off-guide rejected');
  const g1=a.parseStrokeSpec(a.HAND_STROKES['1'][0])[0].map(([x,y])=>[x*1.6+12,y*1.6]);
  assert.equal(a.evaluateTrace([g1],'1').ok,true,'slightly shifted child stroke accepted');
  const gA=a.parseStrokeSpec(a.UPPER_HAND_STROKES['A'][0]).map(s=>s.map(([x,y])=>[x*1.6,y*1.6]));
  assert.equal(a.evaluateTrace(gA,'A').ok,true,'uppercase A trace accepted');

  // 3-1: NEVER unguided hand=true on Minhu Hangul/English; always directTrace when writing triggers
  a.setRoleConfig('minhu',{stage:'3-1',handRatio:100,traceRatio:100,questionTypes:['hangul:jamo','english:recognize','english:link','english:case']});
  for(let i=0;i<30;i++){
   const q=a.freshQuestion('minhu',null,'cooperative');
   if(q.typeKey==='hangul:jamo'||q.typeKey==='english:recognize'){
    assert.equal(q.hand,false,`Minhu 3-1 ${q.typeKey} must never use unguided blank writing`);
    assert.equal(q.directTrace,true,`Minhu 3-1 ${q.typeKey} must use directTrace`);
    assert.equal(q.writeMode,'directTrace');
    if(q.subject==='english')assert(/^[A-Z]$/.test(q.answer),'Minhu English trace must be uppercase');
   }
   if(q.typeKey==='english:link'){
    assert.equal(q.hand,false,'english:link stage 1 must stay choice-only');
    assert.equal(q.directTrace,false,'english:link must pick word first before tracing');
   }
  }
  assert(a.MINHU_EXCLUDED_TYPES.includes('english:match'),'lowercase match excluded for Minhu default');

  // 3-2 choiceTrace, 3-3 copyModel, 4-1 hintWrite (no answer leak), 4-2 freeWrite, 4-3 wordWrite
  const checkLadderStage=(stage,typeKey,expectedMode)=>{
   a.setRoleConfig('minhu',{stage,questionTypes:[typeKey],typeOverrides:{[typeKey]:{inputMode:'guided'}}});
   const q=a.freshQuestion('minhu',null,'cooperative');
   assert.equal(q.writeMode,expectedMode,`${stage} ${typeKey} should yield ${expectedMode}, got ${q.writeMode}`);
   if(expectedMode==='copyModel'){assert(q.copyModel&&q.copyModel.length>=1);assert(a.raidQuestionSpeech(q,true).text.includes('예시'))}
   if(expectedMode==='hintWrite'){
    assert(q.writeHint&&q.writeHint.length>0);
    if(q.subject==='english')assert(!q.writeHint.includes(q.answer),'4-1 hint must not leak answer');
   }
   if(q.hand&&q.subject==='english'){assert.equal(q.caseSensitive,false,'English hand answers match recognizer lowercase output');assert.equal(a.answersEqual(q,q.answer.toLowerCase()),true)}
   return q;
  };
  checkLadderStage('3-2','english:recognize','choiceTrace');
  const qCopy=checkLadderStage('3-3','english:recognize','copyModel');
  checkLadderStage('4-1','english:picture','hintWrite');
  checkLadderStage('4-2','english:picture','freeWrite');
  checkLadderStage('4-3','hangul:easyWord','wordWrite');

  // UI renders directTrace inline Hangul cell, copyModel badge, and logs h:2 on submit/skip
  a.setRoleConfig('minhu',{stage:'3-1',questionTypes:['hangul:jamo'],typeOverrides:{'hangul:jamo':{inputMode:'guided'}}});
  const qDirect=a.freshQuestion('minhu',null,'cooperative');
  const mp={correct:0,energy:0,hp:100,maxHp:100,q:qDirect,input:'',wrong:0,qAt:Date.now(),locked:false,party:[{id:1,name:'피카츄',types:['normal'],moves:[{name:'공격',type:'normal',power:60}],strength:1,power:0,monLevel:1,hp:100,maxHp:100}],activeIndex:0};
  const b={id:'v134-dt',phase:'battle',mode:'cooperative',roles:['dohu','minhu'],team:{minhu:mp.party[0]},players:{dohu:{...mp,q:a.previewQuestion('math:count','5-1','dohu'),correct:0,party:[...mp.party]},minhu:mp},study:{},boss:{id:4,name:'파이리',types:['normal'],hp:200,tier:'ordinary',tries:3},hp:200};
  a.setBattle(b);
  const pDirect=a.playerPanel('minhu');
  assert(pDirect.querySelector('.raidInlineBlank .raidTraceCell'),'3-1 directTrace renders inline Hangul gray guide cell');
  assert.equal(a.raidQuestionSpeech(qDirect,false,true).text,'회색 글자를 천천히 따라 써 보세요.');
  // Bad tap stays in directTrace without incrementing wrong count
  mp.ink=[[[[80,80]]]];a.submit('minhu');
  assert.equal(mp.wrong,0,'failed directTrace does not count as wrong');
  // Valid trace solves and logs h:2
  const ch=qDirect.task.expected;
  const gCh=a.parseStrokeSpec((a.HAND_STROKES[ch]||['25,25 75,75'])[0]).map(s=>s.map(([x,y])=>[x*1.6,y*1.6]));
  mp.ink=[gCh];a.submit('minhu');
  C.timers.findLast(t=>t.ms===620).fn();
  assert.equal(mp.correct,1,'directTrace solved attack');
  a.flushStudy(b);
  const stEvent=Object.values(a.events().minhu).find(e=>e.kind==='study');
  assert(stEvent.stats.some(s=>s.h===2),'directTrace logged with h:2');

  // 3-3 copyModel badge renders in playerPanel
  mp.q=qCopy;mp.ink=null;mp.tracePhase=false;mp.tracePassed=false;
  const pCopy=a.playerPanel('minhu');
  assert(pCopy.querySelector('.raidCopyModelBadge'),'3-3 copyModel badge rendered');

  // inputMode 'choice' override disables hand/trace even with 100% ratios
  a.setRoleConfig('dohu',{stage:'5-1',handRatio:100,traceRatio:100,questionTypes:['math:calc'],typeOverrides:{'math:calc':{inputMode:'choice'}}});
  const qChoice=a.freshQuestion('dohu',null,'cooperative');
  assert.equal(qChoice.hand,false);assert.equal(qChoice.trace,false);
  console.log('  OK: Minhu 6-stage writing ladder, lenient trace, and inputMode override');
 }

 // 5. Parent page KST last-played timestamp (strict real play events, 0 extra fetches)
 {
  let fetches=0;
  const C=makeV134Client({fetcher:async()=>{fetches++;return {ok:false,status:503,json:async()=>({})}}}),a=C.api;
  const st=a.settings();st.deviceKind='large';st.deviceMode='shared';a.saveSettings(st);
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
  a.renderSettings();
  assert.equal(root.querySelector('[data-parent-last-play="dohu"]').textContent,'도후 · 플레이 기록 없음');
  assert.equal(root.querySelector('[data-parent-last-play="minhu"]').textContent,'민후 · 플레이 기록 없음');
  // Non-play events (raidConfig, avatar, general caught) must NOT update last play time
  a.addEvent('dohu','raidConfig',{at:new Date('2027-01-02T05:00:00Z').getTime(),config:{handRatio:35},configVersion:134},'np-cfg');
  a.addEvent('dohu','caught',{at:new Date('2027-01-02T05:30:00Z').getTime(),mon:{id:25,name:'피카츄'},route:'writing',xp:10},'np-gen');
  assert.equal(a.lastPlayTimestamp('dohu'),0,'non-raid/non-study events ignored for lastPlayedAt');
  // Real play event: 2027-01-02T06:32:00Z === KST 01/02 15:32
  a.addEvent('dohu','study',{at:new Date('2027-01-02T06:32:00Z').getTime(),mode:'solo',v:134,stats:[{s:'math',k:'math:calc',l:2,st:'5-1',h:0,n:1,ok:1,sk:0,w:0,re:0,eu:0,ms:5000,maxMs:5000}]},'pl-study');
  a.addEvent('minhu','caught',{at:new Date('2027-01-02T05:21:00Z').getTime(),mon:{id:1,name:'이상해씨'},route:'raid',xp:20},'pl-raid');
  a.renderSettings();
  assert.equal(root.querySelector('[data-parent-last-play="dohu"]').textContent,'도후 · 01/02 15:32');
  assert.equal(root.querySelector('[data-parent-last-play="minhu"]').textContent,'민후 · 01/02 14:21');
  assert.equal(fetches,0,'last-played display causes zero server fetches');
  // Verify V133 invariant: content.lastChild is still 돌아가기 button
  const content=root.querySelector('.raidContent');
  assert(content.lastChild.textContent.includes('돌아가기'),'V133 돌아가기 footer invariant preserved');
  console.log('  OK: KST last-played timestamp (0 extra fetches)');
 }

 // 6. Gemini AI daily learning analysis: anonymization, defer, 1 combined call, cache, guards, modal 3 buttons
 {
  aiAnalysis._resetInFlightForTest();
  let apiCalls=0,lastBody=null;
  const mockFetcher=async(url,opts)=>{
   apiCalls++;lastBody=opts.body;
   // Deliberately try to sneak illegal ±3 stage jump, downgrade on recog errors, and <20 sample change
   return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({
    learners:{
     learner_A:{
      summary:'도후 수학 강세, 한글 인식 오류 확인 필요',
      recommendedHandRatio:30,recommendedTraceRatio:0,
      typeRecommendations:[
       {typeKey:'math:calc',action:'up',recommendedStage:'7-3',recommendedWeight:150,reason:'정답률 높음'},
       {typeKey:'hangul:jamo',action:'down',recommendedStage:'4-1',recommendedWeight:100,reason:'오답 많음'},
       {typeKey:'math:clock',action:'up',recommendedStage:'5-2',recommendedWeight:100,reason:'표본 부족'}
      ]
     },
     learner_B:{
      summary:'민후 선택형 안정',
      recommendedHandRatio:25,recommendedTraceRatio:20,
      typeRecommendations:[
       {typeKey:'math:count',action:'down',recommendedStage:'3-1',recommendedWeight:100,reason:'표본 부족'}
      ]
     }
    }
   })}]}}]})};
  };
  const C=makeV134Client({fetcher:mockFetcher,aiToken:'SECRET_TEST_TOKEN_DO_NOT_LEAK'});
  const a=C.api;
  const st=a.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'CODE12345678',minhu:'CODE87654321'};a.saveSettings(st);

  // Defer when zero records today
  const deferred=await aiAnalysis.runDailyAnalysis(a.buildAiAnalysisContext(),{nowMs:clock});
  assert.equal(deferred.status,'deferred');
  assert.equal(apiCalls,0,'no API call when zero today records');

  // Seed today V131+ stats: math:calc 20 ok fast (up), hangul:jamo 20 w/ recog errors (guard -> keep), math:clock 5 (<20 -> hold)
  a.addEvent('dohu','study',{at:clock,mode:'cooperative',v:134,stats:[
   {s:'math',k:'math:calc',l:2,st:'5-1',h:0,n:20,ok:19,sk:0,w:1,re:0,eu:0,ms:90000,maxMs:6000},
   {s:'hangul',k:'hangul:jamo',l:2,st:'5-1',h:1,n:20,ok:10,sk:0,w:12,re:10,eu:0,ms:200000,maxMs:14000},
   {s:'math',k:'math:clock',l:2,st:'5-1',h:0,n:5,ok:5,sk:0,w:0,re:0,eu:0,ms:20000,maxMs:5000}
  ]},'ai-dohu-1');
  a.addEvent('minhu','study',{at:clock,mode:'cooperative',v:134,stats:[
   {s:'math',k:'math:count',l:1,st:'3-1',h:0,n:6,ok:3,sk:0,w:3,re:0,eu:0,ms:40000,maxMs:9000}
  ]},'ai-minhu-1');

  // Anonymization check
  const built=aiAnalysis.buildAiAnalysisPayload(a.buildAiAnalysisContext(),clock);
  const rawPayload=JSON.stringify(built.payload);
  for(const secret of ['도후','민후','2021','2023','CODE12345678','SECRET_TEST_TOKEN_DO_NOT_LEAK','data:image']){
   assert(!rawPayload.includes(secret),`AI payload leaked ${secret}`);
  }
  assert(built.payload.learners.learner_A && built.payload.learners.learner_B);

  // In-flight dedup: two simultaneous calls trigger ONLY 1 API request
  const [r1,r2]=await Promise.all([
   aiAnalysis.runDailyAnalysis(a.buildAiAnalysisContext(),{nowMs:clock}),
   aiAnalysis.runDailyAnalysis(a.buildAiAnalysisContext(),{nowMs:clock})
  ]);
  assert.equal(apiCalls,1,'combined single Gemini request with in-flight dedup');
  assert.equal(r1.status,'ok');
  assert.equal(r2.status,'ok');

  // Guard checks on validated response
  const dohuRecs=r1.analysis.learners.dohu.typeRecommendations;
  assert.equal(dohuRecs.find(x=>x.typeKey==='math:calc').recommendedStage,'5-2','±1 step clamp applied');
  assert.equal(dohuRecs.find(x=>x.typeKey==='hangul:jamo').action,'keep','recognition error blocked downgrade');
  assert.equal(dohuRecs.find(x=>x.typeKey==='math:clock').action,'hold','<20 valid samples forced hold');
  assert.equal(r1.analysis.learners.minhu.recommendedHandRatio,0,'Minhu 3-1 handRatio clamped to 0');
  assert.equal(a.roleConfig('dohu').stage,'5-1','AI analysis never auto-applies');

  // Modal renders on root (NOT content), button reopens cached result with 0 extra API calls
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
  a.renderSettings();
  await a.triggerDailyAiAnalysis({manual:true,nowMs:clock});
  assert.equal(apiCalls,1,'reopening same day uses cache with 0 extra API calls');
  const modal=root.querySelector('.raidAiModalBackdrop');
  assert(modal,'AI modal mounted on root');
  assert(root.querySelector('.raidContent').lastChild.textContent.includes('돌아가기'),'AI modal does not break V133 content.lastChild');
  assert(modal.querySelector('.raidAiCard_up') && modal.querySelector('.raidAiCard_keep'),'color-coded up/keep cards present');

  // "나중에 보기" changes nothing
  modal.querySelector('[data-ai-dismiss="1"]').onclick();
  assert.equal(root.querySelector('.raidAiModalBackdrop'),null);
  assert.equal(a.effectiveTypeConfig('dohu','math:calc').stage,'5-1');

  // "상세 조정" toggles panel and "선택한 변경만 적용" batches into 1 event
  a.openAiAnalysisModal(r1.analysis);
  const m2=root.querySelector('.raidAiModalBackdrop');
  m2.querySelector('[data-ai-detail-toggle="1"]').onclick();
  assert.equal(m2.querySelector('[data-ai-detail-panel="1"]').hidden,false);
  const stSel=m2.querySelector('[data-ai-stage="dohu:math:calc"]');
  stSel.value='5-3';stSel.onchange();
  const evBefore=Object.keys(a.events().dohu).filter(k=>a.events().dohu[k].kind==='raidConfig').length;
  m2.querySelector('[data-ai-apply-selected="1"]').onclick();
  const evAfter=Object.keys(a.events().dohu).filter(k=>a.events().dohu[k].kind==='raidConfig').length;
  assert.equal(evAfter,evBefore+1,'AI approval batches into 1 raidConfig event per child');
  assert.equal(a.effectiveTypeConfig('dohu','math:calc').stage,'5-3');
  assert.equal(a.roleConfig('dohu').handRatio,30);

  // "추천 변경 적용" on error-graceful client does not crash
  aiAnalysis._resetInFlightForTest();
  const errC=makeV134Client({fetcher:async()=>({ok:false,status:500,json:async()=>({})}),aiToken:'T'});
  errC.api.addEvent('dohu','study',{at:clock,mode:'solo',v:134,stats:[{s:'math',k:'math:calc',l:2,st:'5-1',h:0,n:1,ok:1,sk:0,w:0,re:0,eu:0,ms:5000,maxMs:5000}]},'err-st');
  const errRes=await aiAnalysis.runDailyAnalysis(errC.api.buildAiAnalysisContext(),{nowMs:clock});
  assert.equal(errRes.status,'error','API error handled gracefully');
  assert(errC.api.roleConfig('dohu').stage==='5-1');
  console.log('  OK: Gemini AI daily analysis, guards, dedup, cache, and 3-button approval modal');
 }

 // 7. Optimization invariants: lazy accordions, FX cleanup on close(), O(1) handwritingPad pointermove
 {
  const C=makeV134Client(),a=C.api;
  const st=a.settings();st.deviceKind='large';st.deviceMode='shared';a.saveSettings(st);
  const root=new FakeEl('div');C.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
  a.renderSettings();
  assert.equal(root.querySelectorAll('.raidTypeDetailCard').length,0,'collapsed accordions mount 0 detail cards');
  const accs=root.querySelectorAll('.raidSubjectAccordion');
  assert.equal(accs.length,16,'8 domain accordions × 2 children');
  const dohuMath=accs.find(el=>el.dataset.subjectAccordion==='dohu:math');
  dohuMath.open=true;dohuMath.ontoggle();
  const mathCards=dohuMath.querySelectorAll('.raidTypeDetailCard');
  assert(mathCards.length>=10,'opening math accordion lazily populates math detail cards');
  // Toggling a checkbox inside math must preserve enabled types from unopened accordions
  const beforeCount=a.roleConfig('dohu').questionTypes.length;
  const firstCk=dohuMath.querySelector('input');
  firstCk.checked=false;firstCk.onchange();
  const afterTypes=a.roleConfig('dohu').questionTypes;
  assert.equal(afterTypes.length,beforeCount-1,'unopened accordion types preserved when toggling 1 checkbox');
  assert(afterTypes.includes('art:color')||afterTypes.includes('hangul:jamo'),'other domain types intact');
  assert(dohuMath.querySelector('summary').textContent.includes('개 사용 중'),'summary count updated');

  // Direct localStorage mutation invalidates snapshot cache cleanly
  C.store.set('familyRaidEventsV1:dohu:direct1',JSON.stringify({id:'direct1',at:clock+5000,kind:'study',mode:'solo',v:134,stats:[{s:'math',k:'math:calc',l:2,st:'5-1',h:0,n:1,ok:1,sk:0,w:0,re:0,eu:0,ms:3000,maxMs:3000}]}));
  assert.equal(a.lastPlayTimestamp('dohu'),clock+5000,'direct localStorage write invalidates cache immediately');

  // FX cleanup on close()
  const fxTarget=new FakeEl('img');fxTarget.isConnected=true;fxTarget.getBoundingClientRect=()=>({left:10,top:10,width:40,height:40});
  root.append(fxTarget);
  a.floatHit(fxTarget,'#ff0','-10');
  assert(a.getFxTimerCount()>0,'floatHit registers tracked FX timer');
  assert(root.querySelectorAll('.raidImpact').length===1,'raidImpact node appended');
  a.close();
  assert.equal(a.getFxTimerCount(),0,'close() clears all FX timers');
  assert.equal(root.querySelectorAll('.raidImpact').length,0,'close() removes orphan raidImpact nodes');

  // O(1) incremental canvas pointermove
  let drawOps=0;
  const origGetCtx=FakeEl.prototype.getContext;
  FakeEl.prototype.getContext=()=>({clearRect(){drawOps+=10},fillRect(){},strokeRect(){},beginPath(){},arc(){drawOps++},fill(){drawOps++},moveTo(){},lineTo(){drawOps++},stroke(){drawOps++},save(){},restore(){},fillText(){drawOps+=5}});
  try{
   const pad=a.handwritingPad('dohu',{q:{subject:'english',answer:'A'},ink:null,inkReview:null,inkOk:null,inkHistory:[],locked:false},['A']);
   const c=pad.querySelector('canvas');
   drawOps=0;
   c.onpointerdown({pointerId:1,clientX:20,clientY:20,preventDefault(){}});
   for(let i=1;i<=50;i++)c.onpointermove({pointerId:1,clientX:20+i,clientY:20+(i%10),preventDefault(){}});
   c.onlostpointercapture({pointerId:1,preventDefault(){}});
   assert(drawOps<=160,`expected O(1) draw ops for 50 moves, got ${drawOps}`);
  }finally{FakeEl.prototype.getContext=origGetCtx}
  console.log('  OK: lazy accordions, cache invalidation, FX cleanup, and O(1) canvas pointermove');
 }

 console.log('PASS V134: 8 domains/65 types, life:* alias preservation, Minhu 6-stage writing ladder & lenient trace, KST last-played timestamp, Gemini AI daily analysis modal, and runtime optimizations.');
})().catch(e=>{console.error(e);process.exit(1)});
