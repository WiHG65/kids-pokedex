const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=120, 'data-layout-version must be >= 120');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
assert(html.includes('id="familyAccount" type="button" data-family-account'), 'main settings button must have data-family-account');
assert(css.includes('.familyRaid .raidAccountButton'), 'raid.css must style .raidAccountButton');
const scriptStart=html.indexOf('<script>')+8;
const inlineScript=html.slice(scriptStart, html.indexOf('</script>', scriptStart));
new vm.Script(inlineScript);

// 2. Minimal DOM harness to test raid menu header settings button & parent gate flow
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
    this.value='';
    this.checked=false;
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
  addEventListener(){}
  querySelectorAll(sel){
    const out=[];
    const match=el=>{
      if(sel.startsWith('#'))return el.id===sel.slice(1);
      if(sel.startsWith('.'))return el.classList.contains(sel.slice(1));
      if(sel==='[data-family-account]')return 'familyAccount' in el.dataset;
      if(sel==='[data-family-fullscreen]')return 'familyFullscreen' in el.dataset;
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
const mainAccount=new FakeEl('button');
mainAccount.id='familyAccount';
mainAccount.dataset.familyAccount='';
const mainFullscreen=new FakeEl('button');
mainFullscreen.id='familyFullscreen';
mainFullscreen.dataset.familyFullscreen='';
bodyEl.append(mainAccount,mainFullscreen);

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
  window:{addEventListener(){},screen:{width:390,height:844}},
  document:doc,
  localStorage:{get length(){return store.size},key:i=>[...store.keys()][i],getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
  crypto:require('node:crypto').webcrypto,
  TextEncoder,TextDecoder,btoa,atob,Math,console,AbortSignal,
  fetch:async()=>({ok:false,status:503,json:async()=>({})}),
  setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},alert(){},types:{},attackChart:{},getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
});

const instrumented=source.replace(
  'window.FamilyRaid={deviceMode',
  'window.test={settings,saveSettings,applyDeviceMode,open,close,renderLobby};window.FamilyRaid={deviceMode'
);
vm.runInContext(jamoCode+'\n'+instrumented,ctx);
const api=ctx.window.test;

// Solo mode (dohu)
let cfg=api.settings();cfg.deviceKind='phone';cfg.deviceMode='personal';cfg.active='dohu';api.saveSettings(cfg);
api.applyDeviceMode();
assert.equal(mainAccount.textContent,'⚙ 도후');
api.open();

let topActions=bodyEl.querySelector('.raidTopActions');
assert(topActions,'raidTopActions should exist');
assert.equal(topActions.children.length,3,'top bar should have settings, fullscreen, exit buttons');
let raidSettingsBtn=topActions.children[0];
assert(raidSettingsBtn.classList.contains('raidAccountButton'));
assert('familyAccount' in raidSettingsBtn.dataset);
assert.equal(raidSettingsBtn.textContent,mainAccount.textContent,'raid settings button text matches main button');
assert.equal(raidSettingsBtn.title,mainAccount.title,'raid settings button title matches main button');
assert.equal(raidSettingsBtn.getAttribute('aria-label'),mainAccount.getAttribute('aria-label'));
assert(topActions.children[1].classList.contains('raidFullscreen'));
assert(topActions.children[2].classList.contains('raidExit'));

let lobbyControls=bodyEl.querySelector('.raidLobbyControls');
assert.equal(lobbyControls.children.length,1,'bottom controls should only have 통합 포획 목록');
assert.equal(lobbyControls.children[0].textContent,'통합 포획 목록');
assert(!bodyEl.querySelectorAll('button').some(b=>b.textContent==='부모 설정'),'bottom 부모 설정 button must be removed on raid entry');

// Clicking raid header settings button must open multiplication parent gate
raidSettingsBtn.onclick();
assert(bodyEl.querySelector('.raidParentGate'),'clicking header settings button must open parent multiplication gate');
const mathText=bodyEl.querySelector('.raidParentMath').textContent;
const m=mathText.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
assert(m,'parent gate must show multiplication question');
const cancelBtn=bodyEl.querySelectorAll('button').find(b=>b.textContent==='취소');
assert(cancelBtn,'parent gate must have 취소 button');
cancelBtn.onclick();
assert(bodyEl.querySelector('.raidEntryHero'),'canceling parent gate must return to raid entry screen');

// Solve parent gate and switch to cooperative (shared) mode on large tablet
bodyEl.querySelector('.raidAccountButton').onclick();
const m2=bodyEl.querySelector('.raidParentMath').textContent.match(/^(\d+)\s*×\s*(\d+)\s*=\s*\?$/);
const gateInput=bodyEl.querySelector('input');
gateInput.value=String(Number(m2[1])*Number(m2[2]));
bodyEl.querySelectorAll('button').find(b=>b.textContent==='설정 열기').onclick();
assert(bodyEl.querySelector('.raidSettingsGrid'),'solving multiplication gate must open settings');

cfg=api.settings();cfg.deviceKind='large';cfg.deviceMode='shared';api.saveSettings(cfg);
api.applyDeviceMode();
assert.equal(mainAccount.textContent,'⚙ 공용');
bodyEl.querySelectorAll('button').find(b=>b.textContent==='↩ 돌아가기').onclick();

raidSettingsBtn=bodyEl.querySelector('.raidAccountButton');
assert(raidSettingsBtn,'raid entry must still show header settings button in cooperative mode');
assert.equal(raidSettingsBtn.textContent,'⚙ 공용','cooperative raid header settings button matches main button');
assert.equal(bodyEl.querySelector('.raidLobbyControls').children.length,1);
assert.equal(bodyEl.querySelector('.raidLobbyControls').children[0].textContent,'통합 포획 목록');

console.log('PASS V120 raid entry header settings button, removal of bottom 부모 설정, parent gate flow, and version consistency');
