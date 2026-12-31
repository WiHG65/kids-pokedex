const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const html=fs.readFileSync('index.html','utf8'),source=fs.readFileSync('raid.js','utf8'),css=fs.readFileSync('raid.css','utf8');
const jamoCode=html.slice(html.indexOf('const CATCH_JAMO_INITIAL'),html.indexOf('function normalizeCatchJamo'));

// 1. Version & cache key consistency + inline script syntax check
const versionMatch=html.match(/data-layout-version="(\d+)"/);
assert(versionMatch && Number(versionMatch[1])>=122, 'data-layout-version must be >= 122');
const ver=versionMatch[1];
assert(html.includes(`href="raid.css?v=${ver}"`), `raid.css cache version must be ${ver}`);
assert(html.includes(`src="raid.js?v=${ver}"`), `raid.js cache version must be ${ver}`);
const scriptStart=html.indexOf('<script>')+8;
new vm.Script(html.slice(scriptStart, html.indexOf('</script>', scriptStart)));
assert(css.includes('.raidTrainerCard'), 'raid.css must style trainer cards');
assert(css.includes('.raidWardrobe'), 'raid.css must style avatar wardrobe');
assert(css.includes('.raidBattleScreen .raidKeys.raidQwerty{overflow:hidden;'), 'raid.css must fit QWERTY keypad on one screen without scroll');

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
    this.classList=new FakeClassList(this);
    this.disabled=false;
    this.hidden=false;
    this.scrollTop=0;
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
    types:{fire:'불꽃',water:'물',electric:'전기',grass:'풀',normal:'노말',psychic:'에스퍼',dragon:'드래곤',flying:'비행',ice:'얼음'},
    attackChart:{fire:'grass:2 water:0.5',ice:'dragon:2 flying:2',water:'fire:2',normal:'normal:1',electric:'water:2 flying:2 ground:0'},
    ko:sp=>sp.name||'보스',
    catchImage:id=>'https://example.invalid/'+id+'.png',
    getCatchCollection:()=>[],getCatchItems:()=>0,openLegacyBackupSettings(){}
  });
  const instrumented=source.replace(
    'window.FamilyRaid={deviceMode',
    'window.test={settings,saveSettings,addEvent,profile,sync,canChangeCode,freshQuestion,skipRaidQuestion,submit,playerPanel,renderBattle,open,close,renderRaidMenu,renderAvatarEditor,buildTrainerSvg,RAID_TIERS,SOLO_TIERS,buildBoss,raidAttackPower,damageFor,AVATAR_OPTS,DEFAULT_AVATAR,validEvent,getBattle:()=>battle,setBattle:v=>{battle=v},getRoot:()=>root};window.FamilyRaid={deviceMode'
  );
  vm.runInContext(jamoCode+'\n'+instrumented,ctx);
  return {api:ctx.window.test,bodyEl,store,timers};
}

