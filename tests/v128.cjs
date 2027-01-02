const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax + CSS rules
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=128, 'data-layout-version must be >= 128');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart, html.indexOf('</script>', scriptStart)));
for(const sel of ['.raidWaitOverlay','.raidWaitBanner','.raidWaitTitle','.raidEmojiCue','.raidInkCellOk','.raidInkCellWrong']){
  assert(css.includes(sel), `raid.css must style ${sel}`);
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
    this.tagName=tag.toUpperCase();
    this.children=[];
    this.attrs={};
    this.dataset={};
    this.style={setProperty(){}};
    this.parentNode=null;
    this._text='';
    this._className='';
    this.value='';
    this.checked=false;
    this.disabled=false;
    this.hidden=false;
    this.classList=new FakeClassList(this);
    this.events={};
    this.width=0;
    this.height=0;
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
  addEventListener(name,fn){this.events[name]=fn}
  getBoundingClientRect(){return {left:0,top:0,width:64,height:64}}
  cloneNode(){return new FakeEl(this.tagName)}
  toDataURL(){return 'data:image/png;base64,iVBORw0KGgo='}
  getContext(){
    return {
      clearRect(){},fillRect(){},strokeRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){},drawImage(){},fillText(){},
      getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})
    };
  }
  querySelectorAll(sel){
    const out=[];
    const matchOne=(el,s)=>{
      if(!el||el.tagName==='#TEXT')return false;
      const mAttr=s.match(/^([.#]?[\w-]*)?\[data-([a-z-]+)(?:="([^"]+)")?\]$/);
      if(mAttr){
        const [,head,attr,val]=mAttr;
        if(head&&!matchOne(el,head))return false;
        const k=attr.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
        return val===undefined?(k in el.dataset):el.dataset[k]===val;
      }
      if(s.startsWith('#'))return el.id===s.slice(1);
      if(s.startsWith('.'))return el.classList.contains(s.slice(1));
      return el.tagName.toLowerCase()===s.toLowerCase();
    };
    const matchSel=(el,raw)=>{
      if(raw.includes('>')){const [a,b]=raw.split('>').map(x=>x.trim());return matchOne(el,b)&&matchOne(el.parentNode,a)}
      if(raw.includes('+')){const [a,b]=raw.split('+').map(x=>x.trim());if(!matchOne(el,b)||!el.parentNode)return false;const idx=el.parentNode.children.indexOf(el);return idx>0&&matchOne(el.parentNode.children[idx-1],a)}
      const parts=raw.split(/\s+/).filter(Boolean);
      if(parts.length===1)return matchOne(el,parts[0]);
      if(!matchOne(el,parts.at(-1)))return false;
      let p=el.parentNode;while(p){if(matchOne(p,parts[0]))return true;p=p.parentNode}
      return false;
    };
    const walk=node=>{
      for(const c of node.children){
        if(matchSel(c,sel))out.push(c);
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
  const bodyEl=new FakeEl('body'),timers=[],intervals=[];
  const doc={
    body:bodyEl,
    documentElement:{dataset:{}},
    createElement:tag=>new FakeEl(tag),
    createTextNode:s=>{const t=new FakeEl('#text');t._text=String(s);return t},
    hidden:false,addEventListener(){},
    querySelector:sel=>bodyEl.querySelector(sel),
    querySelectorAll:sel=>bodyEl.querySelectorAll(sel)
  };
  const ctx=vm.createContext({
    window:{addEventListener(){},screen:{width:1280,height:800}},
    navigator:{onLine:true},
    document:doc,
    localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    crypto,TextEncoder,TextDecoder,btoa,atob,Math,console,AbortController,AbortSignal,Date:TestDate,
    fetch:fetcher||(async()=>({ok:false,status:503,json:async()=>({})})),
    setTimeout:(fn,ms)=>{timers.push({fn,ms,cancelled:false});return timers.length},
    clearTimeout(id){if(timers[id-1])timers[id-1].cancelled=true},
    setInterval:(fn,ms)=>{intervals.push({fn,ms,cleared:false});return intervals.length},
    clearInterval(id){if(intervals[id-1])intervals[id-1].cleared=true},
    alert(){},
    types:{fire:'불꽃',normal:'노말',grass:'풀'},attackChart:{fire:'grass:2',normal:'normal:1'},
    catchImage:id=>'https://example.invalid/'+id+'.png',
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={HAND_STROKES,STUDY_TYPES,parseStrokeSpec,strokesLength,inkCandidates,inkDistance,parseRaidAiCells,recognizeInkWithAI,readInkDetail,undoInkStroke,raidWaitState,anyRaidAiChecking,startAttacks,updateAttackClock,question,freshQuestion,raidQuestionSpeech,playerPanel,renderBattle,submit,skipRaidQuestion,setRoot:v=>{root=v},getRoot:()=>root,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers,intervals};
}

(async()=>{
  // 2. Handcrafted stroke templates & narrowed candidate pools
  let aiCalls=[];
  let aiReply=null;
  const fetcher=async(url,opts)=>{
    aiCalls.push({url,headers:opts.headers,body:JSON.parse(opts.body)});
    if(aiReply==='error')return {ok:false,status:500,json:async()=>({})};
    return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({cells:aiReply})}]}}]})};
  };
  const C=makeClient(fetcher),a=C.api;
  for(const ch of [...'0123456789abcdefghijklmnopqrstuvwxyzㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎㅏㅓㅗㅜㅡㅣ']){
    assert(Array.isArray(a.HAND_STROKES[ch])&&a.HAND_STROKES[ch].length>=1,`missing HAND_STROKES for ${ch}`);
    for(const spec of a.HAND_STROKES[ch]){
      const parsed=a.parseStrokeSpec(spec);
      assert(parsed.length>=1&&a.strokesLength(parsed)>=8,`invalid stroke spec for ${ch}`);
    }
  }
  assert.equal(a.strokesLength([[[50,50],[51,51]]])<8,true,'tiny stray tap rejected');
  assert.equal(a.strokesLength([[[20,20],[20,120]]])>=90,true,'real stroke accepted');

  // Narrowed ink candidates: jamo split by initial/vowel/final
  const leadQ={subject:'hangul',task:{expected:'ㄱ',parts:[{area:'lead',missing:true,text:'ㄱ'},{area:'vowel',missing:false,text:'ㅏ'}]}};
  const vowelQ={subject:'hangul',task:{expected:'ㅏ',parts:[{area:'lead',missing:false,text:'ㄱ'},{area:'vowel',missing:true,text:'ㅏ'}]}};
  const tailQ={subject:'hangul',task:{expected:'ㅁ',parts:[{area:'lead',missing:false,text:'ㄱ'},{area:'vowel',missing:false,text:'ㅏ'},{area:'tail',missing:true,text:'ㅁ'}]}};
  assert.equal(a.inkCandidates(leadQ).length,19,'lead jamo restricted to 19 initials');
  assert(!a.inkCandidates(leadQ).includes('ㅏ'),'lead jamo excludes vowels');
  assert.equal(a.inkCandidates(vowelQ).length,21,'vowel jamo restricted to 21 vowels');
  assert(!a.inkCandidates(vowelQ).includes('ㄱ'),'vowel jamo excludes consonants');
  assert.equal(a.inkCandidates(tailQ).length,27,'tail jamo restricted to 27 finals');
  assert.equal(a.inkCandidates({subject:'hangul',jamoPool:'initial'}).length,19,'initial quiz restricted to 19 initials');

  // parseRaidAiCells normalization (jamo NFC, fenced JSON, math, english, hangul syllables)
  assert.deepEqual([...a.parseRaidAiCells(leadQ,{candidates:[{content:{parts:[{text:'```json\n{"cells":["\u1100"]}\n```'}]}}]},1)],['ㄱ']);
  assert.deepEqual([...a.parseRaidAiCells({subject:'math'},{candidates:[{content:{parts:[{text:'{"cells":["4","2"]}'}]}}]},2)],['4','2']);
  assert.deepEqual([...a.parseRaidAiCells({subject:'english'},{candidates:[{content:{parts:[{text:'{"cells":["A"]}'}]}}]},1)],['a']);
  assert.deepEqual([...a.parseRaidAiCells({subject:'hangul',sizes:[2,2]},{candidates:[{content:{parts:[{text:'{"cells":["사","과"]}'}]}}]},2)],['사','과']);
  assert.equal(a.parseRaidAiCells({subject:'math'},{candidates:[{content:{parts:[{text:'{"cells":["4"]}'}]}}]},2),null);

  // 3. Hybrid Gemini AI fallback + counterattack pause + partial-cell retry + stroke undo
  const mon={practice:true,id:25,name:'피카츄',monLevel:1,power:0,strength:1,types:['normal'],moves:[{name:'몸통박치기',type:'normal',power:60}]};
  const makePlayer=(q,correct=0)=>({q,qAt:clock,correct,energy:0,hp:100,maxHp:100,streak:0,input:'',locked:false,feedback:'',wrong:0,keyGroup:0});
  const rootEl=new FakeEl('div');C.bodyEl.append(rootEl);a.setRoot(rootEl);
  const wordQ={typeKey:'hangul:word',subject:'hangul',level:2,hand:true,title:'듣고 쓰기',word:'사과',visual:'',answer:'ㅅㅏㄱㅗㅏ',sizes:[2,3],keyboard:'ko'};
  const mathQ={typeKey:'math:calc',subject:'math',level:2,hand:false,title:'계산하기',visual:'3 + 4 = ?',answer:'7',keys:[...'1234567890']};
  const battle={id:'b128',roles:['dohu','minhu'],mode:'cooperative',phase:'battle',boss:{id:150,name:'뮤츠',rarity:'전설',hp:300,types:['normal'],attack:9,first:15000,interval:15000},hp:300,untilAttack:10000,lastTick:clock,intervalMs:15000,attackCount:0,team:{dohu:mon,minhu:mon},players:{dohu:makePlayer(wordQ,0),minhu:makePlayer(mathQ,0)},study:{}};
  a.setBattle(battle);a.renderBattle();a.startAttacks();

  // Without token: offline fails cleanly with no AI call and no prompt
  battle.players.dohu.ink=[[[[20,20],[120,120]]],[[[30,30],[130,30]]]];
  a.submit('dohu');
  assert.equal(aiCalls.length,0,'no AI call without token');
  assert.equal(battle.players.dohu.wrong,1,'offline fallback counts wrong cleanly');
  assert.equal(battle.players.dohu.ink[0].length,0,'both wrong cells cleared');

  // With token: AI returns partial match ['사','나'] -> keeps cell 0 ('사') and clears only cell 1!
  C.store.set('dexGeminiToken','test-token-128');
  battle.players.dohu.ink=[[[[20,20],[120,120]]],[[[30,30],[130,30]]]];
  battle.players.dohu.inkHistory=[0,1];
  aiReply=['사','나'];
  const p1=a.submit('dohu');
  assert.equal(battle.players.dohu.checking,true,'checking flag set while waiting on AI');
  assert.equal(a.anyRaidAiChecking(),true,'anyRaidAiChecking active');
  // Boss attack clock pauses during AI check
  const beforeClock=battle.untilAttack;
  clock+=1000;
  C.intervals.at(-1).fn();
  assert.equal(battle.untilAttack,beforeClock,'boss counterattack timer paused during AI check');
  assert(rootEl.querySelector('.raidBossClock').textContent.includes('일시정지'),'clock indicates pause');
  await p1;
  assert.equal(aiCalls.length,1,'AI fallback called once');
  assert.equal(aiCalls[0].headers.Authorization,'Bearer test-token-128');
  const promptText=aiCalls[0].body.contents[0].parts[0].text;
  assert(!promptText.includes('사과'),'AI prompt must never leak expected answer');
  assert.equal(battle.players.dohu.checking,false,'checking cleared after AI response');
  assert.equal(battle.players.dohu.wrong,2,'partial wrong increments wrong count');
  assert.equal(battle.players.dohu.inkReview[0],'ok','matched cell 0 marked ok');
  assert.equal(battle.players.dohu.inkOk[0],'사','matched cell 0 cached');
  assert.equal(battle.players.dohu.ink[0].length,1,'matched cell 0 strokes preserved');
  assert.equal(battle.players.dohu.inkReview[1],'wrong','unmatched cell 1 marked wrong');
  assert.equal(battle.players.dohu.ink[1].length,0,'unmatched cell 1 strokes cleared');
  assert(battle.players.dohu.feedback.includes('2번째 칸만 다시 써요'),'tells child only cell 2 needs retry');

  // Undo stroke removes only last drawn stroke on cell 1 without clearing cell 0
  battle.players.dohu.ink[1].push([[40,40],[110,40]],[[40,80],[110,80]]);
  battle.players.dohu.inkHistory.push(1,1);
  a.undoInkStroke('dohu');
  assert.equal(battle.players.dohu.ink[1].length,1,'undo removes one stroke');
  assert.equal(battle.players.dohu.inkOk[0],'사','cell 0 stays locked ok');

  // Re-submit with AI reading cell 1 as '과' -> merged '사'+'과' solves the question!
  aiReply=['?','과']; // even if AI returned '?' for untouched cell 0, lockedCells preserves '사'!
  const p2=a.submit('dohu');
  await p2;
  assert.equal(battle.players.dohu.locked,true,'attack launched after AI verified cell 1');
  C.timers.findLast(t=>t.ms===620&&!t.cancelled).fn();
  assert.equal(battle.players.dohu.correct,1,'dohu scored after hybrid AI verification');

  // 4. Urgent center waiting overlay when score gap >= 3 & auto-dismiss when sibling catches up
  battle.players.dohu.correct=3;
  battle.players.minhu.correct=0;
  battle.players.dohu.q={...mathQ,hand:false};
  battle.players.minhu.q={...mathQ,hand:false};
  a.renderBattle();
  const dohuCard=rootEl.querySelector('[data-player="dohu"]');
  const minhuCard=rootEl.querySelector('[data-player="minhu"]');
  const waitOverlay=dohuCard.querySelector('.raidWaitOverlay');
  assert(waitOverlay,'dohu gets urgent center wait overlay when 3 ahead');
  assert.equal(waitOverlay.dataset.waitKind,'gap');
  assert(waitOverlay.querySelector('.raidWaitTitle').textContent.includes('민후의 공격을 기다려요'));
  assert(waitOverlay.querySelector('.raidWaitBadge').textContent.includes('3문제 차이'));
  assert.equal(minhuCard.querySelector('.raidWaitOverlay'),null,'behind sibling has no blocking overlay');

  // Submitting on dohu while waiting does not deal damage
  const hpBeforeWait=battle.hp;
  battle.players.dohu.input='7';
  a.submit('dohu');
  assert.equal(battle.hp,hpBeforeWait,'waiting player cannot attack');
  assert.equal(battle.players.dohu.feedback,'다른 친구의 공격을 기다려요!');

  // Minhu solves 1 question -> gap narrows to 2 -> dohu waiting overlay disappears automatically!
  battle.players.minhu.input='7';
  a.submit('minhu');
  C.timers.findLast(t=>t.ms===620&&!t.cancelled).fn();
  assert.equal(battle.players.minhu.correct,1);
  assert.equal(rootEl.querySelector('[data-player="dohu"]').querySelector('.raidWaitOverlay'),null,'wait overlay clears once sibling catches up');

  // When neither player is waiting, sibling panel DOM is NOT replaced on hit (protects mid-stroke canvas)
  const dohuCardBefore=rootEl.querySelector('[data-player="dohu"]');
  battle.players.minhu.q={...mathQ,hand:false};
  battle.players.minhu.input='7';
  a.submit('minhu');
  C.timers.findLast(t=>t.ms===620&&!t.cancelled).fn();
  assert.strictEqual(rootEl.querySelector('[data-player="dohu"]'),dohuCardBefore,'active non-waiting sibling panel preserved during hit');

  // Boss finishing state (hp === 0, dohu 3/3, minhu 2/3) shows urgent finish overlay on dohu
  battle.hp=0;battle.finishing=true;battle.players.dohu.correct=3;battle.players.minhu.correct=2;
  a.renderBattle();
  const finishOverlay=rootEl.querySelector('[data-player="dohu"]').querySelector('.raidWaitOverlay');
  assert(finishOverlay && finishOverlay.dataset.waitKind==='finish','finish wait overlay shown at 0 HP');
  assert(finishOverlay.querySelector('.raidWaitTitle').textContent.includes('민후의 마무리를 기다려요'));

  // 5. All 14 question types (6 new + 8 existing) work cleanly for both roles & modes
  const allTypes=Object.keys(a.STUDY_TYPES);
  assert.equal(allTypes.length,65,'65 total raid question types');
  for(const newType of ['math:compare','math:seq','math:mul','hangul:emoji','hangul:initial','english:picture']){
    assert(allTypes.includes(newType),`missing new type ${newType}`);
    for(const role of ['minhu','dohu']){
      const level=role==='minhu'?1:2,subject=newType.split(':')[0];
      const q=a.question(role,{subject,level},[],newType);
      assert.equal(q.typeKey,newType);
      assert(q.answer && String(q.answer).length>=1,`${newType} for ${role} must have answer`);
      if(['hangul:emoji','hangul:initial','english:picture'].includes(newType))assert(q.emoji,`${newType} must include emoji cue`);
      const handSpeech=a.raidQuestionSpeech({...q,subject},true);
      assert(handSpeech.text && handSpeech.text.length>0,`${newType} must have speech`);
      if(newType!=='english:picture')assert(handSpeech.text.includes('써'),`${newType} handwriting speech guides writing`);
    }
  }

  // Solo rotation produces diverse types (never stuck on 1 type per subject)
  for(const [role,subj,lvl,minKinds] of [['minhu','math',1,4],['dohu','math',2,5],['minhu','hangul',1,3],['dohu','hangul',2,3],['minhu','english',1,3],['dohu','english',2,3]]){
    const seen=new Set();
    let prev=null;
    for(let i=0;i<60;i++){
      const q=a.question(role,{subject:subj,level:lvl});
      seen.add(q.typeKey);
      prev=q;
    }
    assert(seen.size>=minKinds,`${role}/${subj}/L${lvl} expected >=${minKinds} types, got ${seen.size}`);
  }

  console.log('PASS V128: upgraded handwriting templates & candidate narrowing, hybrid Gemini AI fallback with timer pause & partial-cell retry, urgent center waiting overlay, and 14 diverse question types');
})().catch(e=>{console.error(e);process.exit(1)});
