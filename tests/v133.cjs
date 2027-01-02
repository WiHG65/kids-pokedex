const assert=require('node:assert/strict');
const fs=require('node:fs');
const {makeClient,FakeEl}=require('./v131.cjs');
const css=fs.readFileSync('raid.css','utf8'),html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('raid.js','utf8');
const version=Number(html.match(/data-layout-version="(\d+)"/)[1]);
assert(version>=133);
assert(html.includes('raid.css?v='+version)&&html.includes('raid.js?v='+version));
assert(css.includes('height:100dvh')&&css.includes('max-height:100dvh'));
const rules=css.slice(css.indexOf('/* V133:'));
assert.match(rules,/raidBalanceSection,[\s\S]*?\{flex:0 0 auto;min-height:auto;overflow:visible\}/);
assert.match(rules,/raidPlayerWork\{[^}]*overflow-y:auto/);
assert.match(rules,/raidPlayerFooter\{flex:none/);
assert.match(rules,/raidPlayerWork \.raidKeys\{[^}]*min-height:min-content/);
assert.match(rules,/raidJamoGrid\{[^}]*height:auto!important/);
assert(js.includes("const sel='.raidPlayerWork,"));
const {api:a,bodyEl}=makeClient();
assert.equal(a.APP_VERSION,version);
const root=new FakeEl('div');bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);
const settings=a.settings();settings.deviceKind='large';settings.deviceMode='shared';a.saveSettings(settings);
a.renderSettings();
const section=root.querySelector('.raidBalanceSection'),content=root.querySelector('.raidContent');
assert(section&&section.parentNode===content);
assert.equal(section.querySelectorAll('.raidBalanceCard').length,2);
assert(content.lastChild.textContent.includes('돌아가기'));
const mon={id:1,name:'fixture',practice:true,types:['normal'],moves:[{name:'공격',type:'normal',power:60}],strength:1,power:0,monLevel:1};
const qp=(role,type,opts={})=>({...a.question(role,{subject:type.split(':')[0],level:role==='minhu'?1:2},[],type),...opts});
const player=q=>({q,correct:0,energy:0,hp:100,maxHp:100,input:'',wrong:0,locked:false,ink:null,inkHistory:[],qAt:Date.now()});
const check=(role, p, mode='cooperative')=>{
 const roles=mode==='solo'?[role]:['dohu','minhu'];
 const b={id:'layout',phase:'battle',mode,roles,team:{dohu:mon,minhu:mon},players:{dohu:player(qp('dohu','math:calc')),minhu:player(qp('minhu','math:count'))},study:{},boss:{id:1,name:'fixture',types:['normal'],hp:100,tier:'ordinary',tries:3},hp:100};
 b.players[role]=p;a.setBattle(b);
 const panel=a.playerPanel(role),work=panel.querySelector('.raidPlayerWork'),footer=panel.querySelector('.raidPlayerFooter');
 assert(work&&footer&&work.parentNode===panel&&footer.parentNode===panel);
 assert(work.querySelector('.raidQuestion')&&work.querySelector('.raidPlayerHead'));
 assert(!work.querySelector('.raidPlayerFooter'));
 assert(footer.textContent.includes('넘기기'));
 return {panel,work,footer};
};
for(const role of ['dohu','minhu']){
 for(const type of ['math:count','math:calc','english:next','hangul:jamo','logic:memory']){
  const q=qp(role,type,{hand:false}),{work,footer}=check(role,player(q));
  if(!q.memory){assert(work.querySelector('.raidKeyboard'));assert(footer.textContent.includes('공격'));}
 }
}
const jq=qp('minhu','hangul:jamo',{hand:true});
let r=check('minhu',player(jq));assert(r.work.querySelector('.raidInlineBlank').querySelector('.raidInkCell'));
r=check('minhu',{...player(jq),tracePhase:true,traceChars:[jq.answer]});
assert(r.work.querySelector('.raidInlineBlank').querySelector('.raidTraceCell'));
assert(r.footer.textContent.includes('공격'));
r=check('minhu',player(qp('minhu','hangul:jamo',{hand:false})),'solo');
assert(r.work.querySelector('.raidKeyboard'));
console.log('PASS V133: visible viewport and non-shrinking settings; scroll workspace and separate footer for selection, memory, solo keyboard, inline ink and Minhu tracing (mock DOM/CSS).');