(async()=>{
  // 2. Solo raid handwriting disabled across all roles, subjects, and levels; coop keeps handwriting
  const C=makeClient();
  const a=C.api;
  for(const role of ['dohu','minhu']){
    for(const subject of ['mixed','math','hangul','english']){
      for(const level of [1,2]){
        const cfg=a.settings();
        cfg.difficulty[role]={subject,level};
        a.saveSettings(cfg);
        for(let i=0;i<25;i++){
          const q=a.freshQuestion(role,null,'solo');
          assert.equal(q.hand,false,`solo ${role}/${subject}/L${level} must never be handwriting`);
          assert(q.answer,'question must have answer');
        }
      }
    }
  }
  // Cooperative mode still generates handwriting mixed with keypad
  {
    const cfg=a.settings();cfg.difficulty.dohu={subject:'mixed',level:2};a.saveSettings(cfg);
    let coopHands=0;
    for(let i=0;i<30;i++)coopHands+=+a.freshQuestion('dohu',null,'cooperative').hand;
    assert(coopHands>0 && coopHands<30,'cooperative mode must keep mixed handwriting');
  }
  // Defensive solo UI check: even if q.hand is forced true, solo battle renders keypad and no ink pad
  {
    const cfg=a.settings();cfg.deviceKind='phone';cfg.deviceMode='personal';cfg.active='minhu';cfg.difficulty.minhu={subject:'math',level:1};a.saveSettings(cfg);
    a.open();
    const mon={id:25,name:'피카츄',types:['electric'],moves:[{name:'전기쇼크',type:'electric',power:50}],monLevel:1,power:0,strength:1};
    const q=a.freshQuestion('minhu',null,'solo');
    q.hand=true; // force flag to verify defensive guard
    const battle={id:'solo-ui',roles:['minhu'],mode:'solo',hp:100,phase:'battle',untilAttack:30000,boss:{id:1,name:'이상해씨',rarity:'일반',hp:100,types:['grass'],attack:5},team:{minhu:mon},players:{minhu:{correct:0,energy:0,hp:100,maxHp:100,streak:0,input:'',q,locked:false,feedback:'',capture:0,wrong:0,keyGroup:0}},attackCount:0};
    a.setBattle(battle);
    a.renderBattle();
    assert.equal(C.bodyEl.querySelectorAll('.raidInkPad').length,0,'solo battle must never render handwriting pad');
    assert(C.bodyEl.querySelector('.raidKeyboard'),'solo battle must render keypad');
    a.skipRaidQuestion('minhu');
    assert.equal(battle.players.minhu.q.hand,false,'skipRaidQuestion in solo battle must generate non-handwriting question');
    assert.equal(C.bodyEl.querySelectorAll('.raidInkPad').length,0,'after skip, solo battle still has no ink pad');
    a.close();
  }

  // 3. Rebalanced raid boss HP & damage curve
  const makeSp=(id,name,leg=false,myth=false)=>({id,name,is_legendary:leg,is_mythical:myth});
  const makeP=(total,hp,t=['normal'])=>({types:t.map(n=>({type:{name:n}})),stats:[{stat:{name:'hp'},base_stat:hp},{stat:{name:'attack'},base_stat:total-hp}]});
  const ordLow=a.buildBoss(makeSp(10,'캐터피'),makeP(250,45),'cooperative');
  const ordHigh=a.buildBoss(makeSp(133,'이브이'),makeP(440,80),'cooperative');
  assert(ordLow.hp>=155 && ordHigh.hp<=205 && ordHigh.hp>ordLow.hp,'ordinary HP must differentiate within 155..205');
  const legLow=a.buildBoss(makeSp(144,'프리져',true,false),makeP(580,90,['ice','flying']),'cooperative');
  const legHigh=a.buildBoss(makeSp(150,'뮤츠',true,false),makeP(680,106,['psychic']),'cooperative');
  assert(legLow.hp>=480 && legLow.hp<=600 && legHigh.hp>legLow.hp,'legendary HP must scale across 480..600');
  const myth=a.buildBoss(makeSp(493,'아르세우스',false,true),makeP(720,120,['normal']),'cooperative');
  assert(myth.hp>=620 && myth.hp<=760,'mythical HP must scale across 620..760');
  const soloOrd=a.buildBoss(makeSp(133,'이브이'),makeP(440,80),'solo');
  assert(soloOrd.hp<ordHigh.hp && soloOrd.hp>=85 && soloOrd.hp<=113,'solo ordinary HP must stay ~55% of coop');

  // Lv8 2x super-effective against Legendary should not 3-shot
  const baseLv8=a.raidAttackPower(8,2,1.4,4)*1.2;
  const hit2x=a.damageFor(baseLv8,2,false,false);
  const charged2x=a.damageFor(baseLv8,2,true,false);
  assert(hit2x<60,'Lv8 2x normal hit should be < 60, got '+hit2x);
  assert(charged2x<80,'Lv8 2x charged hit should be < 80, got '+charged2x);
  assert(legHigh.hp/hit2x >= 8,'Legendary boss must take many hits at Lv8, got '+(legHigh.hp/hit2x).toFixed(1));

  // Lv12 4x charged hit against Mythical must not 3-shot
  const baseLv12=a.raidAttackPower(12,3,1.5,7)*1.2;
  const charged4x=a.damageFor(baseLv12,4,true,true);
  assert(charged4x<140,'Lv12 4x charged combo hit should be < 140, got '+charged4x);
  assert(myth.hp/charged4x >= 5,'Mythical boss must take >= 5 even with 4x charged combo hits');
  assert.equal(a.damageFor(baseLv12,0,true,true),0,'0x immunity must still deal 0 damage');
  assert(a.raidAttackPower(10,0,1,1)>a.raidAttackPower(1,0,1,1),'attack must grow with trainer level');
  assert(a.raidAttackPower(5,3,1,1)>a.raidAttackPower(5,0,1,1),'attack must grow with upgrade power');
  assert(a.raidAttackPower(5,0,1,8)>a.raidAttackPower(5,0,1,1),'attack must grow with pokemon level');

  // 4. Raid entry trainer characters & independent customization + cloud sync
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
  const kv=new Map();
  const env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
  const fetcher=async(url,opts)=>worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env);

  const devA=makeClient(fetcher), devB=makeClient(fetcher);
  const setupShared=cl=>{const cfg=cl.api.settings();cfg.deviceKind='large';cfg.deviceMode='shared';cfg.codes={dohu:'ABCDEFGHJKLM',minhu:'NPQRSTUVWXYZ'};cl.api.saveSettings(cfg)};
  setupShared(devA);setupShared(devB);

  // Seed 도후 & 민후 with levels, Pokémon, and items
  devA.api.addEvent('dohu','caught',{mon:{id:25,name:'피카츄'},route:'writing',xp:150,reward:true},'d-c1');
  devA.api.addEvent('dohu','caught',{mon:{id:150,name:'뮤츠'},route:'raid',xp:120,reward:true},'d-c2');
  devA.api.addEvent('dohu','win',{xp:50},'d-w1');
  devA.api.addEvent('minhu','caught',{mon:{id:7,name:'꼬부기'},route:'silhouette',xp:40,reward:true},'m-c1');

  devA.api.open();
  const cards=devA.bodyEl.querySelectorAll('.raidTrainerCard');
  assert.equal(cards.length,2,'cooperative raid entry must show 2 trainer cards (도후 & 민후)');
  assert.equal(cards[0].dataset.trainerRole,'dohu');
  assert.equal(cards[1].dataset.trainerRole,'minhu');
  const heroChildren=devA.bodyEl.querySelector('.raidEntryHero').children;
  const gridIdx=heroChildren.findIndex(el=>el.classList.contains('raidTrainerGrid'));
  const startIdx=heroChildren.findIndex(el=>el.classList.contains('raidEntryStart'));
  assert(gridIdx>=0 && startIdx>gridIdx,'trainer cards must appear above 레이드 시작 button');
  assert(cards[0].textContent.includes('Lv.4'),'도후 card must show Lv.4 (320 xp)');
  assert(cards[0].textContent.includes('2종 · 2마리'),'도후 card must show caught Pokémon count');
  assert(cards[0].textContent.includes('행운 결정 2개'),'도후 card must show items count');
  assert(cards[1].textContent.includes('Lv.1') && cards[1].textContent.includes('1종 · 1마리') && cards[1].textContent.includes('행운 결정 1개'),'민후 card must show 민후 stats');
  assert(cards[0].querySelector('.raidAvatarBtn').innerHTML.includes('<svg'),'도후 avatar SVG must render');
  assert(cards[1].querySelector('.raidAvatarBtn').innerHTML.includes('<svg'),'민후 avatar SVG must render');

  // Customize 도후 via editor UI
  cards[0].querySelector('.raidCustomizeBtn').onclick();
  assert(devA.bodyEl.querySelector('.raidAvatarEditor'),'clicking 꾸미기 must open avatar editor');
  // Select crown hat
  const crownBtn=devA.bodyEl.querySelectorAll('.raidWardrobeItem').find(b=>b.dataset.avatarKey==='hat'&&b.dataset.avatarVal==='crown');
  assert(crownBtn,'crown hat accessory must exist');
  crownBtn.onclick();
  // Switch to item tab and equip wings
  devA.bodyEl.querySelectorAll('.raidWardrobeTab').find(b=>b.dataset.wardrobeTab==='item').onclick();
  devA.bodyEl.querySelectorAll('.raidWardrobeItem').find(b=>b.dataset.avatarKey==='item'&&b.dataset.avatarVal==='wings').onclick();
  // Save and return
  devA.bodyEl.querySelectorAll('button').find(b=>b.textContent==='✓ 저장하고 돌아가기').onclick();
  assert(devA.bodyEl.querySelector('.raidEntryHero'),'saving avatar must return to raid entry screen');
  assert.equal(devA.api.profile('dohu').avatar.hat,'crown');
  assert.equal(devA.api.profile('dohu').avatar.item,'wings');
  assert.equal(devA.api.profile('minhu').avatar.hat,'beanie','민후 avatar must stay untouched when 도후 customizes');
  assert.equal(devA.api.profile('dohu').roster.length,2,'existing caught Pokémon must remain intact');
  assert.equal(devA.api.profile('dohu').items,2,'existing items must remain intact');

  // Sync avatar event from Device A to Device B via encrypted Worker KV
  assert.equal(await devA.api.sync('dohu'),true);
  assert.equal(await devB.api.sync('dohu'),true);
  assert.equal(devB.api.profile('dohu').avatar.hat,'crown','avatar customization must sync across devices');
  assert.equal(devB.api.profile('dohu').avatar.item,'wings','avatar item must sync across devices');
  assert.equal(devB.api.profile('minhu').avatar.hat,'beanie','minhu stays isolated on Device B');

  // Solo mode shows only active child's trainer card
  devA.api.close();
  const cfgSolo=devA.api.settings();cfgSolo.deviceKind='phone';cfgSolo.deviceMode='personal';cfgSolo.active='minhu';devA.api.saveSettings(cfgSolo);
  devA.api.open();
  const soloCards=devA.bodyEl.querySelectorAll('.raidTrainerCard');
  assert.equal(soloCards.length,1,'solo raid entry must show 1 trainer card');
  assert.equal(soloCards[0].dataset.trainerRole,'minhu');

  // Avatar-only profile still permits code change (canChangeCode)
  const fresh=makeClient();
  fresh.api.addEvent('minhu','avatar',{avatar:{...fresh.api.DEFAULT_AVATAR.minhu,hat:'pikachu'}},'av-only');
  assert.equal(fresh.api.canChangeCode('minhu'),true,'avatar-only events must not block code linking');

  console.log('PASS V122 solo keypad-only questions, raid HP/damage rebalance, trainer cards, independent customization and encrypted sync');
})().catch(e=>{console.error(e);process.exit(1)});
