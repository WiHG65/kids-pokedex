const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=121, 'data-layout-version must be >= 121');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart, html.indexOf('</script>', scriptStart)));

// 2. CSS invariants for V121 card height preservation & vertical scrolling
assert(css.includes('.familyRaid.raidSelectionScreen .raidRosterGrid{grid-template-rows:minmax(0,1fr)}'), 'selection roster grid must define minmax(0,1fr) row');
assert(css.includes('grid-auto-rows:max-content'), 'roster list must preserve natural card row height');
assert(css.includes('.familyRaid .raidRosterList .raidMon{min-height:max-content;height:auto}'), 'roster card must not shrink below max-content');
assert(css.includes('.familyRaid:not(.raidBattleScreen) .raidUnifiedList.raidRosterList{max-height:none;overflow:visible}'), 'unified collection must override landscape 50dvh cap');
assert(css.includes('.familyRaid .raidOwnedCard{min-height:max-content}'), 'owned card must keep natural height');

// 3. Node DOM harness verifying data-roster-role and scrollTop preservation/reset in renderLobby()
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
    this.style={};
    this.parentNode=null;
    this._text='';
    this._className='';
    this.classList=new FakeClassList(this);
    this.scrollTop=0;
    this.disabled=false;
    this.hidden=false;
  }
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
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(c=>c!==this);this.parentNode=null}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]??null}
  addEventListener(name,fn){this.events||={};this.events[name]=fn}
  querySelectorAll(sel){
    const out=[];
    const match=el=>{
      if(sel==='.raidRosterList[data-roster-role]')return el.classList.contains('raidRosterList') && 'rosterRole' in el.dataset;
      if(sel.startsWith('#'))return el.id===sel.slice(1);
      if(sel.startsWith('.'))return el.classList.contains(sel.slice(1));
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

const bodyEl=new FakeEl('body');
const store=new Map();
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
  crypto:require('node:crypto').webcrypto,
  TextEncoder,TextDecoder,btoa,atob,Math,console,AbortSignal,
  fetch:async()=>({ok:false,status:503,json:async()=>({})}),
  setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},alert(){},
  types:{fire:'불꽃',normal:'노말'},attackChart:{fire:'normal:1',normal:'normal:1'},
  catchImage:id=>'https://example.invalid/'+id+'.png',
  getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
});

const instrumented=source.replace(
  'window.FamilyRaid={deviceMode',
  'window.test={settings,saveSettings,addEvent,open,close,renderLobby,resetRaidSelection,setState:(s)=>{raidSelecting=s.raidSelecting;previewBoss=s.previewBoss;bossOptions=s.bossOptions||[]},getScroll:()=>rosterScroll};window.FamilyRaid={deviceMode'
);
vm.runInContext(jamoCode+'\n'+instrumented,ctx);
const api=ctx.window.test;

const cfg=api.settings();
cfg.deviceKind='large';cfg.deviceMode='shared';api.saveSettings(cfg);
for(let i=1;i<=10;i++){
  api.addEvent('dohu','caught',{mon:{id:i,name:'도후몬'+i},route:'writing',xp:0},'d'+i);
  api.addEvent('minhu','caught',{mon:{id:i,name:'민후몬'+i},route:'silhouette',xp:0},'m'+i);
}

const boss={mode:'cooperative',id:25,name:'피카츄',types:['normal'],rarity:'일반',tier:'ordinary',requiredLevel:1,hp:100,first:35000,interval:28000,attack:7,tries:3,catchBase:0.2,catchAim:0.5};
api.open();
api.setState({raidSelecting:true,previewBoss:boss,bossOptions:[boss]});
api.renderLobby();

let lists=bodyEl.querySelectorAll('.raidRosterList[data-roster-role]');
assert.equal(lists.length,2,'both dohu and minhu roster lists must have data-roster-role');
assert.deepEqual(lists.map(el=>el.dataset.rosterRole),['dohu','minhu']);

// Scroll both players independently and select a Pokemon for dohu
lists[0].scrollTop=420;
lists[1].scrollTop=180;
lists[0].querySelector('.raidMon').events.pointerup({preventDefault(){}});

lists=bodyEl.querySelectorAll('.raidRosterList[data-roster-role]');
assert.equal(lists[0].scrollTop,420,'dohu scrollTop must be preserved after selecting a Pokemon');
assert.equal(lists[1].scrollTop,180,'minhu scrollTop must be preserved after dohu selects a Pokemon');

// Select a Pokemon for minhu
lists[1].scrollTop=250;
lists[1].querySelector('.raidMon').events.pointerup({preventDefault(){}});
lists=bodyEl.querySelectorAll('.raidRosterList[data-roster-role]');
assert.equal(lists[0].scrollTop,420,'dohu scrollTop must stay preserved when minhu selects');
assert.equal(lists[1].scrollTop,250,'minhu scrollTop must be preserved after selecting');

// Going back to boss selection clears rosterScroll
const backBoss=bodyEl.querySelectorAll('button').find(b=>b.textContent==='↩ 보스 선택');
assert(backBoss,'↩ 보스 선택 button must exist');
backBoss.onclick();
assert.deepEqual({...api.getScroll()},{},'changing boss must reset rosterScroll');

// Re-enter boss selection and verify scrollTop starts at 0
api.setState({raidSelecting:true,previewBoss:boss,bossOptions:[boss]});
api.renderLobby();
lists=bodyEl.querySelectorAll('.raidRosterList[data-roster-role]');
assert.equal(lists[0].scrollTop,0,'dohu scrollTop must reset to 0 after switching boss');
assert.equal(lists[1].scrollTop,0,'minhu scrollTop must reset to 0 after switching boss');

// Verify close() clears rosterScroll
lists[0].scrollTop=300;
api.renderLobby();
api.close();
assert.deepEqual({...api.getScroll()},{},'close() must reset rosterScroll');

// Verify resetRaidSelection() clears rosterScroll
api.open();
api.setState({raidSelecting:true,previewBoss:boss,bossOptions:[boss]});
api.renderLobby();
bodyEl.querySelector('.raidRosterList[data-roster-role]').scrollTop=200;
api.renderLobby();
api.resetRaidSelection();
assert.deepEqual({...api.getScroll()},{},'resetRaidSelection() must reset rosterScroll');

console.log('PASS V121 card height CSS rules, version consistency, and per-role roster scroll preservation');
