const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=127, 'data-layout-version must be >= 127');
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
    this.events={};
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
  getContext(){return {clearRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){}}}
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
  const bodyEl=new FakeEl('body'),spoken=[];
  const synth={speaking:false,pending:false,cancels:0,speak(u){spoken.push(u)},cancel(){this.cancels++;this.speaking=this.pending=false}};
  class Utterance{constructor(text){this.text=text}}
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
    window:{speechSynthesis:synth,addEventListener:(event,fn)=>{listeners[event]=fn},screen:{width:1280,height:800}},SpeechSynthesisUtterance:Utterance,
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
    'window.test={parentMode,raidRoles,activeRole,settingsButtonLabel,settings,saveSettings,roleDifficulty,roleTuning,setRoleConfig,configUpdates,counterScaleFor,addEvent,profile,sync,autoSyncRoles,readSyncMeta,credentials,nextPullDelay,open,close,openSettings,renderSettings,renderStudyStats,question,freshQuestion,submit,skipRaidQuestion,say,stopRaidSpeech,raidQuestionSpeech,playerPanel,flushStudy,readStudyLog,computeTuningRecommendation,studyExportData,studyCsv,raidAttackPower,STUDY_TYPES,validEvent,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers,intervals,listeners,docListeners,synth,spoken};
}

