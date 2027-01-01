const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax + CSS rules
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=129, 'data-layout-version must be >= 129');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart, html.indexOf('</script>', scriptStart)));
for(const sel of ['.raidQuestionSettings','.raidMedal','.raidLevelUp','.raidFeedback_wrong','.raidInlineBlank','.raidAimFan']){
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
      else if(n){if(n.parentNode)n.remove();n.parentNode=this;this.children.push(n)}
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
    get:async u=>{if(u==='move/one')return {name:'fixture',type:{name:'normal'},power:90};if(u==='move/two')return {name:'fixture 2',type:{name:'fire'},power:40};if(u==='species/1')return {is_legendary:true};return {types:[{type:{name:'normal'}}],species:{url:'species/1'},moves:[{move:{url:'move/one'}},{move:{url:'move/two'}}],stats:[{stat:{name:'hp'},base_stat:100}]};},ko:x=>x.name,
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={roleConfig,roleDifficulty,setRoleConfig,settings,saveSettings,validEvent,project,profile,addEvent,sync,defaultQuestionTypes,enabledQuestionTypes,trainerProgress,nextTrainerXp,trainerBenefits,trainerBadges,raidAttackPower,raidHealth,rosterCompare,sortRoster,details,damageFor,effectiveness,answersEqual,awardTrainerXp,capture,raidCaptureBall,raidCaptureMax,raidAimChance,levelUpCard,captureCard,refreshCapture,independentScroll,feedbackNode,renderSettings,openSettings,renderMedals,STUDY_TYPES,parseStrokeSpec,strokesLength,inkCandidates,inkDistance,parseRaidAiCells,recognizeInkWithAI,readInkDetail,undoInkStroke,raidWaitState,anyRaidAiChecking,startAttacks,updateAttackClock,question,freshQuestion,raidQuestionSpeech,playerPanel,renderBattle,submit,skipRaidQuestion,setRoot:v=>{root=v},getRoot:()=>root,getBattle:()=>battle,setBattle:v=>{battle=v},mockCapture:()=>{renderCapture=()=>{}}};window.FamilyRaid={deviceMode'
  );
  const ballCode=html.slice(html.indexOf('const CATCH_BALLS='),html.indexOf('const CATCH_PROGRESS_KEY='));
  vm.runInContext(jamoCode+'\n'+ballCode+'\n'+html.match(/function boostedCatchChance\([^\n]+/)[0]+'\nconst CATCH_ITEM_CAP=.95,CATCH_ITEM_BOOST=.20;\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers,intervals};
}

(async()=>{
 const C=makeClient(),a=C.api,plain=x=>JSON.parse(JSON.stringify(x));
 // Parent types: exact whitelist, independent child fields, old records still valid.
 a.setRoleConfig('dohu',{subject:'logic',questionTypes:['logic:pattern']});
 a.setRoleConfig('minhu',{subject:'math',questionTypes:['math:seq']});
 for(let i=0;i<80;i++){
  const q=a.freshQuestion('minhu',null,'cooperative');
  assert.equal(q.typeKey,'math:seq');const ns=q.visual.split(' → ');assert.equal(Number(ns[1]),Number(ns[0])+1);assert.equal(Number(ns[2]),Number(ns[1])+1);assert.equal(Number(q.answer),Number(ns[2])+1);assert.equal(ns[3],'□');
  assert.equal(a.freshQuestion('dohu',null,'solo').typeKey,'logic:pattern');
 }
 assert(!a.validEvent({id:'bad',at:1,kind:'raidConfig',config:{questionTypes:[]}}));
 assert(!a.validEvent({id:'bad',at:1,kind:'raidConfig',config:{questionTypes:['bogus']}}));
 a.setRoleConfig('minhu',{subject:'english',questionTypes:a.defaultQuestionTypes('minhu').filter(k=>k.startsWith('english:'))});
 assert(!a.defaultQuestionTypes('minhu').includes('english:match'));
 for(let i=0;i<40;i++){const q=a.freshQuestion('minhu',null,'cooperative');assert(!['english:match','english:word'].includes(q.typeKey));assert.equal(q.hand,false);assert(q.keys.includes(q.answer));if(q.typeKey==='english:next')assert(a.raidQuestionSpeech(q,false).text.includes('다음'))}
 // All generated choice questions have a valid option; upper/lower case is respected.
 for(const type of Object.keys(a.STUDY_TYPES))for(const role of ['minhu','dohu'])for(let i=0;i<15;i++){const q=a.question(role,{subject:type.split(':')[0],level:role==='dohu'?2:1},[],type);assert(q.answer);if(q.choiceOnly){assert(q.keys.includes(q.answer),type);assert.equal(new Set(q.keys).size,q.keys.length);assert(a.raidQuestionSpeech(q,false).text)}}
 assert(!a.answersEqual({answer:'A',caseSensitive:true},'a'));
 // Curve: legacy levels are grandfathered, merged new events use slower XP; no added migration event.
 assert.deepEqual(plain(a.trainerProgress(450,0)),{level:5,xpPart:50,xpNeeded:320});
 assert.deepEqual(plain(a.trainerProgress(450,270)),{level:6,xpPart:0,xpNeeded:400});
 assert(a.nextTrainerXp(20)>a.nextTrainerXp(10));
 for(const l of [5,10,15,20,25,30])assert(a.trainerBadges(l).some(b=>b.level===l));
 assert(a.raidAttackPower(5,0,1,1,1,'legendary')>a.raidAttackPower(5,0,1,1,1,'ordinary')*1.4);
 assert(a.raidAttackPower(5,0,1,5,1,'ordinary')>a.raidAttackPower(5,0,1,1,1,'ordinary'));
 assert(a.raidHealth(5,60,5,'ordinary')>a.raidHealth(5,60,1,'ordinary'));
 const detail=await a.details({id:1,power:0,monLevel:1},{types:['grass']});assert.equal(detail.moves[0].type,'fire');assert.equal(detail.tier,'legendary');
 const simulated=[{dataset:{affinity:'1',monLevel:'50',rosterId:'1'}},{dataset:{affinity:'2',monLevel:'5',rosterId:'2'}},{dataset:{affinity:'4',monLevel:'1',rosterId:'3'}},{dataset:{affinity:'2',monLevel:'10',rosterId:'4'}}];assert.deepEqual(simulated.sort(a.rosterCompare).map(e=>e.dataset.rosterId),['3','4','2','1']);
 // Linked first stage never attacks; second contributes 25% more damage.
 const q={...a.question('minhu',{subject:'english',level:1},[],'english:link'),subject:'english',level:1,hand:false};
 const fixture={id:1,name:'fixture',practice:true,types:['normal'],moves:[{name:'공격',type:'normal',power:60}],strength:1,power:0,monLevel:1};
 const player={correct:0,energy:0,hp:100,maxHp:100,q,input:q.answer,wrong:0,qAt:Date.now(),locked:false};
 const battle={id:'link-battle',phase:'battle',mode:'solo',roles:['minhu'],team:{minhu:fixture},players:{minhu:player},study:{},boss:{id:1,name:'fixture',types:['normal'],hp:100,tier:'ordinary',tries:3},hp:100};
 a.setBattle(battle);a.submit('minhu');assert.equal(battle.hp,100);assert.equal(player.correct,0);assert.equal(player.q.linkStage,2);assert.equal(player.q.answer,q.word[0].toUpperCase());assert(a.raidQuestionSpeech(player.q,false).text.includes('첫 알파벳'));
 player.input=player.q.answer;a.submit('minhu');C.timers.findLast(t=>t.ms===620).fn();assert.equal(player.correct,1);assert.equal(battle.hp,100-Math.round(a.damageFor(a.raidAttackPower(1,0,1,1,1.2),1)*1.25));
 // Inline canvas in the actual missing jamo slot, separate from other child's state.
 const mk=role=>({...player,input:'',correct:0,locked:false,ink:null,inkHistory:[],q:{...a.question(role,{subject:'hangul',level:1},[],'hangul:jamo'),subject:'hangul',hand:true,level:1}});
 const co={...battle,id:'hand-battle',mode:'cooperative',roles:['dohu','minhu'],team:{dohu:fixture,minhu:fixture},players:{dohu:mk('dohu'),minhu:mk('minhu')}};
 a.setBattle(co);const m=a.playerPanel('minhu'),d=a.playerPanel('dohu');const inSlot=m.querySelector('.raidInlineBlank');assert(inSlot.querySelector('.raidInkCell'));assert.equal(m.querySelectorAll('.raidInkPad').length,1);
 const mc=inSlot.querySelector('.raidInkCell'),dc=d.querySelector('.raidInkCell'),e=(pointerId,x=12)=>({pointerId,clientX:x,clientY:14,preventDefault(){}});mc.onpointerdown(e(1));dc.onpointerdown(e(2));mc.onpointermove(e(1,24));dc.onpointermove(e(2,26));mc.onpointerup(e(1));dc.onpointerup(e(2));assert.equal(co.players.minhu.ink[0][0].length,2);assert.equal(co.players.dohu.ink[0][0].length,2);
 assert(a.feedbackNode('다시 해 볼까요?').classList.contains('raidFeedback_wrong'));assert(a.feedbackNode('정답!').classList.contains('raidFeedback_success'));
 // Actual shared capture math, item use only on a non-guaranteed throw, distinct ball/role.
 a.addEvent('minhu','caught',{mon:{id:2,name:'fixture'},route:'writing',xp:450,reward:true},'legacy-caught');
 a.setBattle({...battle,id:'capture-battle',mode:'cooperative',roles:['dohu','minhu'],phase:'capture',players:{dohu:{capture:0},minhu:{capture:0,ball:{key:'great',name:'슈퍼볼',chance:.20},boost:true}},boss:{id:3,name:'fixture',tier:'legendary',tries:1}});
 const p=a.getBattle().players.minhu;
 assert.equal(+a.raidCaptureMax('minhu',p).toFixed(2),.45);assert(a.raidAimChance(.45,1)>a.raidAimChance(.45,0));
 assert.equal(a.profile('minhu').items,1);a.mockCapture();const realRandom=Math.random;Math.random=()=>0.99;try{a.capture('minhu',1);assert.equal(a.profile('minhu').items,0,'last throw consumes boost item');C.timers.findLast(t=>t.ms===1250).fn();assert.equal(p.fled,true);assert(!p.caught);assert(!a.profile('minhu').roster.some(m=>m.id===3))}finally{Math.random=realRandom}
 const winCap={...battle,id:'capture-win-battle',mode:'cooperative',roles:['dohu','minhu'],phase:'capture',players:{dohu:{capture:0},minhu:{capture:0,ball:{key:'great',name:'슈퍼볼',chance:.20},boost:false}},boss:{id:3,name:'fixture',tier:'legendary',tries:1}};
 a.setBattle(winCap);const wp=a.getBattle().players.minhu;Math.random=()=>0.01;try{a.capture('minhu',1);C.timers.findLast(t=>t.ms===1250).fn();assert(wp.caught);assert(a.profile('minhu').roster.some(m=>m.id===3));assert.equal(a.profile('minhu').level,5)}finally{Math.random=realRandom}

 // A non-final throw consumes exactly one decision, regardless of outcome; the reward is at most one.
 const beforeItems=a.profile('minhu').items;
 const paid={...battle,id:'item-throw',mode:'cooperative',roles:['dohu','minhu'],phase:'capture',players:{dohu:{capture:0},minhu:{capture:0,ball:{key:'monster',name:'몬스터볼',chance:.1},boost:true}},boss:{id:4,name:'fixture',tier:'legendary',tries:3}};
 a.setBattle(paid);a.capture('minhu',0);assert.equal(a.profile('minhu').items,beforeItems-1);a.capture('minhu',0);assert.equal(a.profile('minhu').items,beforeItems-1);C.timers.findLast(t=>t.ms===1250).fn();
 a.addEvent('dohu','win',{xp:390},'old-level');
 const lvlBattle={...battle,players:{dohu:{capture:0}},roles:['dohu'],mode:'solo'};a.setBattle(lvlBattle);
 a.awardTrainerXp('dohu','win',{xp:300},'new-level');
 assert.equal(a.profile('dohu').level,5);const banner=a.levelUpCard('dohu',lvlBattle.players.dohu);assert(banner.textContent.includes('행운 훈장'));assert(banner.textContent.includes('포획 확률 +5%p'));
 // Encrypt round trip of new type settings as a single event, preserve existing profile records.
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
 const kv=new Map(),env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
 const fetcher=async(url,opts)=>worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env);
 const A=makeClient(fetcher).api,B=makeClient(fetcher).api;for(const x of [A,B]){const s=x.settings();s.codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};x.saveSettings(s)}
 A.setRoleConfig('dohu',{questionTypes:['logic:pattern'],subject:'logic'});A.setRoleConfig('minhu',{questionTypes:['english:link'],subject:'english'});
 A.addEvent('dohu','caught',{mon:{id:1,name:'fixture'},route:'writing',xp:400},'prior');A.addEvent('dohu','win',{xp:320,xpVersion:2},'new');
 await A.sync('dohu');await A.sync('minhu');await B.sync('dohu');await B.sync('minhu');
 assert.deepEqual(plain(B.roleConfig('dohu').questionTypes),['logic:pattern']);assert.deepEqual(plain(B.roleConfig('minhu').questionTypes),['english:link']);assert.equal(B.profile('dohu').level,6);assert.equal(B.profile('dohu').roster.length,1);
 console.log('PASS V129: remote enabled type lists, simpler sequences, visual choices, linked question damage bonus, XP migration and medals, tier strength, move affinity sorting, independent inline ink, capture chances and preserved records');
})().catch(e=>{console.error(e);process.exit(1)});
