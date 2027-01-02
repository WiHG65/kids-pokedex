const assert=require('node:assert/strict');
const fs=require('node:fs');
const {makeClient,FakeEl,plain}=require('./v131.cjs');
(async()=>{
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('cloud-backup/worker.js')).toString('base64'));
const kv=new Map(),env={BACKUPS:{get:async k=>kv.has(k)?JSON.parse(kv.get(k)):null,put:async(k,v)=>kv.set(k,v),list:async({prefix})=>({keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})}};
const fetcher=async(url,opts)=>worker.fetch(new Request(url,{...opts,headers:{...opts.headers,Origin:'https://wihg65.github.io','CF-Connecting-IP':'192.0.2.1'}}),env);
const A=makeClient(fetcher),B=makeClient(fetcher),a=A.api,b=B.api;
assert(a.APP_VERSION>=135);
for(const c of [A,B]){const st=c.api.settings();st.deviceKind='large';st.deviceMode='shared';st.codes={dohu:'MERGEKEY2345',minhu:'MERGEKEY5678'};c.api.saveSettings(st)}
assert(!a.validConfigPatch({raidStarBalance:{solo:{4:{bossHpScale:1}}}}));
assert(!a.validConfigPatch({raidStarBalance:{solo:{3:{bossHpScale:2}}}}));
assert(!a.validConfigPatch({raidStarBalance:{bad:{3:{counterScale:1}}}}));
assert(!a.validConfigPatch({raidStarBalance:{cooperative:{2:{bad:1}}}}));
const previous=plain(a.roleConfig('dohu'));
const baseMon={id:1,name:'fixture',power:0,strength:1,monLevel:1,tier:'ordinary',baseHP:60,types:['normal'],moves:[{type:'normal',power:60}]};
const strongMon={...baseMon,power:5,strength:1.3,monLevel:20,tier:'elite',moves:[{type:'water',power:90}]};
for(let i=0;i<25;i++)a.addEvent('dohu','win',{xp:400,xpVersion:2},'win'+i);
const boss=(stars,mode='solo')=>({id:1,name:'fixture',tier:'ordinary',mode,stars,types:['fire'],attack:9,first:36000,interval:25200,hp:200,tries:4});
const party=[baseMon,baseMon,baseMon],strongParty=[strongMon,baseMon,baseMon],role=['dohu'];
const assess=party=>[1,2,3].map(star=>{
 const target=boss(star),bal=a.battleRaidBalance(target,'solo',role),grade=a.raidGradeRule(target,'solo');
 const hp=a.computeAdjustedBossHp(target,{dohu:party},role);
 const timing=a.raidBattleTiming(target,'solo',role,bal);
 const dmg=a.raidCounterDamage({boss:target,mode:'solo',modeBal:bal,grade,roles:role,attackCount:1},'dohu','fire',party[0],{party});
 return {star,hp,interval:timing.intervalMs,dmg};
});
const normal=assess(party),strong=assess(strongParty);
console.log('Solo benchmark (mock neutral/strong party):',normal,strong);
assert.deepEqual(normal,strong,'boss HP, attack, counter timing must not change with selected party');
assert.deepEqual(normal,assess([baseMon]),'boss stats must not change with team size');
assert(normal[2].hp>normal[1].hp*1.6&&normal[1].hp>normal[0].hp*1.6);
assert(normal[2].interval<normal[1].interval*.7&&normal[1].interval<normal[0].interval);
assert(normal[2].dmg>normal[1].dmg*1.3&&normal[1].dmg>normal[0].dmg*2);
// Deterministic time/HP simulation of fully correct answers every six seconds; no forced defeats.
function simulate(star,mons){
 const target=boss(star),bal=a.battleRaidBalance(target,'solo',role),fixed=a.computeRaidBossStats(target,'solo',role,bal);
 const t=a.raidBattleTiming(target,'solo',role,bal),level=a.profile('dohu').level;
 const hp=mons.map(m=>a.raidHealth(level,m.baseHP,m.monLevel,m.tier));
 let bossHp=fixed.hp,i=0,counter=0,answer=0,nextAnswer=6000,nextCounter=t.firstMs;
 while(bossHp>0&&i<hp.length&&answer<500){
  if(nextAnswer<=nextCounter){const m=mons[i],mv=m.moves[0],aff=mv.type==='water'?2:1,base=a.raidAttackPower(level,m.power,m.strength,m.monLevel,1.2,m.tier)*Math.min(1.2,mv.power/60);bossHp-=a.damageFor(base,aff,++answer%3===0);nextAnswer+=6000;}
  else{hp[i]-=a.raidCounterDamage({boss:target,mode:'solo',modeBal:bal,fixedBossStats:fixed,roles:role,attackCount:++counter},'dohu','fire',mons[i],{party:mons});if(hp[i]<=0)i++;nextCounter+=t.intervalMs;}
 }
 return {star,won:bossHp<=0,fainted:i,answers:answer,counters:counter};
}
const results=[simulate(1,party),simulate(2,party),simulate(3,party),simulate(3,[strongMon,strongMon,strongMon])];
console.log('Deterministic 3-mon example at 6s per answer:',results);
assert(results[0].won&&results[0].fainted===0);
assert(results[1].fainted>=1&&results[1].fainted<3);
assert(!results[2].won&&results[2].fainted===3);
assert(results[3].won,'well-trained super-effective party can defeat the same hard boss');
const hard=boss(3),grade=a.raidGradeRule(hard,'solo');
const fixed=a.computeRaidBossStats(hard,'solo',role);
const retry={...hard,baseHp:hard.hp,baseAttack:hard.attack,hp:fixed.hp,attack:fixed.attack};
assert.deepEqual(plain(a.computeRaidBossStats(retry,'solo',role)),plain(fixed),'retry never scales displayed HP or attack again');
const immune=a.raidCounterDamage({boss:{...hard,types:['electric']},mode:'solo',grade,modeBal:a.battleRaidBalance(hard,'solo',role),roles:role,attackCount:9},'dohu','electric',{...baseMon,types:['ground']},{party});
assert.equal(immune,0,'preserve elemental immunity');
const secret={...boss(3,'cooperative'),secretRoom:true};
const oldSecret=plain(a.battleRaidBalance(secret,'cooperative',['dohu','minhu']));
const parent=a.settings();parent.deviceMode='personal';parent.active='parent';a.saveSettings(parent);
a.saveRaidBalancePatch({raidStarBalance:{solo:{3:{bossHpScale:1.5}}}});
assert.equal(a.effectiveRaidStarBalance('solo',3,['dohu']).bossHpScale,1.5);
assert.equal(a.effectiveRaidStarBalance('solo',3,['minhu']).bossHpScale,1.5);
assert.equal(a.effectiveRaidStarBalance('solo',2,['dohu']).bossHpScale,1);
assert.equal(a.effectiveRaidStarBalance('cooperative',3,['dohu']).bossHpScale,1);
a.setRoleConfig('dohu',{raidBalance:{solo:{bossHpScale:1.15}}}); // legacy mode-wide field stays intact
assert.equal(a.effectiveRaidBalance('solo',['dohu']).bossHpScale,1.15);
assert.equal(a.battleRaidBalance(hard,'solo',['dohu']).bossHpScale,1.73);
assert.equal(a.perceivedBossStars(hard,'solo',{bossHpScale:.6}),3);
const beforeHp=a.computeAdjustedBossHp(hard,{dohu:party},role);
a.setRoleConfig('dohu',{raidStarBalance:{solo:{3:{playerAttackScale:1.4}}}});
assert.equal(a.computeAdjustedBossHp(hard,{dohu:party},role),beforeHp,'player attack setting does not increase boss HP');
b.setRoleConfig('dohu',{raidStarBalance:{solo:{3:{bossAttackScale:1.3},2:{counterScale:1.15}},cooperative:{3:{bossHpScale:1.15}}}});
await a.sync('dohu');await b.sync('dohu');await a.sync('dohu');await a.sync('minhu');await b.sync('minhu');
assert.equal(b.effectiveRaidStarBalance('solo',3,['dohu']).bossHpScale,1.5,'parent override syncs to another device');
assert.equal(b.effectiveRaidStarBalance('solo',3,['minhu']).bossHpScale,1.5,'second account receives independent override');
assert.equal(a.effectiveRaidStarBalance('solo',3,['dohu']).bossAttackScale,1.3);
assert.equal(a.effectiveRaidStarBalance('solo',2,['dohu']).counterScale,1.15);
assert.equal(a.effectiveRaidStarBalance('cooperative',3,['dohu','minhu']).bossHpScale,1.15);
assert.deepEqual(plain(a.battleRaidBalance(secret,'cooperative',['dohu','minhu'])),oldSecret,'secret room unaffected by stars');
assert.equal(a.computeAdjustedBossHp(secret,{dohu:[baseMon],minhu:[baseMon]},['dohu','minhu']),a.computeAdjustedBossHp(secret,{dohu:[strongMon],minhu:[strongMon]},['dohu','minhu']),'secret room boss also independent of selected party');
assert.equal(a.roleConfig('dohu').stage,previous.stage);
assert.deepEqual(plain(a.roleConfig('dohu').questionTypes),previous.questionTypes);
assert(!a.canChallenge({...hard,tier:'legendary'},99,'solo'));
const root=new FakeEl('div');A.bodyEl.append(root);a.setRoot(root);a.setParentUnlocked(true);a.renderSettings();
const cards=root.querySelectorAll('.raidBalanceCard');
assert.equal(cards.length,2);
for(const card of cards)assert.equal(card.querySelectorAll('.raidBalanceGrade').length,4);
const controls=root.querySelectorAll('[data-raid-balance-mode="solo"]');
const hardHp=controls.find(e=>e.dataset.raidBalanceStar==='3'&&e.dataset.raidBalanceField==='bossHpScale');
assert(hardHp);hardHp.value='1.3';hardHp.onchange();
assert.equal(a.effectiveRaidStarBalance('solo',3,['dohu']).bossHpScale,1.3);
assert.equal(a.effectiveRaidStarBalance('solo',3,['minhu']).bossHpScale,1.3);
assert.equal(a.effectiveRaidStarBalance('solo',2,['dohu']).bossHpScale,1);
console.log('PASS V135: three distinct grade rules, stronger boss pressure and fixed stats independent of selected party, remote two-account and multi-device merge, per-grade control and reset compatibility, secret/learning/legacy preservation.');
})().catch(e=>{console.error(e);process.exit(1)});