(()=>{
 const C=makeClient(),a=C.api,{synth,spoken}=C,types=Object.keys(a.STUDY_TYPES);
 const signature=q=>q.word?'word:'+q.word:q.title+':'+q.visual+':'+q.answer;
 const config=a.settings();config.difficulty={dohu:{subject:'mixed',level:2},minhu:{subject:'mixed',level:1}};a.saveSettings(config);
 // All eight exact categories can be regenerated even where the current
 // remote/local configuration would ordinarily choose a different type.
 for(const role of ['dohu','minhu'])for(const type of types){
  const subject=type.split(':')[0],level=type==='math:count'?1:2;
  let prior={...a.question(role,{subject,level},[],type),subject,level,hand:true};
  for(let i=0;i<12;i++){
   const next=a.freshQuestion(role,prior,'cooperative',true);
   assert.equal(next.typeKey,type);assert.equal(next.subject,subject);assert.equal(next.level,level);assert.equal(next.hand,!next.choiceOnly&&!next.noHand);
   assert.notEqual(signature(next),signature(prior),'skip must generate a different question');
   prior=next;
  }
  const solo=a.freshQuestion(role,prior,'solo',true);
  assert.equal(solo.typeKey,type);assert.equal(solo.hand,false,'solo remains keypad only');
 }
 // Correct speech matches the actual input method, preserving English word
 // pronunciation and the existing keyed prompts.
 const match={...a.question('minhu',{subject:'english',level:1},[],'english:match'),subject:'english',level:1,hand:true};
 assert(a.raidQuestionSpeech(match,false).text.includes('찾아요'));
 assert(a.raidQuestionSpeech(match,true).text.includes('소문자를 써'));
 assert(!a.raidQuestionSpeech(match,true).text.includes('찾아요'));
 for(const type of ['math:count','math:calc','math:blank','hangul:jamo']){
  const q={...a.question('minhu',{subject:type.split(':')[0],level:1},[],type),subject:type.split(':')[0]};
  assert(a.raidQuestionSpeech(q,true).text.includes('써'),type+' handwriting guidance');
 }
 const word={...a.question('dohu',{subject:'english',level:2},[],'english:word'),subject:'english'};
 assert.equal(a.raidQuestionSpeech(word,true).lang,'en-US');assert.equal(a.raidQuestionSpeech(word,true).text,word.word);

 const mon={id:1,name:'fixture',monLevel:1,power:0,strength:1,types:['normal'],moves:[{name:'공격',type:'normal',power:60}]};
 const player=q=>({q,qAt:clock,correct:0,energy:0,hp:100,maxHp:100,streak:0,input:'',locked:false,feedback:'',wrong:0,keyGroup:0});
 const battle={id:'fixture',roles:['dohu','minhu'],mode:'cooperative',phase:'battle',players:{dohu:player({ ...word,level:2,hand:false}),minhu:player(match)},team:{dohu:mon,minhu:mon},study:{},boss:{hp:100,types:['normal'],attack:5},hp:100};
 a.setBattle(battle);
 const minhuPanel=a.playerPanel('minhu'),dohuPanel=a.playerPanel('dohu');
 assert(minhuPanel.querySelector('.raidInkPad'));
 const tap=b=>b.events.pointerup({preventDefault(){}});
 const listen=minhuPanel.querySelector('.raidListen'),other=dohuPanel.querySelector('.raidListen');
 // A real rendered listening button ignores repeat taps synchronously, even
 // before the platform sets speaking/pending. Both children share one speaker.
 for(let i=0;i<20;i++)tap(listen);
 tap(other);
 assert.equal(spoken.length,1);assert(spoken[0].text.includes('소문자를 써'));
 synth.speaking=true;tap(listen);assert.equal(spoken.length,1);
 synth.speaking=false;spoken[0].onend();tap(listen);assert.equal(spoken.length,2);
 spoken[1].onerror();tap(other);assert.equal(spoken.length,3);
 // Skipping the other lane does not cancel the current speaker.
 const oldMatch=battle.players.minhu.q,oldDohu=battle.players.dohu.q;
 battle.players.minhu.input='x';battle.players.minhu.wrong=2;
 tap(minhuPanel.querySelector('.raidSkip'));
 assert.equal(synth.cancels,0);assert.equal(battle.players.minhu.q.typeKey,oldMatch.typeKey);
 assert.notEqual(signature(battle.players.minhu.q),signature(oldMatch));
 assert.equal(battle.players.minhu.q.hand,true);assert.equal(battle.players.minhu.input,'');assert.equal(battle.players.minhu.wrong,0);
 assert.equal(a.readStudyLog('minhu').at(-1).skipped,true);
 assert.equal(a.readStudyLog('minhu').at(-1).k,'english:match');
 tap(dohuPanel.querySelector('.raidSkip'));assert.equal(synth.cancels,1);
 assert.equal(battle.players.dohu.q.typeKey,oldDohu.typeKey);
 // Old playback completion/cancellation events cannot unlock a new utterance.
 const fresh=a.playerPanel('minhu').querySelector('.raidListen');tap(fresh);
 assert.equal(spoken.length,4);spoken[2].onend();tap(fresh);assert.equal(spoken.length,4);
 spoken[3].onend();
 // A stale button from the skipped question cannot play its old prompt.
 tap(listen);assert.equal(spoken.length,4);
 // Engine speech outside the raid is not queued over.
 synth.pending=true;tap(fresh);assert.equal(spoken.length,4);synth.pending=false;
 // Android fallback releases a stale token only when the engine is idle.
 tap(fresh);assert.equal(spoken.length,5);
 const watchdog=C.timers.findLast(t=>t.ms===10000&&!t.cancelled);watchdog.fn();
 tap(fresh);assert.equal(spoken.length,6);spoken[5].onend();

 // Three wrong answers use the same-type skip path; telemetry still counts it.
 const p=battle.players.minhu;p.q={...match,hand:false};p.wrong=2;p.input='!';p.qAt=clock;
 a.submit('minhu');
 assert.equal(p.q.typeKey,'english:match');assert.equal(p.q.hand,false);assert.equal(p.wrong,0);
 const log=a.readStudyLog('minhu').at(-1);assert(log.autoSkip&&log.skipped&&log.w===3);
 // Correct answer rotation is untouched: only skip forces the category.
 const ordinary=a.freshQuestion('minhu',p.q,'solo');
 assert.equal(ordinary.hand,false);
 console.log('PASS V127: eight exact question types, different same-type replacements, difficulty/input continuity, skip telemetry, actual listening button debounce, shared speaker, cancellation/error recovery, and input-aware speech');
})()
