/* Family cooperative raid — isolated from legacy game storage. */
(() => {
'use strict';
const STORE='familyRaidEventsV1', SETTINGS='familyRaidSettingsV1', URL='https://pokedex-backup.khg1077.workers.dev';
const ROLES=['dohu','minhu'], NAMES={dohu:'도후',minhu:'민후'}, ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $r=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
const button=(text,fn,cls='')=>{const b=$r('button',cls,text);b.type='button';b.onclick=fn;return b};
const uid=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))||f}catch{return f}};
const defaultSettings=()=>({active:'',codes:{},imported:{},difficulty:{dohu:{subject:'mixed',level:2},minhu:{subject:'mixed',level:1}},tuning:{dohu:{counterScale:1,attackScale:1},minhu:{counterScale:1,attackScale:1}}});
function clampScale(v,min,max){const n=Number(v);return Number.isFinite(n)?Math.round(Math.max(min,Math.min(max,n))*100)/100:1}
function cleanTuning(t){return {counterScale:clampScale(t?.counterScale,0.7,1.5),attackScale:clampScale(t?.attackScale,0.7,1.4)}}
function settings(){const d=defaultSettings(),x=read(SETTINGS,{});return {...d,...x,codes:{...d.codes,...x.codes},imported:{...d.imported,...x.imported},difficulty:{...d.difficulty,...x.difficulty},tuning:{dohu:cleanTuning(x.tuning?.dohu),minhu:cleanTuning(x.tuning?.minhu)}}}
function saveSettings(x){localStorage.setItem(SETTINGS,JSON.stringify(x))}
// Keep V124 device-local settings as fallbacks; only explicit parent changes
// become encrypted, per-child events. Merge each field independently.
const CONFIG_FIELDS=['subject','level','counterScale','attackScale','questionTypes'];
function validConfigPatch(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return false;
 const keys=Object.keys(p);
 return keys.length>0&&keys.every(k=>CONFIG_FIELDS.includes(k)&&(
 k==='subject'?['mixed','hangul','math','english','logic'].includes(p[k]):
 k==='level'?[1,2].includes(p[k]):
 k==='questionTypes'?Array.isArray(p[k])&&p[k].length>0&&p[k].length<=STUDY_TYPE_KEYS.size&&new Set(p[k]).size===p[k].length&&p[k].every(x=>STUDY_TYPE_KEYS.has(x)):
 typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]===clampScale(p[k],0.7,k==='counterScale'?1.5:1.4)));
}
function configUpdates(role){return Object.values(events()[role]||{}).filter(e=>e.kind==='raidConfig'&&validEvent(e))}
function roleConfig(role){
 const cfg=settings(),d=cfg.difficulty[role]||defaultSettings().difficulty[role],t=cleanTuning(cfg.tuning?.[role]);
 const out={subject:['mixed','hangul','math','english','logic'].includes(d?.subject)?d.subject:'mixed',level:Number(d?.level)===2?2:1,questionTypes:defaultQuestionTypes(role),...t},latest={};
 for(const e of configUpdates(role))for(const k of Object.keys(e.config)){
  const prev=latest[k];if(!prev||e.at>prev.at||(e.at===prev.at&&e.id>prev.id)){latest[k]=e;out[k]=e.config[k]}
 }
 out.questionTypes=out.questionTypes.filter(k=>availableQuestionTypes(role).includes(k));if(!out.questionTypes.length)out.questionTypes=defaultQuestionTypes(role);
 return out;
}
function roleDifficulty(role){const {subject,level}=roleConfig(role);return {subject,level}}
function roleTuning(role){const {counterScale,attackScale}=roleConfig(role);return {counterScale,attackScale}}
function setRoleConfig(role,patch){
 if(!ROLES.includes(role)||!validConfigPatch(patch))throw Error('학습 설정을 확인해 주세요.');
 // A new explicit edit supersedes all revisions this device has already seen,
 // even if a previously connected device's clock was ahead.
 const at=configUpdates(role).reduce((n,e)=>Math.max(n,e.at+1),Date.now());
 const e=addEvent(role,'raidConfig',{at,config:patch});
 syncState[role]=validCode(codeText(settings().codes[role]))?'설정 저장 · 동기화 대기':'이 기기에 설정 저장 · 계정 연결 후 동기화';
 refreshSync();return e;
}
function counterScaleFor(roles){const list=(roles||[]).filter(r=>ROLES.includes(r));if(!list.length)return 1;return list.reduce((s,r)=>s+roleTuning(r).counterScale,0)/list.length}
function events(){const d=read(STORE,{dohu:{},minhu:{}});for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(!k?.startsWith(STORE+':'))continue;const role=k.split(':')[1];if(!ROLES.includes(role))continue;const ev=read(k,null);if(validEvent(ev)){d[role]||={};d[role][ev.id]=ev}}return d}
function merge(role,incoming){if(!ROLES.includes(role))throw Error('잘못된 프로필');for(const ev of incoming){if(!validEvent(ev))continue;const k=STORE+':'+role+':'+ev.id;if(localStorage.getItem(k)===null)localStorage.setItem(k,JSON.stringify(ev))}}
const STUDY_TYPES={
 'math:count':['math','개수 세기'],
 'math:compare':['math','크기 비교'],
 'math:seq':['math','규칙 찾기'],
 'math:calc':['math','계산하기'],
 'math:blank':['math','수학 빈칸'],
 'math:mul':['math','곱셈·묶어 세기'],
 'hangul:jamo':['hangul','한글 빈칸'],
 'hangul:emoji':['hangul','그림 보고 쓰기'],
 'hangul:initial':['hangul','초성 퀴즈'],
 'hangul:word':['hangul','한글 보고 쓰기'],
 'english:match':['english','영어 같은 글자'],
 'english:next':['english','영어 다음 글자'],
 'english:picture':['english','영어 그림 첫 글자'],
 'english:word':['english','영어 단어 완성'],
 'math:picture':['math','그림 더하기·빼기'],
 'math:clock':['math','시계 읽기'],
 'hangul:same':['hangul','같은 글자 찾기'],
 'hangul:opposite':['hangul','반대말'],
 'hangul:spelling':['hangul','바른 글자 찾기'],
 'english:case':['english','대문자·소문자 구별'],
 'english:recognize':['english','알파벳 인지'],
 'english:link':['english','그림 영어 단어 → 첫 글자'],
 'english:order':['english','영어 글자 순서'],
 'english:color':['english','영어 색깔'],
 'logic:pattern':['logic','색·모양 규칙'],
 'logic:odd':['logic','다른 것 찾기'],
 'logic:memory':['logic','그림 순서'],
 'logic:size':['logic','크기 비교'],
 'logic:match':['logic','같은 그림 찾기']
};
const STUDY_TYPE_KEYS=new Set(Object.keys(STUDY_TYPES));
const SUBJECT_NAMES={math:'수학',hangul:'한글',english:'영어',logic:'사고력'};
function availableQuestionTypes(role){return [...STUDY_TYPE_KEYS].filter(k=>role!=='minhu'||!['english:match','english:word','english:picture','english:order','hangul:word','hangul:spelling','math:clock'].includes(k))}
function defaultQuestionTypes(role){return availableQuestionTypes(role).filter(k=>!['hangul:word','english:match'].includes(k)&&(role!=='minhu'||!['math:mul','hangul:opposite'].includes(k)))}
function enabledQuestionTypes(role,config=roleConfig(role)){const enabled=(config.questionTypes||defaultQuestionTypes(role)).filter(k=>availableQuestionTypes(role).includes(k));const all=enabled.length?enabled:defaultQuestionTypes(role),selected=all.filter(k=>STUDY_TYPES[k][0]===config.subject);return config.subject==='mixed'||!selected.length?all:selected}

const STUDY_LOG='familyRaidStudyLogV1';
function validStudyStat(x){return !!x&&typeof x==='object'&&STUDY_TYPE_KEYS.has(x.k)&&STUDY_TYPES[x.k][0]===x.s&&(x.l===1||x.l===2)&&(x.h===0||x.h===1)&&Number.isSafeInteger(x.n)&&x.n>=1&&x.n<=500&&Number.isSafeInteger(x.ok)&&x.ok>=0&&x.ok<=x.n&&Number.isSafeInteger(x.sk)&&x.sk>=0&&x.ok+x.sk<=x.n&&Number.isSafeInteger(x.w)&&x.w>=0&&x.w<=2000&&Number.isSafeInteger(x.ms)&&x.ms>=0&&x.ms<=36000000&&Number.isSafeInteger(x.maxMs)&&x.maxMs>=0&&x.maxMs<=180000}
const AVATAR_OPTS={
 hair:[['spiky','뾰족 머리','⚡'],['bob','동글 머리','🍄'],['curly','곱슬 머리','☁'],['ponytail','묶은 머리','🎀'],['twin','양갈래','✨'],['wave','물결 머리','🌊']],
 hairColor:[['dark','까망','#242936'],['brown','갈색','#7b4b2a'],['gold','금발','#e7b63c'],['blue','파랑','#3c78d8'],['red','빨강','#d84a4a'],['mint','민트','#35b59c']],
 outfit:[['teal','바다 점퍼','#1d8f8b'],['amber','해님 점퍼','#e08a2d'],['crimson','불꽃 점퍼','#d94a42'],['cobalt','번개 점퍼','#3369c9'],['emerald','풀잎 점퍼','#2e9e5b'],['violet','환상 점퍼','#7c54c7']],
 hat:[['none','없음','🚫'],['cap','트레이너 모자','🧢'],['pikachu','전기 귀','⚡'],['crown','황금 왕관','👑'],['beanie','포근 비니','🧶'],['wizard','마법사 모자','🎩'],['ribbon','큰 리본','🎀'],['helmet','탐험 헬멧','⛑']],
 face:[['none','없음','🚫'],['goggles','탐험 고글','🥽'],['shades','선글라스','🕶'],['glasses','동글 안경','👓'],['blush','발그레 볼','🌸'],['star','별 스티커','⭐']],
 item:[['none','없음','🚫'],['ball','몬스터볼','🔴'],['scarf','히어로 머플러','🧣'],['cape','챔피언 망토','🦸'],['wings','천사 날개','🪽'],['wand','별빛 지팡이','🪄'],['shield','레이드 방패','🛡'],['backpack','모험 가방','🎒']],
 effect:[['none','없음','🚫'],['sparkles','반짝별','✨'],['bolts','전기 스파크','⚡'],['flame','불꽃 오라','🔥'],['bubbles','물방울','💧'],['hearts','하트','💖'],['rainbow','무지개','🌈']],
 bg:[['sky','하늘빛','#245c7d','#122940'],['sunset','노을빛','#8c4d3e','#2b213b'],['forest','숲빛','#236954','#112d2d'],['galaxy','우주별','#433478','#131630'],['lightning','번개빛','#7c6725','#232539'],['sakura','벚꽃빛','#874667','#281d38']]
};
const AVATAR_KEYS=Object.keys(AVATAR_OPTS);
const AVATAR_VALID=Object.fromEntries(AVATAR_KEYS.map(k=>[k,new Set(AVATAR_OPTS[k].map(x=>x[0]))]));
const DEFAULT_AVATAR={
 dohu:{hair:'spiky',hairColor:'dark',outfit:'teal',hat:'cap',face:'none',item:'ball',effect:'bolts',bg:'sky'},
 minhu:{hair:'bob',hairColor:'brown',outfit:'amber',hat:'beanie',face:'blush',item:'scarf',effect:'sparkles',bg:'sunset'}
};
function cleanAvatar(role,raw){const base=DEFAULT_AVATAR[role]||DEFAULT_AVATAR.dohu,out={...base};if(raw&&typeof raw==='object')for(const k of AVATAR_KEYS)if(AVATAR_VALID[k].has(raw[k]))out[k]=raw[k];return out}
function validAvatar(a){return !!a&&typeof a==='object'&&AVATAR_KEYS.every(k=>AVATAR_VALID[k].has(a[k]))}
function validMon(m){return m&&Number.isInteger(m.id)&&m.id>0&&m.id<=99999&&typeof m.name==='string'&&m.name.length<=80&&(m.id<=1025||Number.isInteger(m.baseId)&&m.baseId>=1&&m.baseId<=1025&&m.mega===true)}
function cleanMon(m){return {id:m.id,name: m.name,...(m.id>1025?{baseId:m.baseId,mega:true}:{})}}
function validEvent(e){if(!e||typeof e.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(e.id)||!Number.isFinite(e.at))return false;
 if(e.kind==='import')return Array.isArray(e.items)&&e.items.length<=4096&&e.items.every(m=>validMon(m)&&['writing','silhouette'].includes(m.route)&&Number.isSafeInteger(m.count)&&m.count>0&&m.count<1000000);
 if(e.kind==='itemImport')return Number.isSafeInteger(e.writing)&&e.writing>=0&&e.writing<1000000&&Number.isSafeInteger(e.silhouette)&&e.silhouette>=0&&e.silhouette<1000000;
 if(e.kind==='itemSpend')return true;
 if(e.kind==='caught')return validMon(e.mon)&&['writing','silhouette','raid'].includes(e.route)&&Number.isSafeInteger(e.xp)&&e.xp>=0&&e.xp<=1000;
 if(e.kind==='train')return Number.isInteger(e.monId)&&e.monId>0&&e.monId<=99999&&Number.isSafeInteger(e.xp)&&e.xp>0&&e.xp<=1000;
 if(e.kind==='win')return Number.isSafeInteger(e.xp)&&e.xp>0&&e.xp<=1000;
 if(e.kind==='evolve')return Number.isInteger(e.from)&&e.from>0&&validMon(e.mon)&&[2,4].includes(e.cost)&&['writing','silhouette'].includes(e.route);
 if(e.kind==='raidEvolve')return Number.isInteger(e.from)&&e.from>=1&&e.from<=1025&&validMon(e.mon)&&[2,4].includes(e.cost)&&e.mon.id!==e.from;
 if(e.kind==='upgrade')return Number.isInteger(e.monId)&&e.monId>0;
 if(e.kind==='avatar')return validAvatar(e.avatar);
 if(e.kind==='raidConfig')return Number.isSafeInteger(e.at)&&e.at>=0&&validConfigPatch(e.config);
 if(e.kind==='study')return ['solo','cooperative'].includes(e.mode)&&Array.isArray(e.stats)&&e.stats.length>=1&&e.stats.length<=128&&e.stats.every(validStudyStat);
 return false}
function addEvent(role,kind,fields,id=uid()){const e={id,at:Date.now(),kind,...fields};if(!validEvent(e))throw Error('저장할 기록이 올바르지 않아요.');merge(role,[e]);scheduleSync(role,kind==='raidConfig'?'config':'push');return e}
const ROSTER_ROUTES=['raid','writing','silhouette','evolved'];
const totalOf=p=>ROSTER_ROUTES.reduce((n,r)=>n+(p[r]||0),0);
const TRAINER_BADGES=[
 {level:5,icon:'🍀',name:'행운 훈장',benefit:'포획 확률 +5%p'},
 {level:10,icon:'🛡️',name:'수호 훈장',benefit:'레이드 최대 체력 +10'},
 {level:15,icon:'⚔️',name:'용기 훈장',benefit:'공격력 +10%'},
 {level:20,icon:'💎',name:'보물 훈장',benefit:'행운 결정 획득 확률 +7.5%p'},
 {level:25,icon:'⚡',name:'번개 훈장',benefit:'레이드 시작 에너지 +34%'},
 {level:30,icon:'👑',name:'마스터 훈장',benefit:'마스터 칭호'}
];
function nextTrainerXp(level){const l=Math.max(0,level-1);return 100+35*l+5*l*l}
function trainerProgress(oldXp,newXp){let level=1+Math.floor(oldXp/100),part=oldXp%100+newXp,needed=nextTrainerXp(level);while(part>=needed){part-=needed;level++;needed=nextTrainerXp(level)}return {level,xpPart:part,xpNeeded:needed}}
function trainerBenefits(level){return {catchBonus:level>=5?.05:0,hpBonus:level>=10?10:0,attackBonus:level>=15?1.1:1,lootBonus:level>=20?.075:0,energy:level>=25?34:0}}
function trainerBadges(level){return TRAINER_BADGES.filter(b=>level>=b.level)}
function project(list,role='dohu'){
 const map=new Map(),studyBuckets=new Map(),studySubjects={math:{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0},hangul:{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0},english:{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0},logic:{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0}},studyTotals={n:0,ok:0,sk:0,w:0,ms:0,maxMs:0},studyRecent=[];
 let xp=0,oldXp=0,newXp=0,wins=0,items=0,baseWriting=0,baseShadow=0,avatar=null,studySessions=0,soloSessions=0,coopSessions=0;
 const ensure=m=>{if(!map.has(m.id))map.set(m.id,{...cleanMon(m),writing:0,silhouette:0,raid:0,evolved:0,power:0,monXp:0});return map.get(m.id)};
 const sorted=Object.values(list||{}).filter(validEvent).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 for(const e of sorted){if(e.kind==='import')for(const m of e.items){const p=ensure(m);p[m.route]=Math.max(p[m.route],m.count)}
 if(e.kind==='itemImport'){baseWriting=Math.max(baseWriting,e.writing);baseShadow=Math.max(baseShadow,e.silhouette)}}
 items=baseWriting+baseShadow;
 for(const e of sorted){if(e.kind==='caught'){const p=ensure(e.mon);p[e.route]++;xp+=e.xp;if(e.xpVersion===2)newXp+=e.xp;else oldXp+=e.xp;if(e.reward===true)items++}else if(e.kind==='itemSpend'){items=Math.max(0,items-1)}else if(e.kind==='win'){xp+=e.xp;if(e.xpVersion===2)newXp+=e.xp;else oldXp+=e.xp;wins++}else if(e.kind==='train'){const p=map.get(e.monId);if(p&&totalOf(p)>0)p.monXp+=e.xp}
 else if(e.kind==='evolve'){const p=map.get(e.from);if(p&&p[e.route]>=e.cost+1){p[e.route]-=e.cost;const next=ensure(e.mon);next[e.route]++;next.monXp=Math.max(next.monXp,p.monXp)}}
 else if(e.kind==='raidEvolve'){const p=map.get(e.from);if(p&&totalOf(p)>=e.cost+1){let left=e.cost;for(const route of ROSTER_ROUTES){const used=Math.min(left,p[route]);p[route]-=used;left-=used}const next=ensure(e.mon);next[e.via==='unified'?'evolved':'raid']++;next.monXp=Math.max(next.monXp,p.monXp)}}
 else if(e.kind==='upgrade'){const p=map.get(e.monId);if(p&&totalOf(p)>1){const route=ROSTER_ROUTES.find(k=>p[k]>0);p[route]--;p.power++}}
 else if(e.kind==='avatar'){avatar=cleanAvatar(role,e.avatar)}
 else if(e.kind==='study'){
  studySessions++;if(e.mode==='solo')soloSessions++;else coopSessions++;
  let sn=0,sok=0,ssk=0,sw=0,sms=0;
  for(const st of e.stats){
   const bk=st.k+'|'+st.l+'|'+st.h;
   let b=studyBuckets.get(bk);
   if(!b){b={s:st.s,k:st.k,label:STUDY_TYPES[st.k][1],l:st.l,h:st.h,n:0,ok:0,sk:0,w:0,ms:0,maxMs:0};studyBuckets.set(bk,b)}
   b.n+=st.n;b.ok+=st.ok;b.sk+=st.sk;b.w+=st.w;b.ms+=st.ms;b.maxMs=Math.max(b.maxMs,st.maxMs);
   const sb=studySubjects[st.s];sb.n+=st.n;sb.ok+=st.ok;sb.sk+=st.sk;sb.w+=st.w;sb.ms+=st.ms;sb.maxMs=Math.max(sb.maxMs,st.maxMs);
   studyTotals.n+=st.n;studyTotals.ok+=st.ok;studyTotals.sk+=st.sk;studyTotals.w+=st.w;studyTotals.ms+=st.ms;studyTotals.maxMs=Math.max(studyTotals.maxMs,st.maxMs);
   sn+=st.n;sok+=st.ok;ssk+=st.sk;sw+=st.w;sms+=st.ms;
  }
  studyRecent.push({id:e.id,at:e.at,mode:e.mode,n:sn,ok:sok,sk:ssk,w:sw,ms:sms});
 }}
 const study={sessions:studySessions,soloSessions,coopSessions,totals:studyTotals,subjects:studySubjects,buckets:[...studyBuckets.values()],recent:studyRecent.slice(-12)};
 return {xp,wins,items,...trainerProgress(oldXp,newXp),avatar:cleanAvatar(role,avatar),study,roster:[...map.values()].filter(m=>totalOf(m)>0).map(m=>({...m,count:totalOf(m),monLevel:1+Math.floor(m.monXp/80)})).sort((a,b)=>a.id-b.id)}
}
const profile=role=>project(events()[role],role);
function legacyItems(){const items=[];for(const route of ['writing','silhouette'])for(const m of getCatchCollection(route)){if(validMon(m)&&Number.isSafeInteger(m.count)&&m.count>0)items.push({...cleanMon(m),route,count:m.count})}return items}
function importedHere(role){const mark=settings().imported[role];return mark===true?Object.values(events()[role]||{}).some(e=>e.kind==='import'&&e.items.length):!!mark}
function importLegacy(role){const cfg=settings();if(importedHere(role))throw Error('이 기기에서 이미 가져왔어요.');const items=legacyItems();if(!items.length)throw Error('이 기기에 기존 포획 기록이 없어요. 포켓몬을 잡은 원래 기기에서 가져오기를 실행하세요.');
 const e=addEvent(role,'import',{items});cfg.imported[role]=e.id;saveSettings(cfg);return {species:new Set(items.map(m=>m.id)).size,total:items.reduce((n,m)=>n+m.count,0)}}
function importExisting(role){const cfg=settings();const other=ROLES.find(r=>r!==role);if(importedHere(other)&&!importedHere(role))throw Error('이 기기의 공용 기록은 이미 '+NAMES[other]+'에게 이전했어요. 원본은 기존 기록·백업에 남아 있어요.');let result={species:0,total:0};if(!importedHere(role)&&legacyItems().length)result=importLegacy(role);const now=settings();if(!now.itemImported?.[role]){const writing=getCatchItems('writing'),silhouette=getCatchItems('silhouette');if(writing||silhouette)addEvent(role,'itemImport',{writing,silhouette});now.itemImported={...now.itemImported,[role]:true};saveSettings(now)}return result}
function legacyPending(role){const cfg=settings();if(ROLES.some(r=>r!==role&&importedHere(r))&&!importedHere(role))return false;return (!importedHere(role)&&legacyItems().length>0)||(!cfg.itemImported?.[role]&&(getCatchItems('writing')>0||getCatchItems('silhouette')>0))}
function needsLegacyRecovery(role){const cfg=settings();return !cfg.accounts?.[role]||cfg.verifiedAccounts?.[role]!==cfg.accounts[role]||legacyPending(role)}
function offerLegacy(role){if(!ROLES.includes(role))return;const cfg=settings();if(ROLES.some(importedHere)||!legacyItems().length||cfg.legacyAsked?.[role])return;if(confirm('이 기기의 기존 포획 목록은 아이 구분 없이 저장되어 있어요. 보호자가 '+NAMES[role]+'의 기록임을 확인했다면 가져올까요?')){try{importExisting(role)}catch(e){alert(e.message)}}else{const now=settings();now.legacyAsked={...now.legacyAsked,[role]:true};saveSettings(now)}}
function collectionFor(role){return profile(role).roster}
function itemsFor(role){return profile(role).items}
function captureFor(role,id,name,route,reward=false){try{addEvent(role,'caught',{mon:{id,name},route,xp:0,reward:!!reward});return {saved:true,reward:!!reward}}catch(e){console.warn(e);return {saved:false,reward:false}}}
function spendFor(role){if(itemsFor(role)<1)return false;try{const at=Object.values(events()[role]||{}).reduce((n,e)=>Math.max(n,e.at+1),Date.now());addEvent(role,'itemSpend',{at});return true}catch{return false}}
function routeLabel(m){return ['손글씨 '+m.writing,'그림자 '+m.silhouette,'레이드 '+m.raid,...(m.evolved?['진화 '+m.evolved]:[])].join(' · ')}
function legacyCaught(id,name,route){try{const role=settings().active;if(ROLES.includes(role)&&importedHere(role))addEvent(role,'caught',{mon:{id,name},route,xp:0})}catch(e){console.warn('Raid profile record not saved',e)}}
function legacyEvolved(from,target,route){try{const role=settings().active;if(ROLES.includes(role)&&importedHere(role))addEvent(role,'evolve',{from,mon:cleanMon(target),route,cost:target.mega?4:2})}catch(e){console.warn('Raid profile evolution not saved',e)}}
const codeText=raw=>String(raw||'').toUpperCase().replace(/[\s-]/g,'');
const validCode=c=>/^[A-HJ-NP-Z2-9]{12}(?:[A-HJ-NP-Z2-9]{8})?$/.test(c);
const generateCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>ALPHABET[x&31]).join('').match(/.{4}/g).join('-');
const enc=new TextEncoder(),dec=new TextDecoder();
const digest=async text=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(text)));
const hex=a=>Array.from(a,v=>v.toString(16).padStart(2,'0')).join('');
const base64=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function credentials(code){if(!validCode(code))throw Error('부모용 연결 코드를 확인해 주세요.');return {lookup:hex(await digest('raid-lookup-v1:'+code)),key:await crypto.subtle.importKey('raw',await digest('raid-encryption-v1:'+code),'AES-GCM',false,['encrypt','decrypt'])}}
async function seal(e,key){const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(e.id)},key,enc.encode(JSON.stringify(e)));return {id:e.id,iv:base64(iv),data:base64(new Uint8Array(data))}}
async function unseal(e,key){try{const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:enc.encode(e.id)},key,unb64(e.data));const v=JSON.parse(dec.decode(data));return v.id===e.id&&validEvent(v)?v:null}catch{return null}}
// V126: retain the existing Worker API, but separate uploads from expensive
// full KV scans. Persist acknowledgement IDs and the scan cooldown per account.
const syncState={dohu:'연결 안 됨',minhu:'연결 안 됨'},syncBusy={},syncTimers={},syncAgain={},syncModes={},syncFullRuns={},syncMetaCache={};
const SYNC_META='familyRaidSyncMetaV1:',PULL_PAGE_MS=15*60*1000,PUSH_DELAY_MS=8000,AUTO_TICK_MS=60000;
function readSyncMeta(role,lookup){
 const disk=read(SYNC_META+role,{}),mem=syncMetaCache[role],d=disk?.lookup===lookup?disk:null,m=mem?.lookup===lookup?mem:null;
 const old=m&&(!d||(m.updatedAt||0)>=(d.updatedAt||0))?m:d;
 const known=new Set([...(Array.isArray(d?.acked)?d.acked:[]),...(Array.isArray(m?.acked)?m.acked:[])].filter(x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x)));
 return {lookup,initialized:old?.initialized===true,lastPull:Number(old?.lastPull)||0,nextPull:Number(old?.nextPull)||0,retryUntil:Number(old?.retryUntil)||0,failures:Math.max(0,Number(old?.failures)||0),lastPages:Math.max(1,Number(old?.lastPages)||1),acked:[...known]};
}
function saveSyncMeta(role,meta){
 const next={...meta,updatedAt:Date.now(),acked:[...new Set(meta.acked)]};
 syncMetaCache[role]=next;try{localStorage.setItem(SYNC_META+role,JSON.stringify(next))}catch(e){console.warn('Sync checkpoint not persisted',e)}
}
function autoSyncRoles(){const active=activeRole();return active?[active]:ROLES.filter(r=>!!settings().codes[r])}
function nextPullDelay(pages){return PULL_PAGE_MS*Math.max(1,pages)}
async function req(path,body){const r=await fetch(URL+'/v2/raid/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(r.status===404)throw Error('레이드 서버 업데이트 필요');if(!r.ok){const e=Error('서버 오류 '+r.status);e.status=r.status;throw e}return r.json()}
function sync(role,mode='full'){
 if(!ROLES.includes(role))return Promise.resolve(false);
 const code=codeText(settings().codes[role]);if(!code)return Promise.resolve(false);
 if(syncBusy[role]){
  if(mode==='full'&&syncModes[role]!=='full'){const n=syncFullRuns[role]||0;return syncBusy[role].then(ok=>(syncFullRuns[role]||0)>n?ok:sync(role,'full'))}
  if(mode!=='full')syncAgain[role]=true;return syncBusy[role]
 }
 syncModes[role]=mode;
 const task=(async()=>{
 let changed=false,meta=null,full=false,unreadable=0,pages=0;
 const assertConnection=()=>{if(codeText(settings().codes[role])!==code)throw Error('계정 연결이 변경되었어요.')};
 try{
  const {lookup,key}=await credentials(code);assertConnection();meta=readSyncMeta(role,lookup);
  const now=Date.now(),auto=mode!=='full';
  if(auto&&now<meta.retryUntil)return false;
  // The very first scan must reconcile V125 and older local data before
  // uploading it. Later writes are sent directly without any KV list/read.
  full=!auto||!meta.initialized||now>=meta.nextPull;syncModes[role]=full?'full':'push';if(full)syncFullRuns[role]=(syncFullRuns[role]||0)+1;
  const acked=new Set(meta.acked);
  let local=Object.values(events()[role]||{}).filter(e=>!acked.has(e.id));
  if(!full&&!local.length){
   if(syncState[role]==='연결 안 됨'){syncState[role]='연결됨 · 다음 자동 조회 대기';refreshSync()}
   return true
  }
  syncState[role]=full?'동기화 중…':'새 기록 저장 중…';refreshSync();
  if(full){
   let cursor='';const before=events()[role]||{};
   do{
    assertConnection();const r=await req('pull',{key:lookup,cursor});assertConnection();
    if(!Array.isArray(r.events))throw Error('서버 응답을 확인해 주세요.');
    for(const envelope of r.events){const val=await unseal(envelope,key);if(val){assertConnection();if(!before[val.id])changed=true;merge(role,[val]);acked.add(val.id)}else unreadable++}
    cursor=r.cursor||'';if(++pages>100)throw Error('기록이 많아요. 다시 동기화하세요.')
   }while(cursor);
   meta.initialized=true;meta.lastPull=Date.now();meta.lastPages=pages;meta.nextPull=meta.lastPull+nextPullDelay(pages);
   meta.acked=[...acked];saveSyncMeta(role,meta);
   local=Object.values(events()[role]||{}).filter(e=>!acked.has(e.id))
  }
  let sent=0;
  for(let i=0;i<local.length;){
   const batch=[];let bytes=0;
   while(i<local.length&&batch.length<8){const e=await seal(local[i],key),n=e.data.length+180;if(batch.length&&bytes+n>480000)break;batch.push(e);bytes+=n;i++}
   assertConnection();await req('push',{key:lookup,events:batch});assertConnection();
   batch.forEach(e=>acked.add(e.id));sent+=batch.length;meta.acked=[...acked];saveSyncMeta(role,meta)
  }
  meta.failures=0;meta.retryUntil=0;saveSyncMeta(role,meta);
  if(full){
   const p=profile(role),n=p.roster.reduce((a,m)=>a+m.count,0);
   syncState[role]=(unreadable?'일부 기록 판독 불가 · ':'')+(n?'동기화 확인 · '+p.roster.length+'종 '+n+'마리':'연결됨 · 포획 기록 0마리');
   if(!unreadable){const now=settings();if(now.accounts?.[role]&&codeText(now.codes[role])===code&&now.verifiedAccounts?.[role]!==now.accounts[role]){now.verifiedAccounts={...now.verifiedAccounts,[role]:now.accounts[role]};saveSettings(now)}}
  }else syncState[role]='새 기록 저장 완료 · 자동 조회 대기';
  if(sent&&full)syncState[role]+=' · 저장 완료, 다른 기기 반영 대기';
  return unreadable===0
 }catch(e){
  if(meta&&codeText(settings().codes[role])===code){
   meta.failures=Math.min(10,meta.failures+1);
   const limited=e.status===429||e.status===503,base=limited?15*60000:2*60000,cap=limited?60*60000:30*60000;
   meta.retryUntil=Date.now()+Math.min(cap,base*2**(meta.failures-1));saveSyncMeta(role,meta)
  }
  syncState[role]='로컬 보존 · '+(e.message||'연결 대기')+' · 자동 재시도 대기';return false
 }finally{
  refreshSync();if(changed&&root&&!battle&&!busy){const c=root.querySelector('.raidUnifiedList');if(c)renderCollection(c.dataset.collectionRole);else if(parentUnlocked&&root.querySelector('[data-study-current="'+role+'"]'))renderStudyStats(role);else if(root.querySelector('.raidRaidLobby')&&!root.querySelector('.raidAccountForm'))renderLobby()}
 }
 })();syncBusy[role]=task;task.finally(()=>{if(syncBusy[role]===task){delete syncBusy[role];delete syncModes[role];if(syncAgain[role]){delete syncAgain[role];scheduleSync(role,'push')}}});return task
}
function scheduleSync(role,reason='auto'){
 if(!ROLES.includes(role)||!settings().codes[role])return;
 clearTimeout(syncTimers[role]);syncTimers[role]=setTimeout(()=>{delete syncTimers[role];return sync(role,'auto')},reason==='push'?PUSH_DELAY_MS:600)
}
function studySummaryText(role,p=profile(role)){const st=p.study.totals,tn=roleTuning(role),summary=st.n?('누적 '+st.n+'문제 · 정답률 '+Math.round(st.ok*100/st.n)+'% · 평균 '+(st.ms/st.n/1000).toFixed(1)+'초 · 오답 '+st.w+'회'):'아직 레이드 풀이 기록이 없어요.';return summary+(tn.counterScale!==1||tn.attackScale!==1?' · 반격 '+Math.round(tn.counterScale*100)+'% · 공격 '+Math.round(tn.attackScale*100)+'%':'')}
function refreshSync(){if(!root)return;for(const role of ROLES){const el=root.querySelector('[data-raid-sync="'+role+'"]');if(el)el.textContent=syncState[role];const recovery=root.querySelector('[data-legacy-recovery="'+role+'"]');if(recovery)recovery.hidden=!needsLegacyRecovery(role);const owned=root.querySelector('[data-parent-owned="'+role+'"]'),study=root.querySelector('[data-parent-study="'+role+'"]');if(owned||study){const p=profile(role);if(owned)owned.textContent='보유 '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리';if(study)study.textContent=studySummaryText(role,p)}
 const subject=root.querySelector('[data-config-subject="'+role+'"]'),level=root.querySelector('[data-config-level="'+role+'"]');
 if(subject||level){const cfg=roleConfig(role);if(subject)subject.value=cfg.subject;if(level)level.value=String(cfg.level);for(const ck of root.querySelectorAll?.('[data-type-role=+role+]')||[])ck.checked=cfg.questionTypes.includes(ck.dataset.questionType)}
 }}
window.addEventListener('online',()=>autoSyncRoles().forEach(scheduleSync));window.addEventListener('storage',e=>{if(e.key?.startsWith(STORE))refreshSync()});
setInterval(()=>{if(!document.hidden)autoSyncRoles().forEach(r=>sync(r,'auto'))},AUTO_TICK_MS);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)autoSyncRoles().forEach(scheduleSync)});
window.addEventListener('focus',()=>autoSyncRoles().forEach(scheduleSync));
setTimeout(()=>autoSyncRoles().forEach(scheduleSync),1000);

function art(m){const el=$r('img','raidArt');el.alt=m.name;el.draggable=false;el.src=catchImage(m.id);el.onerror=()=>{el.onerror=()=>{el.removeAttribute('src')};el.src='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'+m.id+'.png'};return el}
const random=n=>Math.floor(Math.random()*n),pick=a=>a[random(a.length)],range=(a,b)=>a+random(b-a+1);
const KOREAN_WORDS=['나무','바다','하늘','사과','구름','도토리','연필','토끼','모자','우유','오이','고기','기차','바지','구두','아기','하마','바람','가방','꽃다발','강아지','고양이','거북이','나비','오리','병아리','기린','코끼리','여우','사자','호랑이','다람쥐','개구리','물고기','해바라기','민들레','장미','딸기','바나나','포도','수박','참외','귤나무','복숭아','감자','고구마','옥수수','당근','토마토','오렌지','주스','요구르트','치즈','빵집','달걀','숟가락','젓가락','냄비','그릇','접시','컵받침','신발','양말','장갑','우산','시계','의자','책상','이불','베개','친구','학교','놀이터','운동장','자동차','버스','비행기','자전거','신호등','무지개','구급차','눈사람','바닷가','모래성','연못','폭포','별자리','나침반','풍선','비눗방울','색연필','공룡','기타','피아노','종이','상자','수건','비누','거울','도서관','우체국','공원'];
const ENGLISH_WORDS=['cat','dog','sun','hat','pen','cup','box','pig','bed','map','fish','bird','bat','rat','fox','hen','cow','duck','frog','bear','lion','wolf','goat','ship','boat','bus','car','van','bike','ball','doll','kite','book','bag','desk','door','bell','lamp','sock','shoe','coat','cake','milk','rice','corn','pear','plum','bean','egg','jam','leaf','tree','rain','snow','star','moon','sand','rock','hill','park','hand','foot','nose','chin','ear','eye','leg','arm','red','blue','pink','green','gold','ring','coin','flag','gift','drum','song','nest','net','web','seed','rose','pond','lake','wind','rope','tent','fork','spoon','plate','train','plane','apple','grape','melon','lemon','tiger','zebra','panda'];
const HANGUL_PICTURES=[
 ['🍎','사과','과일'],['🍌','바나나','과일'],['🍓','딸기','과일'],['🍉','수박','과일'],['🍇','포도','과일'],['🍑','복숭아','과일'],['🍊','오렌지','과일'],
 ['🐶','강아지','동물'],['🐱','고양이','동물'],['🐰','토끼','동물'],['🦁','사자','동물'],['🐯','호랑이','동물'],['🐘','코끼리','동물'],['🦒','기린','동물'],['🐸','개구리','동물'],['🐢','거북이','동물'],['🦋','나비','동물'],['🦆','오리','동물'],['🦊','여우','동물'],['🦖','공룡','동물'],
 ['🚗','자동차','탈것'],['🚌','버스','탈것'],['🚂','기차','탈것'],['✈️','비행기','탈것'],['🚲','자전거','탈것'],
 ['🌳','나무','자연'],['🌊','바다','자연'],['☁️','구름','자연'],['🌈','무지개','자연'],['🌹','장미','자연'],['🌻','해바라기','자연'],
 ['☂️','우산','물건'],['🎩','모자','물건'],['👟','신발','물건'],['✏️','연필','물건'],['🎒','가방','물건'],['⌚','시계','물건'],['🪑','의자','물건'],['🎹','피아노','악기'],['🎸','기타','악기'],
 ['🥛','우유','음식'],['🧀','치즈','음식'],['🥕','당근','채소'],['🍅','토마토','채소'],['🌽','옥수수','채소'],['🥔','감자','채소']
];
const ENGLISH_PICTURES=[
 ['🍎','apple','사과'],['🐱','cat','고양이'],['🐶','dog','강아지'],['☀️','sun','해'],['🎩','hat','모자'],['✏️','pen','펜'],
 ['🐟','fish','물고기'],['🐦','bird','새'],['🦊','fox','여우'],['🐮','cow','소'],['🦆','duck','오리'],['🐸','frog','개구리'],
 ['🐻','bear','곰'],['🦁','lion','사자'],['🚌','bus','버스'],['🚗','car','자동차'],['🚲','bike','자전거'],['⚽','ball','공'],
 ['📖','book','책'],['🎒','bag','가방'],['🚪','door','문'],['🔔','bell','종'],['🧦','sock','양말'],['👟','shoe','신발'],
 ['🎂','cake','케이크'],['🥛','milk','우유'],['🌽','corn','옥수수'],['🍐','pear','배'],['🥚','egg','달걀'],['🌳','tree','나무'],
 ['🌧️','rain','비'],['⭐','star','별'],['🌙','moon','달'],['🐯','tiger','호랑이'],['🐼','panda','판다'],['🍇','grape','포도'],['🍋','lemon','레몬']
];
function leadConsonant(ch){const n=ch.codePointAt(0)-0xac00;return n>=0&&n<=11171?CATCH_JAMO_INITIAL[Math.floor(n/588)]:ch}
const JKEY=[...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ'];
const NKEY=[...'1234567890'],EKEY=[...'abcdefghijklmnopqrstuvwxyz'];
function jamo(word){return [...word].flatMap(c=>{const n=c.codePointAt(0)-0xac00;return n>=0&&n<=11171?[CATCH_JAMO_INITIAL[Math.floor(n/588)],CATCH_JAMO_VOWEL[Math.floor(n%588/28)],CATCH_JAMO_FINAL[n%28]].filter(Boolean):[c]}).join('')}
function shuffled(a){const out=[...a];for(let i=out.length-1;i>0;i--){const j=random(i+1);[out[i],out[j]]=[out[j],out[i]]}return out}
function smallKeys(correct,pool,n=8){return shuffled([correct,...shuffled([...new Set(pool)].filter(x=>x!==correct)).slice(0,n-1)])}
const COMPOUND_KEYS={'ㅘ':'ㅗㅏ','ㅙ':'ㅗㅐ','ㅚ':'ㅗㅣ','ㅝ':'ㅜㅓ','ㅞ':'ㅜㅔ','ㅟ':'ㅜㅣ','ㅢ':'ㅡㅣ','ㄳ':'ㄱㅅ','ㄵ':'ㄴㅈ','ㄶ':'ㄴㅎ','ㄺ':'ㄹㄱ','ㄻ':'ㄹㅁ','ㄼ':'ㄹㅂ','ㄽ':'ㄹㅅ','ㄾ':'ㄹㅌ','ㄿ':'ㄹㅍ','ㅀ':'ㄹㅎ','ㅄ':'ㅂㅅ'};
const JOIN_KEYS=Object.fromEntries(Object.entries(COMPOUND_KEYS).map(([k,v])=>[v,k]));
function expandKeys(str){return [...str].map(c=>COMPOUND_KEYS[c]||c).join('')}
function composeJamo(chars){const a=[...chars],i=CATCH_JAMO_INITIAL.indexOf(a[0]);let vowel=a[1],pos=2;if(a.length<2||i<0||!CATCH_JAMO_VOWEL.includes(vowel))return chars;const v2=JOIN_KEYS[vowel+(a[pos]||'')];if(CATCH_JAMO_VOWEL.includes(v2)){vowel=v2;pos++}let tail='',candidate=a[pos];if(candidate&&CATCH_JAMO_FINAL.includes(candidate)){tail=candidate;pos++;const t2=JOIN_KEYS[tail+(a[pos]||'')];if(CATCH_JAMO_FINAL.includes(t2)&&t2){tail=t2;pos++}}return String.fromCodePoint(0xac00+i*588+CATCH_JAMO_VOWEL.indexOf(vowel)*28+CATCH_JAMO_FINAL.indexOf(tail))+a.slice(pos).join('')}
const KO_ROWS=['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ','ㅁㄴㅇㄹㅎㅗㅓㅏㅣ','ㅋㅌㅊㅍㅠㅜㅡ'],KO_SHIFT=['ㅃㅉㄸㄲㅆㅛㅕㅑㅒㅖ',KO_ROWS[1],KO_ROWS[2]],EN_ROWS=['qwertyuiop','asdfghjkl','zxcvbnm'];
function displaySyllables(input,sizes){let offset=0;return sizes.map(n=>{const part=input.slice(offset,offset+n);offset+=n;return composeJamo(part)})}
function choiceQuestion(type,title,visual,answer,options,extra={}){return {typeKey:type,title,visual,answer:String(answer),keys:shuffled(options.map(String)),choiceOnly:true,prompt:title.endsWith('찾아요')||title.endsWith('일까요?')?title:title+'. 알맞은 답을 골라요.',...extra}}
function extraQuestion(type,role,easy,avoidWords){
 const young=role==='minhu';
 const q=(title,visual,answer,keys,extra)=>choiceQuestion(type,title,visual,answer,keys,extra);
 if(type==='math:picture'){const a=range(1,5),b=range(1,5),sub=a>=b&&random(2)===0,ans=sub?a-b:a+b;return {typeKey:type,title:sub?'그림 빼기':'그림 더하기',visual:'●'.repeat(a)+(sub?' − ':' + ')+'●'.repeat(b)+' = ?',answer:String(ans),keys:NKEY,prompt:sub?'그림을 빼면 몇 개가 남나요?':'두 그림을 합하면 모두 몇 개인가요?'}}
 if(type==='math:clock'){const n=range(1,12),clocks=[...'🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛'];return q('몇 시일까요?',clocks[n-1],n+'시',smallKeys(n+'시',Array.from({length:12},(_,i)=>(i+1)+'시'),4))}
 if(type==='hangul:same'){const c=pick([...new Set(KOREAN_WORDS.join(''))]);return q('같은 글자를 찾아요',c,c,smallKeys(c,[...new Set(KOREAN_WORDS.join(''))],4))}
 if(type==='hangul:opposite'){const [a,b]=pick([['크다','작다'],['높다','낮다'],['길다','짧다'],['많다','적다'],['뜨겁다','차갑다'],['빠르다','느리다'],['밝다','어둡다']]);return q('반대말을 찾아요',a+' ↔ ?',b,smallKeys(b,['크다','작다','높다','낮다','길다','짧다','많다','적다','뜨겁다','차갑다','빠르다','느리다','밝다','어둡다'].filter(x=>x!==a),4))}
 if(type==='hangul:spelling'){const [a,b]=pick([['사과','사꽈'],['나무','나므'],['강아지','강아쥐'],['바다','바따'],['토끼','토기'],['연필','연필ㄹ'],['우유','우유ㅜ']]);return q('바른 글자를 찾아요','두 글자 중 맞는 것을 골라요',a,[a,b])}
 if(type==='english:case'){const wantUpper=random(2)===0,c=pick(EKEY),ans=wantUpper?c.toUpperCase():c,other=pick(EKEY.filter(k=>k!==c));return q(wantUpper?'대문자를 찾아요':'소문자를 찾아요','?',ans,[ans,wantUpper?other:other.toUpperCase()],{caseSensitive:true})}
 if(type==='english:recognize'){const c=pick(EKEY),upper=random(2)===0,pool=upper?EKEY.map(x=>x.toUpperCase()):EKEY,ans=upper?c.toUpperCase():c;return q('같은 알파벳을 찾아요',ans,ans,smallKeys(ans,pool,4),{caseSensitive:true})}
 if(type==='english:link'){const avail=ENGLISH_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:ENGLISH_PICTURES);return q('그림에 맞는 영어 단어',item[0],item[1],smallKeys(item[1],ENGLISH_PICTURES.map(x=>x[1]),3),{word:item[1],link:{emoji:item[0],word:item[1]},prompt:'그림에 알맞은 영어 단어를 골라요.'})}
 if(type==='english:order'){const [emoji,w]=pick(ENGLISH_PICTURES.filter(x=>x[1].length<=5)),j=range(0,w.length-2),a=[...w];[a[j],a[j+1]]=[a[j+1],a[j]];return q('올바른 글자 순서',emoji+' '+shuffled([...w]).join(' '),w,smallKeys(w,[a.join(''),[...w].reverse().join(''),...ENGLISH_WORDS.filter(x=>x.length===w.length)],4))}
 if(type==='english:color'){const colors=[['🟥','red'],['🟦','blue'],['🟩','green'],['🟨','yellow'],['🟪','purple'],['⬛','black'],['⬜','white']],[icon,w]=pick(colors);return q('무슨 색일까요?',icon,w,smallKeys(w,colors.map(x=>x[1]),3))}
 const shapes=['🔴','🟡','🔵','🟩','🔺','⭐','🔷','🟣'],[a,b,c]=shuffled(shapes);
 if(type==='logic:pattern'){const pattern=young||easy?[a,b]:[a,b,c],offset=range(0,pattern.length-1),seq=Array.from({length:5},(_,i)=>pattern[(i+offset)%pattern.length]),ans=seq.pop();return q('다음 그림을 찾아요',seq.join(' ')+' ?',ans,smallKeys(ans,shapes,4))}
 if(type==='logic:odd'){return q('다른 그림을 찾아요',shuffled([a,a,a,b]).join(' '),b,[a,b,c])}
 if(type==='logic:memory'){const sequence=shuffled(shapes).slice(0,easy?2:3),ans=sequence.join(' ');return q('그림 순서 기억하기',ans,ans,[ans,sequence.slice().reverse().join(' '),[...sequence.slice(1),sequence[0]].join(' ')].filter((x,i,arr)=>arr.indexOf(x)===i),{memory:true,prompt:'그림 순서를 잘 보고 기억해요.'})}
 if(type==='logic:size'){const options=['작은 원','큰 원'];return q('더 '+(random(2)?'큰':'작은')+' 원을 찾아요','●　⬤',options[0],options,{sizeChoice:true})}
 if(type==='logic:match')return q('같은 그림을 찾아요',a,a,smallKeys(a,shapes,4))
 return null
}
function question(role,config,avoidWords=[],forcedType=null){const young=role==='minhu',easy=Number(config.level||1)===1,type=STUDY_TYPE_KEYS.has(forcedType)?forcedType:pick(enabledQuestionTypes(role,config)),subject=STUDY_TYPES[type][0];
 if(type){const extra=extraQuestion(type,role,easy,avoidWords);if(extra){if(extra.sizeChoice)extra.answer=extra.title.includes('큰')?'큰 원':'작은 원';return extra}}
 if(subject==='math'){
  const mType=type||(easy?pick(['math:count','math:compare','math:seq','math:mul']):pick(['math:calc','math:blank','math:compare','math:seq','math:mul']));
  if(mType==='math:count'){const n=range(1,10);return {typeKey:'math:count',title:'개수 세기',visual:Array(n).fill('●').join(' '),answer:String(n),keys:NKEY,prompt:'동그라미가 몇 개인지 세어 보세요.'}}
  if(mType==='math:compare'){const hi=young?8:easy?10:20,a=range(1,hi);let b=range(1,hi);while(b===a)b=range(1,hi);const bigger=random(2)===0,ans=String(bigger?Math.max(a,b):Math.min(a,b));return {typeKey:'math:compare',title:bigger?'더 큰 수 찾기':'더 작은 수 찾기',visual:a+'  🆚  '+b,answer:ans,keys:shuffled([String(a),String(b)]),prompt:bigger?'두 수 중에서 더 큰 수를 골라요.':'두 수 중에서 더 작은 수를 골라요.'}}
  if(mType==='math:seq'){const step=young?1:easy?pick([1,2]):pick([2,3,4,5,-2,-3]),maxV=young?8:easy?10:30,minStart=step>0?1:1-step*3,maxStart=step>0?maxV-step*3:maxV,start=range(minStart,Math.max(minStart,maxStart)),seq=[0,1,2,3].map(i=>start+i*step),slot=young?3:pick([2,3]),ans=seq[slot],shown=seq.map((v,i)=>i===slot?'?':String(v)).join(' → ');return {typeKey:'math:seq',title:'규칙 찾기',visual:shown,answer:String(ans),keys:NKEY,prompt:'숫자 규칙을 보고 물음표에 알맞은 수를 찾아요.'}}
  if(mType==='math:mul'){if(easy){const a=range(2,4),b=range(2,a===2?5:a===3?4:3);return {typeKey:'math:mul',title:'묶어 세기',visual:Array(b).fill('●'.repeat(a)).join('  '),answer:String(a*b),keys:NKEY,prompt:a+'개씩 '+b+'묶음이에요. 모두 몇 개인지 찾아요.'}}const a=range(2,9),b=range(2,9);return {typeKey:'math:mul',title:'곱셈하기',visual:a+' × '+b+' = ?',answer:String(a*b),keys:NKEY,prompt:'곱셈을 계산해서 알맞은 수를 찾아요.'}}
  const max=young?10:20,a=range(1,max-2),b=range(1,max-a),form=mType==='math:blank'?2:random(2);
  return {typeKey:form===2?'math:blank':'math:calc',title:form===2?'빈칸 채우기':'계산하기',visual:form===0?(a+b)+' − '+b+' = ?':form===1?a+' + '+b+' = ?':(a+b)+' = '+a+' + ?',answer:String(form===0?a:form===1?a+b:b),keys:NKEY,prompt:'물음표에 알맞은 숫자를 찾아 보세요.'}
 }
 if(subject==='english'){
  const eType=type||((young||easy)?pick(['english:match','english:next','english:picture']):pick(['english:word','english:picture','english:next']));
  if(eType==='english:next'&&young){const i=range(0,24),c=EKEY[i].toUpperCase(),answer=EKEY[i+1].toUpperCase();return choiceQuestion(eType,'다음 알파벳을 찾아요',c+' → ?',answer,smallKeys(answer,EKEY.map(x=>x.toUpperCase()),4),{caseSensitive:true,prompt:'다음 알파벳을 찾아요.'})}
  if(eType==='english:match'||eType==='english:next'){const i=range(0,24),c=EKEY[i],same=eType==='english:match',answer=same?c:EKEY[i+1];return {typeKey:eType,title:same?'같은 글자':'다음 글자',visual:(same?c.toUpperCase():c)+' → ?',answer,keys:smallKeys(answer,EKEY),prompt:same?'대문자와 같은 소문자를 찾아요.':'다음 알파벳을 찾아요.'}}
  if(eType==='english:picture'){const avail=ENGLISH_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:ENGLISH_PICTURES);return {typeKey:'english:picture',title:'그림 첫 알파벳',emoji:item[0],word:item[1],visual:item[1].toUpperCase()+' → 첫 글자 ?',answer:item[1][0],keys:(young||easy)?smallKeys(item[1][0],EKEY):EKEY,listen:item[1],lang:'en-US'}}
  const pictured=ENGLISH_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(pictured.length?pictured:ENGLISH_PICTURES),w=item[1],i=range(0,w.length-1);
  return {typeKey:'english:word',title:'그림 보고 단어 완성',emoji:item[0],word:w,visual:item[2]+' · '+w.slice(0,i)+'_'+w.slice(i+1),answer:w[i],keys:EKEY,listen:w,lang:'en-US'}
 }
 const hType=type||((young||easy)?pick(['hangul:jamo','hangul:emoji','hangul:initial']):pick(['hangul:word','hangul:emoji','hangul:initial']));
 if(hType==='hangul:emoji'){
  const avail=HANGUL_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:HANGUL_PICTURES),w=item[1];
  if(young||easy){const task=catchJamoTask(w[0],0),missing=task.parts.find(p=>p.missing),jpool=missing.area==='vowel'?CATCH_JAMO_VOWEL:missing.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;return {typeKey:'hangul:emoji',title:'그림 보고 빈칸',emoji:item[0],visual:w,word:w,target:0,task,answer:task.expected,keys:smallKeys(task.expected,jpool),listen:w+'. 그림을 보고 빈칸에 맞는 글자를 골라요.'}}
  return {typeKey:'hangul:emoji',title:'그림 보고 쓰기',emoji:item[0],word:w,visual:item[2],answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],listen:item[2]+'. '+w+'.'}
 }
 if(hType==='hangul:initial'){
  const avail=HANGUL_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:HANGUL_PICTURES),w=item[1];
  if(young||easy){const lead=leadConsonant(w[0]);return {typeKey:'hangul:initial',title:'첫 자음 찾기',emoji:item[0],word:w,visual:w+' → 첫 자음 ?',answer:lead,jamoPool:'initial',keys:smallKeys(lead,CATCH_JAMO_INITIAL),listen:w+'. 첫 번째 자음을 골라요. '+w+'.'}}
  return {typeKey:'hangul:initial',title:'초성 퀴즈',emoji:item[0],word:w,visual:item[2]+' · '+[...w].map(leadConsonant).join(' '),answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],listen:item[2]+'. 초성 힌트를 보고 단어를 맞혀요.'}
 }
 const pictured=HANGUL_PICTURES.filter(x=>!avoidWords.includes(x[1])),pic=young?pick(pictured.length?pictured:HANGUL_PICTURES):null,pool=KOREAN_WORDS.filter(x=>!avoidWords.includes(x)),w=pic?pic[1]:pick(pool.length?pool:KOREAN_WORDS);
 if(hType==='hangul:jamo'){const target=random(w.length),ch=w[target],task=catchJamoTask(ch,random(3)),missing=task.parts.find(p=>p.missing),jpool=missing.area==='vowel'?CATCH_JAMO_VOWEL:missing.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;return {typeKey:'hangul:jamo',title:'빈칸 채우기',emoji:pic?.[0],visual:w,word:w,target,task,answer:task.expected,keys:smallKeys(task.expected,jpool),listen:w+'. 빈칸에 맞는 글자를 골라요. '+w+'.'}}
 return {typeKey:'hangul:word',title:'보고 쓰기',word:w,visual:w,answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],listen:'보고 써 봐요. '+w+'. '+w+'.'}
}
const Q_HISTORY='familyRaidQuestionHistoryV2';
function freshQuestion(role,previous,mode=battle?(battle.mode||(battleRoles().length===1?'solo':'cooperative')):'cooperative',repeatType=false){
 const cfg=roleConfig(role),all=read(Q_HISTORY,{}),history=Array.isArray(all[role])?all[role]:[];
 const forcedType=repeatType?inferTypeKey(previous):null,enabled=enabledQuestionTypes(role,cfg),subjects=[...new Set(enabled.map(k=>STUDY_TYPES[k][0]))],previousSubjects=history.slice(-2).map(q=>q.subject);
 const subject=forcedType?STUDY_TYPES[forcedType][0]:pick(subjects.filter(s=>!previousSubjects.includes(s)).length?subjects.filter(s=>!previousSubjects.includes(s)):subjects);
 const allowed=enabled.filter(k=>STUDY_TYPES[k][0]===subject);
 // When skipping, keep the question's exact category and current difficulty
 // (remote changes still apply after the next correctly answered question).
 const level=forcedType&&[1,2].includes(previous?.level)?previous.level:Number(cfg.level||1)===2?2:1;
 const limit=subject==='math'?7:24,recent=history.filter(q=>q.subject===subject).slice(-limit);
 const avoid=[...recent.map(q=>q.word).filter(Boolean),...(previous?.word?[previous.word]:[])];
 const signature=q=>q.word?'word:'+q.word:q.title+':'+q.visual+':'+q.answer,prior=previous?signature(previous):null,prevType=!forcedType?inferTypeKey(previous):null;
 let q,alternate=null;
 for(let i=0;i<80;i++){
  q=question(role,{...cfg,subject,level},avoid,forcedType||pick(allowed));
  if(prior===signature(q))continue;
  if(prevType&&q.typeKey===prevType&&i<20){alternate=alternate||q;continue}
  alternate=q;if(!recent.some(r=>r.key===signature(q)))break
 }
 // If the recent-history pool is exhausted, prefer any different question
 // rather than returning the immediately skipped one.
 if(prior===signature(q)&&alternate)q=alternate;
 q.subject=subject;q.level=level;
 q.hand=mode==='solo'||q.choiceOnly?false:forcedType&&typeof previous?.hand==='boolean'?previous.hand:role==='minhu'&&q.task?true:!history.slice(-(role==='minhu'?1:2)).some(h=>h.hand);
 if(role==='dohu'&&subject==='hangul'&&!q.choiceOnly){q.keyboard='ko';if(q.sizes){q.answer=expandKeys(jamo(q.word));q.sizes=[...q.word].map(c=>expandKeys(jamo(c)).length)}else if(q.task)q.answer=expandKeys(q.task.expected);else if(q.jamoPool)q.answer=expandKeys(q.answer)}
 if(role==='dohu'&&subject==='english'&&!q.choiceOnly)q.keyboard='en';
 all[role]=[...history,{subject,key:signature(q),word:q.word||'',hand:q.hand}].slice(-96);try{localStorage.setItem(Q_HISTORY,JSON.stringify(all))}catch{}return q
}
function inferTypeKey(q){if(q?.typeKey&&STUDY_TYPE_KEYS.has(q.typeKey))return q.typeKey;if(!q?.subject)return null;if(q.subject==='math')return q.title==='개수 세기'?'math:count':q.title==='빈칸 채우기'?'math:blank':'math:calc';if(q.subject==='hangul')return q.sizes?'hangul:word':'hangul:jamo';if(q.subject==='english')return q.title==='같은 글자'?'english:match':q.title==='다음 글자'?'english:next':'english:word';return null}
function readStudyLog(role){const all=read(STUDY_LOG,{});return Array.isArray(all[role])?all[role]:[]}
function appendStudyLog(role,entry){try{const all=read(STUDY_LOG,{});const list=Array.isArray(all[role])?all[role]:[];list.push(entry);all[role]=list.slice(-600);localStorage.setItem(STUDY_LOG,JSON.stringify(all))}catch{}}
function recordStudyAttempt(cur,role,p,{solved=false,skipped=false,autoSkip=false}={}){
 if(!cur||!p?.q||!ROLES.includes(role))return;
 const k=inferTypeKey(p.q);if(!k)return;
 const s=STUDY_TYPES[k][0],l=p.q.level===2?2:1,h=!!p.q.hand&&cur.mode!=='solo'&&(cur.roles||[]).length>1?1:0;
 const now=Date.now(),ms=Math.max(0,Math.min(180000,Math.round(now-(p.qAt||now)))),w=Math.max(0,Math.min(20,Number(p.wrong||0)));
 cur.study||={};cur.study[role]||={};
 const bk=k+'|'+l+'|'+h;
 const b=cur.study[role][bk]||(cur.study[role][bk]={s,k,l,h,n:0,ok:0,sk:0,w:0,ms:0,maxMs:0});
 b.n++;if(solved)b.ok++;else if(skipped)b.sk++;b.w+=w;b.ms+=ms;b.maxMs=Math.max(b.maxMs,ms);
 appendStudyLog(role,{at:now,battleId:cur.id||'',mode:cur.mode||((cur.roles||[]).length===1?'solo':'cooperative'),s,k,label:STUDY_TYPES[k][1],l,h,solved:!!solved,skipped:!!skipped,autoSkip:!!autoSkip,w,ms});
}
function flushStudy(cur){
 if(!cur||cur.studyFlushed)return;
 cur.studyFlushed=true;
 const roles=cur.roles||ROLES,mode=cur.mode||(roles.length===1?'solo':'cooperative');
 for(const r of roles){
  const p=cur.players?.[r];
  if(p&&!p.locked&&(p.wrong||0)>0)recordStudyAttempt(cur,r,p,{solved:false,skipped:false});
  const stats=Object.values(cur.study?.[r]||{}).filter(validStudyStat);
  if(!stats.length)continue;
  try{addEvent(r,'study',{mode,stats},cur.id+'-study')}catch(e){console.warn('Study not saved',e)}
 }
}
function studyStatus(b){const acc=b.n?b.ok/b.n:1,avgSec=b.n?b.ms/b.n/1000:0,avgW=b.n?b.w/b.n:0;if(acc<0.65||avgW>=0.9||avgSec>=16)return ['hard','어려움'];if(acc>=0.88&&avgW<=0.2&&avgSec<=7.5)return ['easy','쉬움'];return ['ok','적정']}
function computeTuningRecommendation(study){
 const t=study?.totals||{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0};
 const weak=(study?.buckets||[]).filter(b=>b.n>=2).map(b=>({...b,acc:b.ok/b.n,avgSec:b.ms/b.n/1000,avgW:b.w/b.n,score:(1-b.ok/b.n)*100+(b.w/b.n)*35+Math.min(30,b.ms/b.n/1000)})).sort((a,b)=>b.score-a.score).slice(0,2);
 if(t.n<5)return {ready:false,counterScale:1,attackScale:1,accuracy:t.n?t.ok/t.n:0,avgSec:t.n?t.ms/t.n/1000:0,avgWrong:t.n?t.w/t.n:0,weak,reason:'정확한 추천을 위해 최소 5문제 이상 풀어야 해요. (현재 '+t.n+'문제)'};
 const accuracy=t.ok/t.n,avgSec=t.ms/t.n/1000,avgWrong=t.w/t.n;
 let counterScale=1,attackScale=1;const notes=[];
 if(avgSec>=18||accuracy<0.55){counterScale=1.4;notes.push('풀이 시간이 길거나 오답이 많아 반격 간격을 +40% 늘리면 여유로워요.')}
 else if(avgSec>=14||accuracy<0.68){counterScale=1.2;notes.push('풀이 시간을 고려해 반격 간격을 +20% 늘리는 걸 추천해요.')}
 else if(avgSec>=11||accuracy<0.78){counterScale=1.1;notes.push('반격 간격을 +10% 늘리면 안정적으로 풀 수 있어요.')}
 else if(avgSec<=5.5&&accuracy>=0.92&&avgWrong<=0.15){counterScale=0.8;notes.push('매우 빠르고 정확해 반격 간격을 -20% 줄여도 좋아요.')}
 else if(avgSec<=7.5&&accuracy>=0.86&&avgWrong<=0.25){counterScale=0.9;notes.push('풀이 속도가 빨라 반격 간격을 -10% 줄여 긴장감을 높일 수 있어요.')}
 else notes.push('현재 반격 간격(100%)이 적정해요.');
 if(accuracy<0.62||avgWrong>=0.9){attackScale=1.2;notes.push('오답 부담이 커서 공격력을 +20% 높이거나 난이도를 쉬움으로 낮춰 보세요.')}
 else if(accuracy<0.76||avgWrong>=0.5){attackScale=1.1;notes.push('공격력을 +10% 높이면 보스 처치가 더 즐거워져요.')}
 else if(accuracy>=0.92&&avgSec<=7){attackScale=0.85;notes.push('정답률과 속도가 높아 공격력을 -15% 낮추거나 기본 난이도를 추천해요.')}
 else if(accuracy>=0.86&&avgSec<=9){attackScale=0.9;notes.push('조금 더 도전감을 주려면 공격력을 -10% 낮출 수 있어요.')}
 else notes.push('현재 공격력(100%)이 균형 잡혀 있어요.');
 return {ready:true,counterScale,attackScale,accuracy,avgSec,avgWrong,weak,reason:notes.join(' ')};
}
function studyExportData(role){
 const p=profile(role),rec=computeTuningRecommendation(p.study);
 return {exportedAt:new Date().toISOString(),role,name:NAMES[role],level:p.level,wins:p.wins,difficulty:roleDifficulty(role),questionTypes:roleConfig(role).questionTypes,tuning:roleTuning(role),recommendation:rec,syncedSummary:p.study,localRecentLog:readStudyLog(role)};
}
function studyCsv(role){
 const data=studyExportData(role),esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const lines=[['구분','과목','문제유형','난이도','입력방식','시도수','정답수','정답률(%)','오답수','평균오답','넘기기','평균시간(초)','최대시간(초)'].map(esc).join(',')];
 for(const b of data.syncedSummary.buckets){
  lines.push(['유형별통계',SUBJECT_NAMES[b.s]||b.s,b.label,b.l===1?'쉬움':'기본',b.h?'손글씨':'키패드',b.n,b.ok,b.n?Math.round(b.ok*100/b.n):0,b.w,b.n?(b.w/b.n).toFixed(2):'0.00',b.sk,b.n?(b.ms/b.n/1000).toFixed(2):'0.00',(b.maxMs/1000).toFixed(2)].map(esc).join(','));
 }
 if(data.localRecentLog.length){
  lines.push('');
  lines.push(['개별기록시각','모드','과목','문제유형','난이도','입력방식','결과','오답수','풀이시간(초)'].map(esc).join(','));
  for(const row of data.localRecentLog){
   lines.push([new Date(row.at).toISOString(),row.mode==='solo'?'1인':'협동',SUBJECT_NAMES[row.s]||row.s,row.label,row.l===1?'쉬움':'기본',row.h?'손글씨':'키패드',row.solved?'정답':row.autoSkip?'3회오답스킵':row.skipped?'넘기기':'미완료',row.w,(row.ms/1000).toFixed(2)].map(esc).join(','));
  }
 }
 return '\uFEFF'+lines.join('\n');
}
function raidQuestionSpeech(q,useHand){
 let text=q.prompt||q.listen,lang=q.prompt?'ko-KR':q.lang||'ko-KR';
 if(q.typeKey==='english:next'){text='다음 알파벳을 찾아요.';lang='ko-KR'}
 if(q.typeKey==='english:match'){text='대문자와 같은 소문자를 찾아요.';lang='ko-KR'}
 if(q.choiceOnly)return {text,lang};
 if(useHand)switch(inferTypeKey(q)){
  case 'math:count':text='동그라미가 몇 개인지 세고 숫자를 써 보세요.';break;
  case 'math:compare':text=q.title.includes('작은')?'두 수 중에서 더 작은 숫자를 써 보세요.':'두 수 중에서 더 큰 숫자를 써 보세요.';break;
  case 'math:seq':text='숫자 규칙을 보고 물음표에 알맞은 숫자를 써 보세요.';break;
  case 'math:mul':text=q.title==='묶어 세기'?'묶음을 보고 모두 몇 개인지 숫자를 써 보세요.':'곱셈을 계산해서 알맞은 숫자를 써 보세요.';break;
  case 'math:picture':text=q.title.includes('빼기')?'그림을 빼고 남은 수를 써 보세요.':'그림을 더하고 모두 몇 개인지 써 보세요.';break;
  case 'math:calc':case 'math:blank':text='물음표에 알맞은 숫자를 써 보세요.';break;
  case 'english:match':text='대문자와 같은 소문자를 써 보세요.';break;
  case 'english:next':text='다음 알파벳을 소문자로 써 보세요.';break;
  case 'hangul:jamo':text=q.word+'. 빈칸에 맞는 글자를 써 보세요. '+q.word+'.';break;
  case 'hangul:emoji':text=q.task?(q.word+'. 그림을 보고 빈칸에 맞는 글자를 써 보세요.'):'그림을 보고 알맞은 단어를 써 보세요.';break;
  case 'hangul:initial':text=q.sizes?'초성 힌트를 보고 알맞은 단어를 써 보세요.':(q.word+'. 첫 번째 자음을 써 보세요.');break;
 }
 return {text,lang}
}
// A shared speaker can play only one question. Lock synchronously before
// speak() to ignore rapid taps even before the browser sets speaking=true.
let raidSpeech=null;
function releaseRaidSpeech(token){if(raidSpeech===token){raidSpeech=null;clearTimeout(token.watchdog)}}
function stopRaidSpeech(role=null,q=null){
 const token=raidSpeech;if(!token||(role&&token.role!==role)||(q&&token.q!==q))return false;
 releaseRaidSpeech(token);try{window.speechSynthesis?.cancel()}catch{}return true
}
function say(text,lang='ko-KR',role=null,q=null){
 const synth=window.speechSynthesis;if(!synth||!text)return false;
 if(raidSpeech||synth.speaking||synth.pending)return false;
 try{
  const u=new SpeechSynthesisUtterance(text);u.lang=lang;u.rate=.8;
  const token={u,role,q,watchdog:null};raidSpeech=token;
  u.onend=u.onerror=()=>releaseRaidSpeech(token);
  // Some Android engines fail to dispatch end/error. Only release a stale
  // token if the engine also confirms there is no current or queued speech.
  const check=()=>{if(raidSpeech!==token)return;if(!synth.speaking&&!synth.pending)releaseRaidSpeech(token);else token.watchdog=setTimeout(check,10000)};
  token.watchdog=setTimeout(check,10000);
  synth.speak(u);return true
 }catch{if(raidSpeech)releaseRaidSpeech(raidSpeech);return false}
}
let ac;
function sound(kind){try{ac||=new (window.AudioContext||window.webkitAudioContext)();ac.resume();const o=ac.createOscillator(),g=ac.createGain();o.connect(g);g.connect(ac.destination);const t=ac.currentTime;o.type=kind==='special'?'triangle':'sine';o.frequency.setValueAtTime(kind==='special'?240:420,t);o.frequency.exponentialRampToValueAtTime(kind==='special'?880:180,t+.18);g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.001,t+.28);o.start(t);o.stop(t+.3)}catch{}}
function tap(text,fn,cls=''){const b=$r('button',cls,text);b.type='button';const pointers=new Map();b.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,[e.clientX,e.clientY])});b.addEventListener('pointercancel',e=>pointers.delete(e.pointerId));b.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId));b.addEventListener('pointerup',e=>{const start=pointers.get(e.pointerId);pointers.delete(e.pointerId);if(b.disabled||start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>14)return;e.preventDefault();fn()});b.addEventListener('click',e=>{if(e.detail===0&&!b.disabled)fn()});return b}
let root=null,session=0,battle=null,selected={},busy=false,previewBoss=null,bossOptions=[],previewBusy=false,previewError='',raidSelecting=false,ready={},rosterScroll={},attackTimer=0,traitObserver=null,oldViewport=null,settingsBack=null;
function fullscreenActive(){return !!(document.fullscreenElement||document.webkitFullscreenElement)}
function updateFullscreenButtons(){for(const b of document.querySelectorAll?.('[data-family-fullscreen]')||[]){const active=fullscreenActive();b.textContent=b.id==='familyFullscreen'?(active?'⤢':'⛶'):(active?'⤢ 전체화면 해제':'⛶ 전체화면');b.setAttribute('aria-label',active?'전체화면 해제':'전체화면');b.setAttribute('aria-pressed',String(active))}}
async function toggleFullscreen(){try{if(fullscreenActive()){const exit=document.exitFullscreen||document.webkitExitFullscreen;if(!exit)throw Error();await exit.call(document)}else{const el=document.documentElement,request=el.requestFullscreen||el.webkitRequestFullscreen;if(!request)throw Error();await request.call(el)}updateFullscreenButtons()}catch{alert('현재 브라우저에서는 전체화면을 지원하지 않아요. 브라우저의 전체화면 또는 홈 화면에 추가 기능을 이용해 주세요.')}}
document.addEventListener?.('fullscreenchange',updateFullscreenButtons);document.addEventListener?.('webkitfullscreenchange',updateFullscreenButtons);const fullMain=document.querySelector?.('#familyFullscreen');if(fullMain){fullMain.onclick=toggleFullscreen;updateFullscreenButtons()}
function shell(title,onSettings=null){if(title!=='협동 전투')stopRaidSpeech();if(title!=='기기 연결 · 부모 설정'&&title!=='부모 확인'&&!title.endsWith('학습 통계 · 백데이터'))parentUnlocked=false;root.classList.toggle('raidSolo',battle?battleRoles().length===1:raidMode()==='solo');traitObserver?.disconnect();traitObserver=null;root.classList.toggle('raidBattleScreen',title==='협동 전투');root.classList.toggle('raidSelectionScreen',title==='출전 포켓몬 선택');root.classList.toggle('raidBossBoardMode',title==='레이드 보스 선택');root.classList.toggle('raidCaptureMode',title==='레이드 승리 · 각자 포획');root.classList.toggle('raidEntryMode',title==='협동 레이드');root.classList.toggle('raidFailureMode',title==='레이드 실패');root.classList.toggle('raidSettingsScreen',title==='기기 연결 · 부모 설정'||title.endsWith('학습 통계 · 백데이터'));root.classList.toggle('raidEvolutionMode',title.endsWith('의 진화'));root.classList.toggle('raidAvatarEditorMode',title.endsWith('캐릭터 꾸미기'));root.replaceChildren();const top=$r('div','raidTop');const actions=$r('div','raidTopActions');if(onSettings){const acc=button(settingsButtonLabel(),onSettings,'raidAccountButton');acc.dataset.familyAccount='';acc.title='부모 설정 · 기기·계정';acc.setAttribute('aria-label',acc.title);actions.append(acc)}const full=button(fullscreenActive()?'⤢ 전체화면 해제':'⛶ 전체화면',toggleFullscreen,'raidFullscreen');full.dataset.familyFullscreen='';full.setAttribute('aria-pressed',String(fullscreenActive()));const exit=button('✕',close,'raidExit');exit.setAttribute('aria-label','도감으로 나가기');exit.title='도감으로 나가기';actions.append(full,exit);const shown=root.classList.contains('raidSolo')?({'협동 전투':'1인 레이드 전투','협동 레이드':'1인 레이드','레이드 승리 · 각자 포획':'레이드 승리 · 포획'}[title]||title):title;top.append($r('strong','',shown),actions);root.append(top);return $r('div','raidContent'+(title==='협동 전투'?' raidBattleContent':''))}
function lockZoom(){const meta=document.querySelector('meta[name="viewport"]');if(meta){oldViewport=meta.content;meta.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover'}root.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false});root.addEventListener('gesturechange',e=>e.preventDefault(),{passive:false});// Per-control pointer handling; do not cancel another child's scrolling or writing.
}
function independentScroll(host){
 const touches=new Map(),suppress=new Map();
 const cooperative=()=>!host.classList.contains('raidSolo')&&(host.classList.contains('raidBattleScreen')||host.classList.contains('raidSelectionScreen'));
 host.addEventListener('pointerdown',e=>{if(!cooperative()||e.pointerType!=='touch'||e.target.closest?.('.raidInkCell,.raidCaptureOrb'))return;let el=e.target.closest?.('.raidKeys,.raidRosterList,.raidPlayer');while(el&&el.scrollHeight<=el.clientHeight+1)el=el.parentElement?.closest?.('.raidKeys,.raidRosterList,.raidPlayer');if(el){suppress.delete(el);touches.set(e.pointerId,{el,y:e.clientY,x:e.clientX,top:el.scrollTop,drag:false})}},true);
 host.addEventListener('pointermove',e=>{const t=touches.get(e.pointerId);if(!t)return;const dy=e.clientY-t.y;if(!t.drag&&Math.abs(dy)>8&&Math.abs(dy)>=Math.abs(e.clientX-t.x)){t.drag=true;t.el.dataset.dragging='1';try{t.el.setPointerCapture(e.pointerId)}catch{}}if(t.drag){e.preventDefault();t.el.scrollTop=t.top-dy}},true);
 const done=e=>{const t=touches.get(e.pointerId);if(!t)return;touches.delete(e.pointerId);if(t.drag){delete t.el.dataset.dragging;suppress.set(t.el,Date.now()+350);e.preventDefault();e.stopImmediatePropagation();setTimeout(()=>sortRoster(t.el),360)}};
 host.addEventListener('pointerup',done,true);host.addEventListener('pointercancel',done,true);
 host.addEventListener('click',e=>{if(e.detail!==0&&[...suppress].some(([el,until])=>Date.now()<until&&el.contains?.(e.target))){e.preventDefault();e.stopImmediatePropagation()}for(const [el,until] of suppress)if(Date.now()>=until||!el.isConnected)suppress.delete(el)},true)
}
function openRoot(){if(root)return false;root=$r('div','familyRaid');root.setAttribute('role','dialog');document.body.append(root);lockZoom();independentScroll(root);session++;return true}
function open(){if(parentMode()){openSettings();return}if(!openRoot())return;root.setAttribute('aria-label',raidTitle());settingsBack=null;resetRaidSelection();if(!raidRoles().length){requestSettings(renderLobby);return}renderLobby();raidRoles().forEach(scheduleSync)}
function openCollection(role){if(!role&&activeRole())role=activeRole();if(!root&&!openRoot())return;root.setAttribute('aria-label','아이별 통합 포획 목록');renderCollection(ROLES.includes(role)?role:null);autoSyncRoles().forEach(scheduleSync)}
function close(){if(battle&&battle.phase==='battle')flushStudy(battle);stopRaidAiChecks();parentUnlocked=false;session++;traitObserver?.disconnect();traitObserver=null;ready={};rosterScroll={};stopAttacks();battle=null;root?.remove();root=null;busy=false;previewBusy=false;const meta=document.querySelector('meta[name="viewport"]');if(meta&&oldViewport!==null)meta.content=oldViewport;oldViewport=null;if(!stopRaidSpeech())window.speechSynthesis?.cancel()}
function renderCollection(role,back=null){if(!root)return;if(activeRole()&&deviceMode()==='personal')role=activeRole();const body=shell(role?NAMES[role]+'의 통합 포획 목록':'통합 포획 목록');const controls=$r('div','raidLobbyControls');controls.append(...ROLES.filter(r=>deviceMode()==='shared'||!activeRole()||r===activeRole()).map(r=>button(NAMES[r],()=>renderCollection(r,back))),button('부모 설정',()=>requestSettings(()=>renderCollection(role,back))));body.append(controls);
 if(!role){const grid=$r('div','raidRosterGrid');for(const r of ROLES){const p=profile(r);const c=button(NAMES[r]+' · '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리',()=>{offerLegacy(r);renderCollection(r,back)},'raidPrimary');grid.append(c)}body.append(grid);if(back)body.append(button('↩ 레이드 메뉴',back));root.append(body);return}
 const p=profile(role);body.append($r('p','','Lv.'+p.level+' · '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리 · ✨ 행운 결정 '+p.items+'개'));const syncLabel=$r('small','',syncState[role]);syncLabel.dataset.raidSync=role;body.append(syncLabel);const list=$r('div','raidUnifiedList raidRosterList');list.dataset.collectionRole=role;
 if(!p.roster.length)list.append($r('p','','잡은 포켓몬이 없어요. 기존 포획 기록을 가져오거나 게임을 시작해 보세요.'));
 for(const m of p.roster){const card=$r('div','raidOwnedCard');card.append(art(m),$r('strong','',m.name+' ×'+m.count),$r('small','','Lv.'+m.monLevel+' · 경험치 '+(m.monXp%80)+'/80'),$r('small','',routeLabel(m)));const dex=button('도감 보기',()=>{close();document.getElementById('quizPanel')?.dismissQuiz?.();if(m.mega)load(m.baseId,'pokemon/'+m.id);else load(m.id)});card.append(dex);if(m.count>=3&&m.id<=1025)card.append(button('진화 확인',()=>renderRaidEvolution(role,m,()=>renderCollection(role,back))));if(m.count>1)card.append(button('강화',()=>{if(confirm('중복 1마리를 사용해 강화할까요?')){try{addEvent(role,'upgrade',{monId:m.id});renderCollection(role,back)}catch(e){alert(e.message)}}}));list.append(card)}
 body.append(list,button('동기화',async()=>{await sync(role);if(root)renderCollection(role,back)}));if(back)body.append(button('↩ 레이드 메뉴',back));root.append(body)}
function beginRaidSelection(){if(!root||busy)return;if(!raidRoles().length){requestSettings(renderLobby);return}raidSelecting=true;previewBoss=null;selected={};ready={};rosterScroll={};previewError='';renderLobby()}
function buildTrainerSvg(role,raw){
 const a=cleanAvatar(role,raw),hc=(AVATAR_OPTS.hairColor.find(x=>x[0]===a.hairColor)||AVATAR_OPTS.hairColor[0])[2],oc=(AVATAR_OPTS.outfit.find(x=>x[0]===a.outfit)||AVATAR_OPTS.outfit[0])[2],bgRow=AVATAR_OPTS.bg.find(x=>x[0]===a.bg)||AVATAR_OPTS.bg[0];
 const backEffect=a.effect==='rainbow'?'<path d="M16 96 A54 54 0 0 1 124 96" fill="none" stroke="#ff6b6b" stroke-width="5" opacity=".75"/><path d="M22 96 A48 48 0 0 1 118 96" fill="none" stroke="#ffd93d" stroke-width="5" opacity=".75"/><path d="M28 96 A42 42 0 0 1 112 96" fill="none" stroke="#6bcb77" stroke-width="5" opacity=".75"/><path d="M34 96 A36 36 0 0 1 106 96" fill="none" stroke="#4d96ff" stroke-width="5" opacity=".75"/>':'';
 const backItem=a.item==='cape'?'<path d="M44 96 L20 144 L120 144 L96 96 Z" fill="#c93640" stroke="#ffd265" stroke-width="2.5"/>'
  :a.item==='wings'?'<path d="M46 102 C22 78 12 94 20 112 C14 118 22 132 42 122 Z M94 102 C118 78 128 94 120 112 C126 118 118 132 98 122 Z" fill="#f2fbff" stroke="#8fd8ff" stroke-width="2"/>'
  :a.item==='backpack'?'<rect x="33" y="96" width="74" height="42" rx="16" fill="#4f8054" stroke="#2d4d32" stroke-width="2.5"/><rect x="37" y="102" width="12" height="24" rx="5" fill="#d9a857"/><rect x="91" y="102" width="12" height="24" rx="5" fill="#d9a857"/>':'';
 const backHair=a.hair==='bob'?'<ellipse cx="70" cy="68" rx="35" ry="30" fill="'+hc+'"/>'
  :a.hair==='ponytail'?'<path d="M92 48 C116 40 124 68 110 88 C100 76 98 62 90 58 Z" fill="'+hc+'"/><circle cx="96" cy="52" r="5" fill="#ff738f"/>'
  :a.hair==='twin'?'<ellipse cx="32" cy="70" rx="11" ry="18" fill="'+hc+'"/><ellipse cx="108" cy="70" rx="11" ry="18" fill="'+hc+'"/><circle cx="40" cy="56" r="4.5" fill="#ffca4f"/><circle cx="100" cy="56" r="4.5" fill="#ffca4f"/>'
  :a.hair==='wave'?'<path d="M36 60 C28 84 34 108 48 112 L92 112 C106 108 112 84 104 60 Z" fill="'+hc+'"/>'
  :a.hair==='curly'?'<circle cx="42" cy="52" r="13" fill="'+hc+'"/><circle cx="98" cy="52" r="13" fill="'+hc+'"/><circle cx="52" cy="39" r="13" fill="'+hc+'"/><circle cx="88" cy="39" r="13" fill="'+hc+'"/><circle cx="70" cy="35" r="15" fill="'+hc+'"/>'
  :'<path d="M40 62 C38 36 52 28 70 28 C88 28 102 36 100 62 Z" fill="'+hc+'"/>';
 const frontHair=a.hair==='spiky'?'<path d="M41 58 L36 42 L51 44 L55 29 L68 40 L79 27 L87 42 L104 40 L99 58 C92 48 83 47 75 53 L70 46 L63 54 C54 47 47 49 41 58 Z" fill="'+hc+'"/>'
  :a.hair==='bob'?'<path d="M40 60 C42 36 55 30 70 30 C85 30 98 36 100 60 C91 49 82 47 70 48 C58 47 49 49 40 60 Z" fill="'+hc+'"/>'
  :a.hair==='curly'?'<circle cx="48" cy="46" r="10" fill="'+hc+'"/><circle cx="62" cy="42" r="11" fill="'+hc+'"/><circle cx="78" cy="42" r="11" fill="'+hc+'"/><circle cx="92" cy="46" r="10" fill="'+hc+'"/>'
  :'<path d="M41 58 C43 37 55 31 70 31 C85 31 97 37 99 58 C90 48 81 49 71 45 C62 50 51 49 41 58 Z" fill="'+hc+'"/>';
 const eyes=role==='minhu'
  ?'<ellipse cx="58" cy="64" rx="4.4" ry="5.2" fill="#182230"/><ellipse cx="82" cy="64" rx="4.4" ry="5.2" fill="#182230"/><circle cx="59.6" cy="62" r="1.8" fill="#fff"/><circle cx="83.6" cy="62" r="1.8" fill="#fff"/><path d="M52 55 Q58 52 63 55 M77 55 Q82 52 88 55" fill="none" stroke="#4a3123" stroke-width="2" stroke-linecap="round"/><path d="M62 76 Q70 83 78 76" fill="none" stroke="#9e4c3f" stroke-width="2.6" stroke-linecap="round"/>'
  :'<ellipse cx="58" cy="64" rx="4.2" ry="4.8" fill="#182230"/><ellipse cx="82" cy="64" rx="4.2" ry="4.8" fill="#182230"/><circle cx="59.5" cy="62.2" r="1.7" fill="#fff"/><circle cx="83.5" cy="62.2" r="1.7" fill="#fff"/><path d="M52 54 L64 56 M88 54 L76 56" fill="none" stroke="#2c2420" stroke-width="2.2" stroke-linecap="round"/><path d="M61 76 Q70 82 79 75" fill="none" stroke="#9e4c3f" stroke-width="2.6" stroke-linecap="round"/>';
 const faceAcc=a.face==='blush'?'<ellipse cx="50" cy="72" rx="5.5" ry="3.2" fill="#ff8ba7" opacity=".75"/><ellipse cx="90" cy="72" rx="5.5" ry="3.2" fill="#ff8ba7" opacity=".75"/>'
  :a.face==='star'?'<polygon points="90,67 91.8,70.5 95.6,71 92.8,73.5 93.5,77.2 90,75.4 86.5,77.2 87.2,73.5 84.4,71 88.2,70.5" fill="#ffd94a" stroke="#c97a16" stroke-width="1"/>'
  :a.face==='glasses'?'<circle cx="58" cy="64" r="8.5" fill="rgba(255,255,255,.18)" stroke="#1d2f45" stroke-width="2.4"/><circle cx="82" cy="64" r="8.5" fill="rgba(255,255,255,.18)" stroke="#1d2f45" stroke-width="2.4"/><line x1="66.5" y1="64" x2="73.5" y2="64" stroke="#1d2f45" stroke-width="2.4"/>'
  :a.face==='shades'?'<rect x="47" y="57" width="21" height="13" rx="5" fill="#13253a" stroke="#62d8e8" stroke-width="1.8"/><rect x="72" y="57" width="21" height="13" rx="5" fill="#13253a" stroke="#62d8e8" stroke-width="1.8"/><line x1="68" y1="62" x2="72" y2="62" stroke="#62d8e8" stroke-width="2"/><path d="M51 66 L59 59 M76 66 L84 59" stroke="#ffffffaa" stroke-width="1.8" stroke-linecap="round"/>'
  :a.face==='goggles'?'<rect x="42" y="42" width="56" height="11" rx="5" fill="#2b4257"/><circle cx="57" cy="48" r="8" fill="#ffb84d" stroke="#e8f3ff" stroke-width="2.2"/><circle cx="83" cy="48" r="8" fill="#ffb84d" stroke="#e8f3ff" stroke-width="2.2"/><circle cx="55" cy="46" r="2.2" fill="#fff"/><circle cx="81" cy="46" r="2.2" fill="#fff"/>':'';
 const hat=a.hat==='cap'?'<path d="M39 45 C41 24 55 19 70 19 C85 19 99 24 101 45 Z" fill="#df3e3e"/><path d="M55 21 C63 19 77 19 85 21 L88 43 L52 43 Z" fill="#f7fbff"/><path d="M62 34 A8 8 0 0 1 78 34" fill="none" stroke="#18968a" stroke-width="3"/><circle cx="70" cy="36" r="2.4" fill="#df3e3e"/><path d="M37 44 Q70 36 108 46 Q90 50 37 44 Z" fill="#b72828"/>'
  :a.hat==='pikachu'?'<path d="M44 43 Q70 30 96 43" fill="none" stroke="#f7cf36" stroke-width="5" stroke-linecap="round"/><path d="M48 40 L37 10 L60 32 Z" fill="#ffe042" stroke="#c99316" stroke-width="1.5"/><path d="M37 10 L46 21 L41 23 Z" fill="#222530"/><path d="M92 40 L103 10 L80 32 Z" fill="#ffe042" stroke="#c99316" stroke-width="1.5"/><path d="M103 10 L94 21 L99 23 Z" fill="#222530"/>'
  :a.hat==='crown'?'<path d="M48 39 L44 17 L59 28 L70 12 L81 28 L96 17 L92 39 Z" fill="#ffd447" stroke="#c78316" stroke-width="2" stroke-linejoin="round"/><circle cx="70" cy="31" r="3.4" fill="#e5485b"/><circle cx="56" cy="33" r="2.5" fill="#35c4b5"/><circle cx="84" cy="33" r="2.5" fill="#35c4b5"/>'
  :a.hat==='beanie'?'<circle cx="70" cy="17" r="7" fill="#fff5e0"/><path d="M41 46 C42 25 54 19 70 19 C86 19 98 25 99 46 Z" fill="#e86f4c"/><rect x="39" y="39" width="62" height="9" rx="4.5" fill="#ffbe6b"/>'
  :a.hat==='wizard'?'<ellipse cx="70" cy="41" rx="37" ry="7" fill="#3b3680" stroke="#ffd859" stroke-width="2"/><path d="M46 40 L74 6 L94 40 Z" fill="#4f48a6"/><polygon points="70,21 72,26 77,26.5 73,29.5 74.5,34.5 70,31.5 65.5,34.5 67,29.5 63,26.5 68,26" fill="#ffe066"/>'
  :a.hat==='ribbon'?'<ellipse cx="55" cy="31" rx="14" ry="9" transform="rotate(-14 55 31)" fill="#ff6b8b" stroke="#c9385d" stroke-width="1.8"/><ellipse cx="85" cy="31" rx="14" ry="9" transform="rotate(14 85 31)" fill="#ff6b8b" stroke="#c9385d" stroke-width="1.8"/><circle cx="70" cy="33" r="6" fill="#ff9eb5" stroke="#c9385d" stroke-width="1.8"/>'
  :a.hat==='helmet'?'<path d="M39 45 C40 23 53 18 70 18 C87 18 100 23 101 45 Z" fill="#d9c082" stroke="#7d6435" stroke-width="2"/><rect x="36" y="40" width="68" height="7" rx="3.5" fill="#8f6c38"/><circle cx="70" cy="31" r="6.5" fill="#fff7c2" stroke="#42586b" stroke-width="2"/>':'';
 const scarf=a.item==='scarf'?'<rect x="46" y="90" width="48" height="13" rx="6" fill="#e04646" stroke="#fff3c4" stroke-width="1.6"/><path d="M51 100 L43 130 L57 127 L61 101 Z" fill="#e04646"/><path d="M46 118 L58 116" stroke="#ffd859" stroke-width="3"/>':'';
 const frontItem=a.item==='ball'?'<circle cx="107" cy="117" r="12" fill="#fff" stroke="#1b2a38" stroke-width="2.2"/><path d="M95 117 A12 12 0 0 1 119 117 Z" fill="#e84545" stroke="#1b2a38" stroke-width="2"/><line x1="95" y1="117" x2="119" y2="117" stroke="#1b2a38" stroke-width="2.6"/><circle cx="107" cy="117" r="3.6" fill="#fff" stroke="#1b2a38" stroke-width="2"/>'
  :a.item==='wand'?'<line x1="103" y1="126" x2="122" y2="85" stroke="#9c6230" stroke-width="4" stroke-linecap="round"/><polygon points="122,74 125,81 133,82 127,87 128.5,95 122,91 115.5,95 117,87 111,82 119,81" fill="#ffe055" stroke="#e08f1b" stroke-width="1.4"/>'
  :a.item==='shield'?'<path d="M95 103 L119 103 L119 119 C119 129 107 136 107 136 C107 136 95 129 95 119 Z" fill="#2d74c4" stroke="#ffd452" stroke-width="2.5"/><polygon points="107,111 109,116 114,116.5 110,119.5 111,124.5 107,122 103,124.5 104,119.5 100,116.5 105,116" fill="#fff6c7"/>':'';
 const frontEffect=a.effect==='sparkles'?'<g fill="#ffe97a"><path d="M22 34 L24.5 40 L31 42.5 L24.5 45 L22 51 L19.5 45 L13 42.5 L19.5 40 Z"/><path d="M118 28 L120 33 L125 35 L120 37 L118 42 L116 37 L111 35 L116 33 Z"/><circle cx="24" cy="108" r="3.2"/><circle cx="118" cy="96" r="2.8"/></g>'
  :a.effect==='bolts'?'<path d="M23 32 L15 47 L22 47 L17 61 L29 44 L22 44 Z M119 30 L111 45 L118 45 L113 59 L125 42 L118 42 Z" fill="#ffe44d" stroke="#d98916" stroke-width="1"/>'
  :a.effect==='flame'?'<path d="M20 124 C10 112 16 97 23 90 C22 99 28 102 27 112 C32 107 34 117 26 125 Z M120 120 C110 108 116 93 123 86 C122 95 128 98 127 108 C132 103 134 113 126 121 Z" fill="#ff7b3b"/><circle cx="22" cy="116" r="3.5" fill="#ffe066"/><circle cx="122" cy="112" r="3.5" fill="#ffe066"/>'
  :a.effect==='bubbles'?'<g fill="rgba(165,232,255,.45)" stroke="#b8f1ff" stroke-width="1.6"><circle cx="21" cy="42" r="7"/><circle cx="118" cy="38" r="6"/><circle cx="25" cy="96" r="5"/><circle cx="119" cy="88" r="4.5"/></g>'
  :a.effect==='hearts'?'<g fill="#ff7ca3"><path d="M21 44 C15 38 11 43 15 48 L21 54 L27 48 C31 43 27 38 21 44 Z"/><path d="M118 36 C113 31 109 35 113 40 L118 45 L123 40 C127 35 123 31 118 36 Z"/></g>':'';
 return '<svg class="raidAvatarSvg" viewBox="0 0 140 150" aria-hidden="true"><rect x="4" y="4" width="132" height="142" rx="26" fill="'+bgRow[3]+'" stroke="'+bgRow[2]+'" stroke-width="3"/><circle cx="70" cy="76" r="56" fill="'+bgRow[2]+'" opacity=".72"/>'+backEffect+backItem+backHair+'<path d="M36 144 C37 106 49 95 70 95 C91 95 103 106 104 144 Z" fill="'+oc+'"/><path d="M58 96 L70 112 L82 96 Z" fill="#f5fbff"/><line x1="70" y1="112" x2="70" y2="144" stroke="#ffffffaa" stroke-width="2.5"/><circle cx="85" cy="116" r="4.2" fill="#ffe166" stroke="#1b3042" stroke-width="1.4"/><circle cx="38" cy="121" r="8" fill="#ffdcc2"/><circle cx="102" cy="121" r="8" fill="#ffdcc2"/>'+scarf+'<rect x="62" y="84" width="16" height="15" rx="6" fill="#f2c4a0"/><circle cx="42" cy="66" r="6.5" fill="#ffdcc2"/><circle cx="98" cy="66" r="6.5" fill="#ffdcc2"/><circle cx="70" cy="64" r="28" fill="#ffdcc2"/>'+eyes+frontHair+faceAcc+hat+frontItem+frontEffect+'</svg>';
}
function trainerCard(role){
 const p=profile(role),total=p.roster.reduce((n,m)=>n+m.count,0),xpPart=p.xpPart;
 const card=$r('div','raidTrainerCard');card.dataset.trainerRole=role;
 const top=$r('div','raidTrainerTop');
 const avatarBtn=button('',()=>renderAvatarEditor(role),'raidAvatarBtn');
 avatarBtn.setAttribute('aria-label',NAMES[role]+' 캐릭터 꾸미기');
 avatarBtn.innerHTML=buildTrainerSvg(role,p.avatar);
 const meta=$r('div','raidTrainerMeta');
 const nameRow=$r('div','raidTrainerNameRow');
 nameRow.append($r('strong','raidTrainerName',NAMES[role]),$r('span','raidLevelPill','Lv.'+p.level));
 const xpBar=$r('div','raidMeter raidTrainerXpBar'),xpFill=$r('div');xpFill.style.width=(100*xpPart/p.xpNeeded)+'%';xpBar.append(xpFill);
 const stats=$r('div','raidTrainerStats');
 stats.append($r('span','raidStatChip','🐾 '+p.roster.length+'종 · '+total+'마리'),$r('span','raidStatChip raidStatItem','✨ 행운 결정 '+p.items+'개'));
 meta.append(nameRow,xpBar,$r('small','raidTrainerXpText','경험치 '+xpPart+'/'+p.xpNeeded+' · 레이드 '+p.wins+'승'),stats);
 top.append(avatarBtn,meta);
 card.append(top);
 const medals=$r('div','raidTrainerMedals');for(const b of TRAINER_BADGES){const badge=$r('span','raidMedal'+(p.level>=b.level?' earned':''),b.icon+' '+(p.level>=b.level?b.name:'Lv.'+b.level));badge.title=b.name+' · '+b.benefit;medals.append(badge)}card.append(medals,button('🏅 훈장·레벨 혜택',()=>renderMedals(role),'raidMedalButton'));
 const mons=$r('div','raidTrainerMons');
 if(p.roster.length){
  const featured=[...p.roster].sort((a,b)=>(b.monLevel-a.monLevel)||(b.power-a.power)||(b.count-a.count)||(a.id-b.id)).slice(0,4);
  for(const m of featured){const badge=$r('div','raidMiniMon');badge.append(art(m),$r('span','',m.name),$r('small','','Lv.'+m.monLevel));mons.append(badge)}
  if(p.roster.length>4)mons.append($r('div','raidMiniMore','+'+(p.roster.length-4)+'종'));
 }else{
  mons.append($r('small','raidMiniEmpty','아직 잡은 포켓몬이 없어요. 레이드나 포획 게임으로 모아 보세요!'));
 }
 card.append(mons);
 const actions=$r('div','raidTrainerActions');
 const edit=button('🎨 꾸미기',()=>renderAvatarEditor(role),'raidCustomizeBtn');edit.dataset.customizeRole=role;
 actions.append(edit,button('📖 포켓몬 보기',()=>renderCollection(role,renderRaidMenu),'raidMiniDexBtn'));
 card.append(actions);
 return card;
}
function renderMedals(role){const p=profile(role),body=shell(NAMES[role]+'의 훈장');body.append($r('h2','','Lv.'+p.level+' · '+(p.level>=30?'마스터 트레이너':'성장 중인 트레이너')),$r('p','','다음 레벨 경험치 '+p.xpPart+'/'+p.xpNeeded));for(const b of TRAINER_BADGES){const item=$r('div','raidSetting raidMedalDetail'+(p.level>=b.level?' earned':''));item.append($r('strong','',b.icon+' '+b.name+' · Lv.'+b.level),$r('p','',b.benefit),$r('small','',p.level>=b.level?'획득 완료':'아직 잠겨 있어요'));body.append(item)}body.append(button('↩ 캐릭터 화면',renderRaidMenu));root.append(body)}
function awardTrainerXp(role,kind,fields,id){const before=profile(role).level,e=addEvent(role,kind,{...fields,xpVersion:2},id),after=profile(role).level;if(after>before&&battle?.players?.[role]){const p=battle.players[role];p.levelUps||=[];p.levelUps.push({before,after});sound('special')}return e}
function levelUpCard(role,p){if(!p.levelUps?.length)return null;const first=p.levelUps[0].before,last=p.levelUps.at(-1).after,el=$r('div','raidLevelUp'+(p.levelUpsShown===last?' raidLevelUpShown':''));p.levelUpsShown=last;el.append($r('strong','','✨ LEVEL UP! '+first+' → '+last),$r('small','','기본 공격력과 체력이 성장했어요!'));for(const b of trainerBadges(last).filter(b=>b.level>first))el.append($r('div','raidLevelAward',b.icon+' '+b.name+' · '+b.benefit));const newTiers=Object.values(raidTiers(battle.mode)).filter(t=>t.level>first&&t.level<=last);if(newTiers.length)el.append($r('small','','새 도전 등급: '+newTiers.map(t=>t.label).join(' · ')));return el}
function renderAvatarEditor(role,initialDraft=null,initialTab='hat'){
 if(!root||!ROLES.includes(role))return;
 const p=profile(role),total=p.roster.reduce((n,m)=>n+m.count,0);
 const draft=cleanAvatar(role,initialDraft||p.avatar);
 let tab=initialTab;
 const body=shell(NAMES[role]+' 캐릭터 꾸미기');
 body.classList.add('raidAvatarEditor');
 const layout=$r('div','raidAvatarLayout');
 const previewCard=$r('div','raidAvatarPreviewCard');
 previewCard.dataset.editorRole=role;
 const stage=$r('div','raidAvatarPreviewStage');
 const info=$r('div','raidAvatarPreviewInfo');
 info.append($r('h2','',NAMES[role]+' · Lv.'+p.level),$r('p','','🐾 '+p.roster.length+'종 '+total+'마리 · ✨ 행운 결정 '+p.items+'개'));
 const quick=$r('div','raidAvatarQuick');
 const wardrobe=$r('div','raidWardrobe');
 const tabs=$r('div','raidWardrobeTabs');
 const panel=$r('div','raidWardrobePanel');
 const TAB_DEFS=[['hat','🧢 모자'],['face','🕶 얼굴'],['item','🎒 장신구'],['effect','✨ 효과'],['hair','💇 머리'],['style','👕 옷·배경']];
 function updatePreview(){stage.innerHTML=buildTrainerSvg(role,draft)}
 function renderChoiceGroup(key,title,isColor=false){
  const sec=$r('div','raidWardrobeSection');
  if(title)sec.append($r('small','raidWardrobeLabel',title));
  const grid=$r('div','raidWardrobeGrid'+(isColor?' raidColorGrid':''));
  for(const entry of AVATAR_OPTS[key]){
   const [id,label,visual]=entry;
   const btn=button('',()=>{draft[key]=id;updatePreview();renderWardrobe()},'raidWardrobeItem'+(draft[key]===id?' selected':''));
   btn.dataset.avatarKey=key;btn.dataset.avatarVal=id;
   btn.setAttribute('aria-pressed',String(draft[key]===id));
   if(isColor){const sw=$r('span','raidColorSwatch');sw.style.background=visual;btn.append(sw,$r('span','',label))}
   else{btn.append($r('span','raidWardrobeIcon',visual),$r('span','',label))}
   grid.append(btn);
  }
  sec.append(grid);return sec;
 }
 function renderWardrobe(){
  tabs.replaceChildren();
  for(const [id,label] of TAB_DEFS){
   const t=button(label,()=>{tab=id;renderWardrobe()},'raidWardrobeTab'+(tab===id?' active':''));
   t.dataset.wardrobeTab=id;t.setAttribute('aria-pressed',String(tab===id));
   tabs.append(t);
  }
  panel.replaceChildren();
  if(tab==='hair'){panel.append(renderChoiceGroup('hair','머리 모양'),renderChoiceGroup('hairColor','머리 색',true))}
  else if(tab==='style'){panel.append(renderChoiceGroup('outfit','옷 색깔',true),renderChoiceGroup('bg','배경 분위기',true))}
  else{panel.append(renderChoiceGroup(tab,''))}
 }
 quick.append(
  button('🎲 랜덤 꾸미기',()=>{for(const k of AVATAR_KEYS)draft[k]=pick(AVATAR_OPTS[k])[0];updatePreview();renderWardrobe()}),
  button('↺ 기본 모습',()=>{Object.assign(draft,cleanAvatar(role,DEFAULT_AVATAR[role]));updatePreview();renderWardrobe()})
 );
 previewCard.append(stage,info,quick);
 wardrobe.append(tabs,panel);
 layout.append(previewCard,wardrobe);
 const footer=$r('div','raidAvatarFooter');
 footer.append(
  button('↩ 취소',()=>renderRaidMenu()),
  button('✓ 저장하고 돌아가기',()=>{
   const clean=cleanAvatar(role,draft),cur=cleanAvatar(role,p.avatar);
   if(AVATAR_KEYS.some(k=>clean[k]!==cur[k])){try{addEvent(role,'avatar',{avatar:clean});sound('special')}catch(e){alert(e.message);return}}
   renderRaidMenu();
  },'raidPrimary')
 );
 body.append(layout,footer);
 updatePreview();renderWardrobe();
 root.append(body);
}
function renderRaidMenu(){const body=shell('협동 레이드',()=>requestSettings(renderLobby));body.classList.add('raidRaidLobby','raidEntry');const intro=$r('div','raidEntryHero');const head=$r('div','raidEntryHead');head.append($r('h1','','⚔ '+raidTitle()),$r('p','',raidMode()==='cooperative'?'두 아이가 함께 도전해 전설·환상 보스를 해금해요.':'내 포켓몬을 키우며 혼자 도전해요.'));const roles=raidRoles(),trainers=$r('div','raidTrainerGrid'+(roles.length===1?' raidTrainerGridSolo':''));for(const r of roles)trainers.append(trainerCard(r));intro.append(head,trainers,button('레이드 시작',beginRaidSelection,'raidPrimary raidEntryStart'));body.append(intro);const controls=$r('div','raidLobbyControls');controls.append(button('통합 포획 목록',()=>renderCollection(null,renderRaidMenu)));body.append(controls);root.append(body)}
function renderBossBoard(){if(!root)return;const body=shell('레이드 보스 선택');body.classList.add('raidRaidLobby','raidBossBoard');const level=teamLevel(),next=Object.values(raidTiers()).find(t=>t.level>level),cScale=counterScaleFor(raidRoles());body.append(button('↩ 캐릭터 화면',()=>{resetRaidSelection();renderLobby()},'raidBackToTrainer'),$r('p','raidUnlockText',raidRoles().map(r=>NAMES[r]+' Lv.'+profile(r).level).join(' · ')+(raidMode()==='cooperative'?' · 팀 Lv.'+level:'')+(next?' · '+next.label+' 해금 Lv.'+next.level:' · 모든 등급 도전 가능')));if(!bossOptions.length){body.append($r('h2','',''+(previewError||'도전할 보스 3마리를 찾는 중…')));if(previewError)body.append(button('다시 불러오기',()=>{previewError='';renderBossBoard()},'raidPrimary'));else ensureBossOptions()}else{const grid=$r('div','raidBossChoiceGrid');for(const boss of bossOptions){const card=$r('div','raidBossChoice');card.dataset.tier=boss.tier;card.append($r('strong','raidBossGrade',boss.rarity+' · Lv.'+boss.requiredLevel+'부터'),art(boss),$r('h2','',boss.name),$r('p','','타입 '+boss.types.map(t=>types[t]||t).join(' · ')),$r('small','','♥ '+boss.hp+' · 반격 '+Math.round(boss.interval*cScale/100)/10+'초'));const pickBoss=button(canChallenge(boss)?'도전하기':'레벨 부족',()=>{if(!canChallenge(boss))return;previewBoss=boss;selected={};ready={};rosterScroll={};renderLobby()},'raidPrimary');pickBoss.disabled=!canChallenge(boss);card.append(pickBoss);grid.append(card)}body.append(grid)}root.append(body)}
function renderLobby(){if(!root)return;if(!raidSelecting){renderRaidMenu();return}if(!previewBoss){renderBossBoard();return}for(const el of root.querySelectorAll?.('.raidRosterList[data-roster-role]')||[])rosterScroll[el.dataset.rosterRole]=el.scrollTop||0;const body=shell('출전 포켓몬 선택');body.classList.add('raidRaidLobby');const hero=$r('div','raidBossPreview'),cScale=counterScaleFor(raidRoles());if(previewBoss){const info=$r('div','');info.append($r('h2','',previewBoss.name+' · '+previewBoss.rarity+' 레이드'),$r('p','','타입 '+previewBoss.types.map(t=>types[t]||t).join(' · ')),$r('p','','추천 공격 타입: '+recommendedTypes(previewBoss.types)),$r('small','','체력 '+previewBoss.hp+' · 첫 반격 '+Math.round(previewBoss.first*cScale/100)/10+'초 · 이후 '+Math.round(previewBoss.interval*cScale/100)/10+'초'));hero.append(art(previewBoss),info)}else{hero.append($r('p','',previewError||'레이드 보스를 찾는 중…'));if(previewError)hero.append(button('다시 불러오기',()=>{previewError="";renderLobby()}));else ensureBossOptions()}body.append(hero);if(!previewBoss){root.append(body);return}const controls=$r('div','raidLobbyControls');controls.append(button('↩ 캐릭터 화면',()=>{resetRaidSelection();renderLobby()}),button('↩ 보스 선택',()=>{previewBoss=null;selected={};ready={};rosterScroll={};renderLobby()}),button('통합 포획 목록',()=>renderCollection(null)),button('보유 몬스터 새로고침',async()=>{await Promise.all(raidRoles().map(sync));if(root&&!battle)renderLobby()}));body.append(controls);const grid=$r('div','raidRosterGrid');
 for(const role of raidRoles()){const p=profile(role),aScale=roleTuning(role).attackScale,card=$r('div','raidRoster');card.append($r('h2','',NAMES[role]+' · Lv.'+p.level),$r('p','','경험치 '+p.xp+' · 기본 공격력 '+raidAttackPower(p.level,0,1,1,aScale)+' · '+p.wins+'승'));const status=$r('small','',syncState[role]);status.dataset.raidSync=role;card.append(status);const list=$r('div','raidRosterList');list.dataset.rosterRole=role;list.setAttribute('aria-label','약점 공격 상성 및 레벨 순서');if(p.roster.length)card.append($r('small','raidRosterSortHint','약점 공격 순으로 정렬 중…'));if(!p.roster.length){list.append($r('p','','포획 기록을 가져오거나 연습 몬스터로 시작하세요.'))}
 for(const m of [...p.roster].sort((a,b)=>b.monLevel-a.monLevel||a.id-b.id)){const item=tap('',()=>{selected[role]=m;ready[role]=false;renderLobby()},'raidMon');if(selected[role]?.id===m.id)item.classList.add('selected');item.append(art(m),$r('strong','',m.name),$r('small','','Lv.'+(m.monLevel||1)+' · '+m.count+'마리 · 강화 '+m.power),$r('small','', routeLabel(m)));const traits=$r('div','raidMonTraits');traits.dataset.traitId=String(m.id);traits.dataset.role=role;traits.dataset.level=String(p.level);traits.dataset.power=String(m.power||0);traits.dataset.monLevel=String(m.monLevel||1);traits.append($r('small','','타입 확인 중…'));item.dataset.rosterId=String(m.id);item.dataset.monLevel=String(m.monLevel||1);item.append(traits);list.append(item)}
 card.append(list);const train=button('연습 몬스터 사용',()=>{selected[role]={id:role==='dohu'?1:4,name:role==='dohu'?'연습 파트너 A':'연습 파트너 B',power:0,monLevel:1,practice:true};ready[role]=false;renderLobby()});train.classList.add('raidPractice');card.append(train);if(selected[role]){const chosen=$r('div','raidChosenInfo'),title=$r('strong','raidSelected','출전: '+selected[role].name+' · Lv.'+(selected[role].monLevel||1));chosen.append(title);const affinity=$r('small','raidAffinity','공격 상성 확인 중…');chosen.append(affinity);card.append(chosen);const boss=previewBoss;details(selected[role],boss).then(d=>{if(!affinity.isConnected)return;const best=d.moves[0],mult=effectiveness(best.type,boss.types);title.textContent='출전: '+d.name+' · Lv.'+(d.monLevel||1)+' · ⚔ '+raidAttackPower(p.level,d.power,d.strength,d.monLevel,aScale,d.tier)+' · ♥ '+raidHealth(p.level,d.baseHP,d.monLevel,d.tier);affinity.textContent='공격 '+best.name+' ×'+mult;affinity.dataset.good=String(mult>1)}).catch(()=>{if(affinity.isConnected)affinity.textContent='공격 정보를 불러오지 못했어요.'})}

 const start=tap(ready[role]?'✓ 준비 완료':'⚔ '+NAMES[role]+' 시작',()=>markReady(role),'raidPrimary raidReadyButton');start.dataset.readyRole=role;start.disabled=busy||!selected[role];start.setAttribute('aria-pressed',String(!!ready[role]));card.append(start);grid.append(card)}body.append(grid);root.append(body);for(const el of body.querySelectorAll?.('.raidRosterList[data-roster-role]')||[]){const top=rosterScroll[el.dataset.rosterRole];if(top)el.scrollTop=top}watchTraits(body)}
function markReady(role){if(!root||busy||!previewBoss||!selected[role]||!raidRoles().includes(role))return;ready[role]=!ready[role];const b=root.querySelector('[data-ready-role="'+role+'"]');if(b){b.textContent=ready[role]?'✓ 준비 완료':'⚔ '+NAMES[role]+' 시작';b.setAttribute('aria-pressed',String(ready[role]))}if(raidRoles().length&&raidRoles().every(r=>ready[r]&&selected[r]))startRaid()}
async function renderRaidEvolution(role,m,back=renderLobby){const ticket=session;const body=shell(NAMES[role]+'의 진화');body.append($r('p','','진화 정보를 불러오는 중…'),button('↩ 돌아가기',back));root.append(body);try{const choices=await getCatchEvolutionChoices(m.id);if(!root||session!==ticket||!body.isConnected)return;body.firstChild.textContent=choices.length?'진화할 모습을 골라 주세요.':'더 진화할 수 없어요.';const list=$r('div','raidRosterList');for(const target of choices){const cost=target.mega?4:2,btn=button('',()=>{if(m.count<cost+1)return;if(!confirm((cost+1)+'마리 중 '+cost+'마리를 사용해 진화할까요?'))return;try{addEvent(role,'raidEvolve',{from:m.id,mon:cleanMon(target),cost,via:'unified'});const next=profile(role).roster.find(x=>x.id===target.id);if(next){selected[role]=next;ready[role]=false;sound('special')}back()}catch(e){alert(e.message)}},'raidMon');btn.disabled=m.count<cost+1;btn.append(art(target),$r('strong','',target.name),$r('small','',m.count+' / '+(cost+1)+'마리'));list.append(btn)}body.insertBefore(list,body.lastChild)}catch{if(body.isConnected)body.firstChild.textContent='진화 정보를 불러오지 못했어요.'}}
// Six-digit pairing is a temporary rendezvous, never the permanent encryption key.
const pairSessions={},pairTTL=10*60*1000;
function sixCode(){let n;do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4294000000);return String(n%1000000).padStart(6,'0')}
async function pairLookup(n){return hex(await digest('raid-pair-v1:'+n))}
async function pairKey(){return crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey'])}
async function pubKey(k){return base64(new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey)))}
async function sharedKey(k,pub){return crypto.subtle.deriveKey({name:'ECDH',public:await crypto.subtle.importKey('raw',unb64(pub),{name:'ECDH',namedCurve:'P-256'},false,[])},k.privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function fingerprint(v){return hex(await digest(v)).slice(0,6).toUpperCase()}
function pairEnvelope(m){return {id:m.id,iv:'AAAAAAAAAAAAAAAA',data:base64(enc.encode(JSON.stringify(m)))}}
async function pairPost(n,m){await req('push',{key:await pairLookup(n),events:[pairEnvelope(m)]})}
async function pairRead(n){let cursor='',items=[],pages=0;do{const r=await req('pull',{key:await pairLookup(n),cursor});for(const e of r.events||[]){try{const m=JSON.parse(dec.decode(unb64(e.data)));if(m.id===e.id&&m.exp>Date.now()&&m.exp<Date.now()+pairTTL+60000)items.push(m)}catch{}}cursor=r.cursor||''}while(cursor&&++pages<5);return items}
function canChangeCode(role){return Object.values(events()[role]||{}).every(e=>e.kind==='avatar'||e.kind==='raidConfig'||(e.kind==='import'&&!e.items.length))}
function linkCode(role,value){const now=settings();value=codeText(value);if(!validCode(value))throw Error('연결 코드를 확인해 주세요.');if(now.codes[role]&&codeText(now.codes[role])!==value&&!canChangeCode(role))throw Error('기존 기록이 있는 프로필은 연결을 바꾸지 않도록 보호했어요.');if(ROLES.some(r=>r!==role&&codeText(now.codes[r])===value))throw Error('두 아이는 서로 다른 코드를 사용해야 해요.');if(codeText(now.codes[role])!==value)delete syncMetaCache[role];now.codes[role]=value;saveSettings(now)}
function pairingPanel(role,card){
 const block=$r('div','raidSetting'),hint=$r('p','','숫자 6자리로 기기 연결 (10분 유효)');block.append(hint);
 const number=$r('input');number.inputMode='numeric';number.maxLength=6;number.placeholder='연결할 새 기기의 숫자 6자리';
 const output=$r('p','','');output.style.wordBreak='break-word';
 const receive=button('새 기기 · 6자리 코드 만들기',async()=>{try{if(settings().codes[role]&&!canChangeCode(role))throw Error('이미 기록이 있는 연결입니다. 기존 코드를 유지하세요.');receive.disabled=true;const key=await pairKey(),pub=await pubKey(key),n=sixCode(),id='p-'+uid(),exp=Date.now()+pairTTL;pairSessions[role]={key,pub,n,id,exp};await pairPost(n,{kind:'request',role,pub,id,exp});output.textContent='연결 숫자 '+n+' / 확인 표시 '+await fingerprint(pub)+' · 원래 기기에 입력하세요. 승인 후 아래 승인 확인을 누르세요.'}catch(e){output.textContent=e.message}finally{receive.disabled=false}});
 const check=button('새 기기 · 승인 확인',async()=>{try{const p=pairSessions[role];if(!p||p.exp<=Date.now())throw Error('먼저 새 기기에서 코드를 생성하세요.');check.disabled=true;const offers=(await pairRead(p.n)).filter(m=>m.kind==='response'&&m.request===p.id&&m.role===role);if(!offers.length){output.textContent='원래 기기 승인 대기 중 · 연결 숫자 '+p.n+' / 확인 표시 '+await fingerprint(p.pub)+' (서버 반영에 잠시 걸릴 수 있어요.)';return}for(const m of offers){try{const key=await sharedKey(p.key,m.pub);const code=dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(m.iv),additionalData:enc.encode(p.id)},key,unb64(m.data)));if(!validCode(code))continue;const fp=await fingerprint(m.pub+m.data+p.id);if(!confirm('원래 기기에 표시된 승인 확인 표시가 '+fp+'와 같은가요? 일치할 때만 확인하세요.'))continue;linkCode(role,code);delete pairSessions[role];await sync(role);if(root)renderSettings();return}catch(e){output.textContent=e.message}}output.textContent='승인 정보를 확인하지 못했어요. 원래 기기에서 다시 확인해 주세요.'}catch(e){output.textContent=e.message}finally{check.disabled=false}});
 const send=button('원래 기기 · 연결 승인',async()=>{try{const n=number.value.trim(),cfg=settings();if(!/^[0-9]{6}$/.test(n))throw Error('새 기기에 표시된 숫자 6자리를 입력하세요.');if(!profile(role).roster.length&&legacyItems().length&&!ROLES.some(importedHere)&&confirm('이 기기의 기존 포획 기록을 '+NAMES[role]+'에게 가져온 뒤 연결할까요?'))importExisting(role);let value=codeText(cfg.codes[role]);if(!validCode(value)){value=codeText(generateCode());linkCode(role,value);await sync(role)}send.disabled=true;const requests=(await pairRead(n)).filter(m=>m.kind==='request'&&m.role===role&&typeof m.pub==='string'&&m.pub.length<200);if(!requests.length)throw Error('연결 요청이 아직 없어요. 새 기기에서 코드를 만든 뒤 잠시 기다렸다 다시 누르세요.');for(const m of requests){const fp=await fingerprint(m.pub);if(!confirm(NAMES[role]+' 새 기기의 확인 표시가 '+fp+'와 같은가요? 실제 화면과 일치할 때만 승인하세요.'))continue;const key=await pairKey(),pub=await pubKey(key),shared=await sharedKey(key,m.pub),iv=crypto.getRandomValues(new Uint8Array(12)),data=base64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(m.id)},shared,enc.encode(value))));await pairPost(n,{kind:'response',role,request:m.id,id:'r-'+uid(),pub,iv:base64(iv),data,exp:m.exp});output.textContent='승인 완료 · 확인 표시 '+await fingerprint(pub+data+m.id)+' / 새 기기에서 승인 확인을 눌러주세요.';return}output.textContent='승인하지 않았어요.'}catch(e){output.textContent=e.message}finally{send.disabled=false}});
 block.classList.add('raidPair');const receiveMode=button('다른 기기에서 받기',()=>{receive.hidden=false;check.hidden=false;number.hidden=true;send.hidden=true;output.textContent='새 기기에서 숫자 코드를 만들어요.'}),sendMode=button('다른 기기로 보내기',()=>{receive.hidden=true;check.hidden=true;number.hidden=false;send.hidden=false;output.textContent='새 기기에 표시된 숫자 6자리를 입력하세요.'});receive.hidden=check.hidden=number.hidden=send.hidden=true;receive.textContent='6자리 숫자 만들기';check.textContent='승인 확인 · 가져오기';send.textContent='연결 승인';block.append(receiveMode,sendMode,receive,check,number,send,output);card.append(block);
}
function deviceKind(){const cfg=settings();if(['phone','tablet','large'].includes(cfg.deviceKind))return cfg.deviceKind;if(cfg.deviceMode==='shared')return 'large';const screen=window.screen;return screen&&Math.min(screen.width,screen.height)>=600?'tablet':'phone'}
function deviceMode(){return settings().deviceMode==='shared'&&deviceKind()==='large'?'shared':'personal'}
function raidMode(){return deviceMode()==='shared'?'cooperative':'solo'}
function raidRoles(){return raidMode()==='cooperative'?[...ROLES]:activeRole()?[activeRole()]:[]}
function battleRoles(){return battle?.roles||ROLES}
function resetRaidSelection(){session++;raidSelecting=false;previewBoss=null;bossOptions=[];previewBusy=false;previewError='';selected={};ready={};rosterScroll={}}
function raidTitle(){return raidMode()==='cooperative'?'2인 협동 레이드':'1인 레이드'}
function parentMode(){return deviceMode()==='personal'&&settings().active==='parent'}
function activeRole(){const c=settings();return deviceMode()!=='shared'&&ROLES.includes(c.active)?c.active:null}
function settingsButtonLabel(){return '⚙ '+(deviceMode()==='shared'?'공용':parentMode()?'엄빠':activeRole()?NAMES[activeRole()]:'설정')}
function applyDeviceMode(){document.documentElement.dataset.raidDevice=deviceMode();document.documentElement.dataset.raidDeviceKind=deviceKind();const label=settingsButtonLabel(),title='부모 설정 · 기기·계정',buttons=new Set([...(document.querySelectorAll?.('[data-family-account]')||[]),document.querySelector?.('#familyAccount')].filter(Boolean));for(const b of buttons){b.textContent=label;b.title=title;b.setAttribute('aria-label',title)}}
let parentUnlocked=false;
function parentQuestion(){const a=range(6,12),b=range(3,9);return {a,b,answer:a*b}}
function requestSettings(back=close){if(!root&&!openRoot())return;settingsBack=back;parentUnlocked=false;renderParentGate()}
function openSettings(){requestSettings(close)}
function renderParentGate(){if(!root)return;const body=shell('부모 확인');body.classList.add('raidParentGate');const q=parentQuestion(),card=$r('div','raidParentCard');card.append($r('h2','','부모님만 설정할 수 있어요'),$r('strong','raidParentMath',q.a+' × '+q.b+' = ?'));const input=$r('input');input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=3;input.placeholder='정답 입력';input.setAttribute('aria-label','부모 확인 곱셈 정답');const note=$r('p','raidParentNote','');const verify=()=>{if(/^\d+$/.test(input.value.trim())&&Number(input.value)===q.answer){parentUnlocked=true;renderSettings()}else{note.textContent='다시 확인해 주세요.';input.value=''}};input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();verify()}};card.append(input,button('설정 열기',verify,'raidPrimary'),note,button('취소',()=>{const back=settingsBack;settingsBack=null;parentUnlocked=false;(back||close)()}));body.append(card);root.append(body)}

async function accountRequest(action,body){const r=await fetch(URL+'/v3/account/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});let data={};try{data=await r.json()}catch{}if(r.status===404)throw Error('Cloudflare 로그인 서버 업데이트가 필요해요.');if(!r.ok)throw Error(data.error||'로그인 연결 오류 '+r.status);return data}
function accountPanel(role,card){const cfg=settings(),existing=cfg.accounts?.[role];if(existing){const connected=$r('div','raidConnectedAccount');connected.append($r('strong','','✓ '+existing),$r('small','','계정 연결됨 · 자동 동기화'));card.append(connected);return}const form=$r('div','raidAccountForm');form.append($r('strong','',existing?'로그인: '+existing:'아이디 · 6자리 코드'));const id=$r('input');id.placeholder='가족 전용 아이디 (영문·숫자)';id.autocomplete='username';id.maxLength=40;id.value=existing||'';const pin=$r('input');pin.type='password';pin.inputMode='numeric';pin.autocomplete='current-password';pin.maxLength=6;pin.placeholder='숫자 6자리 코드';const out=$r('p','raidAccountStatus','');const login=button('로그인',()=>run(false),'raidPrimary'),register=button('처음 등록',()=>run(true));async function run(create){try{login.disabled=register.disabled=true;const username=id.value.trim().toLowerCase(),code=pin.value.trim();if(!/^[a-z0-9][a-z0-9_-]{3,39}$/.test(username)||!/^\d{6}$/.test(code))throw Error('아이디는 영문·숫자 4자 이상, 코드는 숫자 6자리로 입력하세요.');const current=settings();if(current.accounts?.[role]&&current.accounts[role]!==username)throw Error('기존 계정 보호를 위해 다른 아이디로 변경할 수 없어요.');if(ROLES.some(r=>r!==role&&current.accounts?.[r]===username))throw Error('두 아이의 아이디는 달라야 해요.');if(create&&current.accounts?.[role])throw Error('이미 등록한 계정이에요. 로그인으로 연결하세요.');if(create&&!confirm('이 기기의 '+NAMES[role]+' 기록을 새 계정에 연결할까요? 기존 포획 기록은 삭제되지 않아요.'))return;if(create&&deviceMode()!=='shared'&&!ROLES.some(importedHere)&&legacyItems().length&&confirm('기존 공용 포획 기록이 '+NAMES[role]+'의 기록이라면 가져올까요?'))importExisting(role);let legacy=codeText(settings().codes[role]);if(create&&!validCode(legacy)){legacy=codeText(generateCode());linkCode(role,legacy)}out.textContent='연결 중…';const result=await accountRequest(create?'register':'login',{username,pin:code,role,...(create?{code:legacy}:{})});if(!validCode(result.code)||result.role!==role)throw Error('다른 아이의 계정이거나 잘못된 응답이에요.');const now=settings();if(now.codes[role]&&codeText(now.codes[role])!==result.code){if(now.accounts?.[role])throw Error('기존 계정 기록과 연결이 달라요. 기록 보호를 위해 중단했어요.');if(!confirm('이 기기의 기존 '+NAMES[role]+' 기록을 로그인한 계정과 병합할까요? 기존 기록은 지우지 않아요.'))return;clearTimeout(syncTimers[role]);if(syncBusy[role])await syncBusy[role];clearTimeout(syncTimers[role]);delete syncAgain[role];delete syncMetaCache[role]}if(ROLES.some(r=>r!==role&&codeText(now.codes[r])===result.code))throw Error('두 아이의 기록을 하나의 계정에 연결할 수 없어요.');now.codes[role]=result.code;now.accounts={...now.accounts,[role]:username};if(now.deviceMode!=='shared'&&now.active!=='parent')now.active=role;saveSettings(now);applyDeviceMode();pin.value='';await sync(role);if(root)renderSettings()}catch(e){out.textContent=e.message}finally{login.disabled=register.disabled=false}}form.append(id,pin,login,register,out);card.append(form)}
function renderSettings(){if(!root||!parentUnlocked)return;const body=shell('기기 연결 · 부모 설정');const cfg=settings(),layout=$r('div','raidRosterGrid raidSettingsGrid'+(deviceMode()==='personal'?' raidSettingsPersonal':' raidSettingsShared'));const kind=$r('div','raidDeviceChoices');kind.append($r('label','','기기 종류'));const kinds=$r('div','raidModeChoice');for(const [value,label] of [['phone','스마트폰'],['tablet','일반 태블릿'],['large','대형 태블릿']]){const wrap=$r('label'),check=$r('input');check.type='radio';check.name='raidDeviceKind';check.checked=deviceKind()===value;check.onchange=()=>{const now=settings();now.deviceKind=value;if(value!=='large')now.deviceMode='personal';saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings()};wrap.append(check,document.createTextNode(label));kinds.append(wrap)}kind.append(kinds);body.append(kind);const mode=$r('div','raidModeChoice');for(const [value,label] of [['personal','개인 기기 · 1인'],['shared','공용 태블릿 · 2인']]){const wrap=$r('label'),check=$r('input');check.type='radio';check.name='raidDeviceMode';check.checked=deviceMode()===value;check.disabled=value==='shared'&&deviceKind()!=='large';check.onchange=()=>{if(value==='shared'&&deviceKind()!=='large')return;const now=settings();now.deviceMode=value;saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings()};wrap.append(check,document.createTextNode(label));mode.append(wrap)}body.append(mode);if(deviceKind()!=='large')body.append($r('small','raidSetupHint','2인 레이드는 대형 공용 태블릿에서만 이용할 수 있어요.'));const configured=(deviceMode()==='shared'||parentMode())?ROLES.every(r=>cfg.accounts?.[r]):activeRole()&&cfg.accounts?.[activeRole()];if(!configured)body.append($r('p','raidSetupHint','원래 기기에서 처음 등록하고, 다른 기기에서는 같은 아이디로 로그인하세요.'));if(deviceMode()==='personal'){const choose=$r('div','raidModeChoice');for(const r of [...ROLES,'parent']){const b=button(r==='parent'?'엄빠':NAMES[r],()=>{const now=settings();now.active=r;saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings();if(r==='parent')ROLES.forEach(scheduleSync)});b.dataset.parentUser=r;b.classList.toggle('selected',r==='parent'?parentMode():activeRole()===r);b.setAttribute('aria-pressed',String(r==='parent'?parentMode():activeRole()===r));choose.append(b)}body.append($r('label','','사용자'),choose)}
 body.append($r('small','raidSetupHint','무료 한도 절약: 새 기록은 자동 전송하고, 전체 자동 조회는 기록량에 따라 15분 이상 간격으로 진행해요. 필요하면 지금 동기화를 누르세요.'));
 if(parentMode()){const bar=$r('div','raidParentManagement');bar.append($r('strong','','두 아이 관리'),$r('small','','각 아이의 기존 계정으로 로그인하면 같은 기기에서 두 아이의 학습 통계와 포획 현황을 확인할 수 있어요.'));const refresh=button('두 아이 지금 동기화',async()=>{refresh.disabled=true;try{await Promise.all(ROLES.filter(r=>settings().codes[r]).map(sync))}finally{refresh.disabled=false;refreshSync()}},'raidPrimary');refresh.disabled=!ROLES.some(r=>cfg.codes[r]);refresh.dataset.parentSync='';bar.append(refresh);body.append(bar)}
 for(const role of ROLES){if(deviceMode()==='personal'&&activeRole()&&activeRole()!==role)continue;const card=$r('div','raidSetting');const p=profile(role);const ownedSummary=$r('p','','보유 '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리');ownedSummary.dataset.parentOwned=role;card.append($r('h2','',NAMES[role]),ownedSummary);
 const status=$r('small','',syncState[role]);status.dataset.raidSync=role;card.append(status);
 accountPanel(role,card);
 if(cfg.codes[role])card.append(button('지금 동기화',async()=>{await sync(role);if(root)renderSettings()}));
 const recovery=$r('details','raidAdvanced raidRecovery');recovery.dataset.legacyRecovery=role;recovery.hidden=!needsLegacyRecovery(role);recovery.append($r('summary','','이전 기록 복구'));
 const owned=legacyItems(),total=owned.reduce((n,m)=>n+m.count,0);
 if(legacyPending(role)){recovery.append($r('small','','옮기지 않은 이전 기록 '+new Set(owned.map(m=>m.id)).size+'종 '+total+'마리'));recovery.append(button('기존 기록 가져오기',async()=>{if(!confirm('이 기기의 기존 공용 기록을 '+NAMES[role]+'에게 가져올까요? 원본은 그대로 남습니다.'))return;try{const n=importExisting(role);await sync(role);alert(n.species+'종 '+n.total+'마리 새로 가져왔어요.');if(root)renderSettings()}catch(e){alert(e.message)}}))}
 recovery.append(button('기존 기록·백업 열기',()=>{close();openLegacyBackupSettings()}));
 const oldPair=$r('details','raidAdvanced');oldPair.append($r('summary','','이전 기기 연결'));pairingPanel(role,oldPair);recovery.append(oldPair);
 const advanced=$r('details','raidAdvanced'),summary=$r('summary','','이전 연결 코드');advanced.append(summary);const field=$r('input');field.type='password';field.autocomplete='off';field.placeholder='기존 연결 코드';field.value=cfg.codes[role]||'';advanced.append(field,button('표시/숨기기',()=>{field.type=field.type==='password'?'text':'password'}),button('기존 코드로 복구',async()=>{try{linkCode(role,field.value);await sync(role);if(root)renderSettings()}catch(e){alert(e.message)}}));recovery.append(advanced);card.append(recovery);
 const subject=$r('select'),level=$r('select');for(const [v,t] of [['mixed','한글·수학·영어·사고력 섞기'],['hangul','한글'],['math','수학'],['english','영어'],['logic','사고력']]){const op=$r('option','',t);op.value=v;subject.append(op)}for(const [v,t] of [['1','쉬움'],['2','기본']]){const op=$r('option','',t);op.value=v;level.append(op)}const difficulty=roleDifficulty(role);subject.dataset.configSubject=role;level.dataset.configLevel=role;subject.value=difficulty.subject;level.value=String(difficulty.level);
 const update=patch=>{try{setRoleConfig(role,patch)}catch(e){alert(e.message);refreshSync()}};
 subject.onchange=()=>update({subject:subject.value});level.onchange=()=>update({level:Number(level.value)});
 const shareDifficulty=button('현재 과목·난이도 모든 기기에 적용',()=>update({subject:subject.value,level:Number(level.value)}));shareDifficulty.dataset.shareDifficulty=role;
 card.append($r('label','','학습 과목'),subject,$r('label','','난이도'),level,shareDifficulty,$r('small','raidStudyHint','변경 시 새 설정만 자동 저장돼요. 자동 조회는 기록량에 따라 15분 이상 간격으로 진행하며, 바로 확인하려면 해당 기기에서 지금 동기화를 누르세요.'));
 const typePanel=$r('details','raidAdvanced raidQuestionSettings');typePanel.append($r('summary','','문제 유형별 설정'));
 const typeHint=$r('small','','선택한 유형만 출제해요. 과목에 선택된 유형이 없으면 체크된 다른 과목에서 출제해요.');typePanel.append(typeHint);
 const checks=[];const chosenTypes=new Set(roleConfig(role).questionTypes);
 for(const [sub,label] of Object.entries(SUBJECT_NAMES)){const group=$r('div','raidTypeGroup');group.append($r('strong','',label));for(const k of availableQuestionTypes(role).filter(k=>STUDY_TYPES[k][0]===sub)){const label=$r('label','raidTypeCheck'),ck=$r('input');ck.type='checkbox';ck.checked=chosenTypes.has(k);ck.dataset.typeRole=role;ck.dataset.questionType=k;checks.push(ck);ck.onchange=()=>{const list=checks.filter(x=>x.checked).map(x=>x.dataset.questionType);if(!list.length){ck.checked=true;alert('한 가지 이상의 문제 유형을 선택해 주세요.');return}update({questionTypes:list})};label.append(ck,$r('span','',STUDY_TYPES[k][1]));group.append(label)}typePanel.append(group)}
 typePanel.append(button('기본 문제 유형으로 복원',()=>update({questionTypes:defaultQuestionTypes(role)})));card.append(typePanel);
 const studySummary=$r('small','raidStudyHint',studySummaryText(role,p));studySummary.dataset.parentStudy=role;
 card.append(studySummary,button('📊 학습 통계 · 백데이터',()=>renderStudyStats(role),'raidStudyOpenBtn'));
 layout.append(card)}
 body.append(layout,button('↩ 돌아가기',()=>{const back=settingsBack;settingsBack=null;parentUnlocked=false;if(parentMode())close();else (back||renderLobby)()}));root.append(body)}
function downloadFile(name,mime,text){const blob=new Blob([text],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function renderStudyStats(role='dohu'){
 if(!root||!parentUnlocked)return;
 if(!ROLES.includes(role))role='dohu';
 const body=shell(NAMES[role]+' 학습 통계 · 백데이터');
 body.classList.add('raidStudyScreen');body.dataset.studyCurrent=role;
 const switcher=$r('div','raidLobbyControls');
 for(const r of ROLES){const b=button(NAMES[r],()=>renderStudyStats(r),r===role?'raidPrimary':'');b.dataset.studyRoleTab=r;switcher.append(b)}
 body.append(switcher);const syncRow=$r('div','raidLobbyControls'),syncLabel=$r('small','',syncState[role]);syncLabel.dataset.raidSync=role;const syncButton=button('통계 새로고침',async()=>{syncButton.disabled=true;await sync(role);if(root&&parentUnlocked&&root.querySelector('[data-study-current="'+role+'"]'))renderStudyStats(role)},'raidPrimary');syncButton.disabled=!settings().codes[role];syncRow.append(syncLabel,syncButton);body.append(syncRow);
 const p=profile(role),st=p.study,t=st.totals,rec=computeTuningRecommendation(st),tn=roleTuning(role);
 const kpis=$r('div','raidStudyKpis');
 const acc=t.n?Math.round(t.ok*100/t.n):0,avgSec=t.n?(t.ms/t.n/1000).toFixed(1):'0.0',maxSec=(t.maxMs/1000).toFixed(1),avgW=t.n?(t.w/t.n).toFixed(2):'0.00';
 for(const [label,val,sub] of [
  ['누적 풀이',t.n+'문제','레이드 '+st.sessions+'회 (1인 '+st.soloSessions+' · 협동 '+st.coopSessions+')'],
  ['정답률',acc+'%','정답 '+t.ok+' · 넘기기 '+t.sk],
  ['평균 풀이 시간',avgSec+'초','최대 '+maxSec+'초'],
  ['오답 횟수',t.w+'회','문제당 평균 '+avgW+'회']
 ]){const box=$r('div','raidStudyKpi');box.append($r('small','',label),$r('strong','',val),$r('small','',sub));kpis.append(box)}
 body.append(kpis);
 const tuneCard=$r('div','raidSetting raidTuningCard');
 tuneCard.append($r('h2','','밸런스 조정 & 추천 가이드'));
 tuneCard.append($r('p','raidTuningRec',rec.ready?'추천 설정: 반격 시간 '+Math.round(rec.counterScale*100)+'% · 공격력 '+Math.round(rec.attackScale*100)+'%':'추천 준비 중'),$r('small','',rec.reason));
 if(rec.weak.length){tuneCard.append($r('small','raidWeakHint','집중 연습 추천: '+rec.weak.map(w=>w.label+'(정답률 '+Math.round(w.acc*100)+'% · 평균 '+w.avgSec.toFixed(1)+'초 · 평균오답 '+w.avgW.toFixed(1)+'회)').join(' / ')))}
 const tuneGrid=$r('div','raidTuningGrid');
 const cSel=$r('select'),aSel=$r('select');
 cSel.dataset.tuningField='counterScale';aSel.dataset.tuningField='attackScale';
 for(const v of [0.7,0.8,0.9,1,1.1,1.2,1.3,1.4,1.5]){const op=$r('option','',Math.round(v*100)+'%'+(v===1?' (기본)':v<1?' (빠르게)':' (여유롭게)'));op.value=String(v);cSel.append(op)}
 for(const v of [0.7,0.8,0.85,0.9,1,1.1,1.2,1.3,1.4]){const op=$r('option','',Math.round(v*100)+'%'+(v===1?' (기본)':v<1?' (도전감↑)':' (지원↑)'));op.value=String(v);aSel.append(op)}
 cSel.value=String(tn.counterScale);aSel.value=String(tn.attackScale);
 const saveTune=patch=>{try{setRoleConfig(role,patch)}catch(e){alert(e.message)}renderStudyStats(role)};
 cSel.onchange=()=>saveTune({counterScale:Number(cSel.value)});aSel.onchange=()=>saveTune({attackScale:Number(aSel.value)});
 const cWrap=$r('div','raidTuningField');cWrap.append($r('label','','보스 반격 시간 배율'),cSel);
 const aWrap=$r('div','raidTuningField');aWrap.append($r('label','',NAMES[role]+' 공격력 배율'),aSel);
 tuneGrid.append(cWrap,aWrap);tuneCard.append(tuneGrid);
 const tuneActions=$r('div','raidLobbyControls');
 const applyRec=button('✨ 추천값 적용',()=>{saveTune(cleanTuning({counterScale:rec.counterScale,attackScale:rec.attackScale}))},'raidPrimary');
 applyRec.disabled=!rec.ready;applyRec.dataset.applyRec='';
 const resetTune=button('↺ 기본값(100%)',()=>{saveTune({counterScale:1,attackScale:1})});
 const shareTune=button('현재 밸런스 모든 기기에 적용',()=>saveTune({counterScale:Number(cSel.value),attackScale:Number(aSel.value)}));shareTune.dataset.shareTuning='';
 tuneActions.append(applyRec,resetTune,shareTune);tuneCard.append(tuneActions,$r('small','raidStudyHint','새 설정만 자동 저장돼요. 다른 기기는 다음 자동 조회 또는 수동 동기화 후 반영하며 반격 시간은 다음 레이드부터 적용돼요.'));
 body.append(tuneCard);
 const subjCard=$r('div','raidSetting');
 subjCard.append($r('h2','','과목별 요약'));
 const subjGrid=$r('div','raidSubjSummaryGrid');
 for(const s of Object.keys(SUBJECT_NAMES)){
  const b=st.subjects[s],box=$r('div','raidSubjBox');
  box.append($r('strong','',SUBJECT_NAMES[s]),$r('small','',b.n?(b.n+'문제 · 정답률 '+Math.round(b.ok*100/b.n)+'%'):'기록 없음'),$r('small','',b.n?('평균 '+(b.ms/b.n/1000).toFixed(1)+'초 · 오답 '+b.w+'회'):'-'));
  subjGrid.append(box);
 }
 subjCard.append(subjGrid);body.append(subjCard);
 const tableCard=$r('div','raidSetting');
 tableCard.append($r('h2','','문제 유형별 상세 통계'));
 if(!st.buckets.length){tableCard.append($r('p','','아직 기록된 문제가 없어요. 레이드에서 문제를 풀면 유형별 오답과 풀이 시간이 자동으로 쌓여요.'))}
 else{
  const wrap=$r('div','raidStudyTableWrap'),tbl=$r('table','raidStudyTable');
  const thead=$r('thead'),hr=$r('tr');
  for(const h of ['문제 유형','방식·난이도','시도/정답','정답률','오답(평균)','넘기기','평균 시간','최대 시간','평가'])hr.append($r('th','',h));
  thead.append(hr);tbl.append(thead);
  const tbody=$r('tbody');
  const sorted=[...st.buckets].sort((a,b)=>((1-b.ok/b.n)+(b.w/b.n)*0.4)-((1-a.ok/a.n)+(a.w/a.n)*0.4)||b.n-a.n);
  for(const b of sorted){
   const tr=$r('tr'),[cls,tag]=studyStatus(b);
   for(const cell of [b.label,(b.h?'손글씨':'키패드')+' · '+(b.l===1?'쉬움':'기본'),b.n+' / '+b.ok,Math.round(b.ok*100/b.n)+'%',b.w+' ('+(b.w/b.n).toFixed(1)+')',String(b.sk),(b.ms/b.n/1000).toFixed(1)+'초',(b.maxMs/1000).toFixed(1)+'초'])tr.append($r('td','',cell));
   const td=$r('td','');td.append($r('span','raidStudyBadge raidStudyBadge_'+cls,tag));tr.append(td);
   tbody.append(tr);
  }
  tbl.append(tbody);wrap.append(tbl);tableCard.append(wrap);
 }
 body.append(tableCard);
 const expCard=$r('div','raidSetting');
 expCard.append($r('h2','','백데이터 내보내기'));
 const expNote=$r('small','','누적 동기화 통계와 이 기기의 개별 풀이 기록 '+readStudyLog(role).length+'건을 JSON 또는 CSV(엑셀)로 내보낼 수 있어요.');
 const expRow=$r('div','raidLobbyControls');
 expRow.append(
  button('📋 JSON 복사',async()=>{try{const text=JSON.stringify(studyExportData(role),null,2);if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);expNote.textContent='JSON 백데이터를 클립보드에 복사했어요!'}else{expNote.textContent='이 브라우저에서는 자동 복사가 안 돼요. 아래 파일 저장을 이용해 주세요.'}}catch{expNote.textContent='복사에 실패했어요. 파일 저장을 이용해 주세요.'}}),
  button('⬇ JSON 저장',()=>{const day=new Date().toISOString().slice(0,10);downloadFile('pokedex-study-'+role+'-'+day+'.json','application/json;charset=utf-8',JSON.stringify(studyExportData(role),null,2));expNote.textContent='JSON 백데이터 파일을 저장했어요.'}),
  button('⬇ CSV(엑셀) 저장',()=>{const day=new Date().toISOString().slice(0,10);downloadFile('pokedex-study-'+role+'-'+day+'.csv','text/csv;charset=utf-8',studyCsv(role));expNote.textContent='CSV 통계 파일을 저장했어요.'})
 );
 expCard.append(expNote,expRow);
 body.append(expCard,button('↩ 부모 설정으로',()=>renderSettings()));
 root.append(body);
}
const rareIds=[144,145,146,150,151,243,244,245,249,250,251,377,378,379,380,381,382,383,384,385,386,480,481,482,483,484,485,487,488,491,492,493,638,639,640,643,644,645,646,716,717,718,785,786,787,788,791,792,800,888,889,890,898,1001,1002,1003,1004,1007,1008,1024];
const pokemonCache=new Map(),speciesCache=new Map(),raidMoveCache=new Map();let traitPending=[],traitRunning=0;
function pokemonInfo(id){if(!pokemonCache.has(id))pokemonCache.set(id,get('pokemon/'+id).catch(e=>{pokemonCache.delete(id);throw e}));return pokemonCache.get(id)}
function speciesForRaid(p,id){const key=p.species?.url||'pokemon-species/'+id;if(!speciesCache.has(key))speciesCache.set(key,get(key).catch(()=>null));return speciesCache.get(key)}
function raidMoveInfo(url){if(!raidMoveCache.has(url))raidMoveCache.set(url,get(url).catch(e=>{raidMoveCache.delete(url);throw e}));return raidMoveCache.get(url)}
async function raidMonTier(p,id){const sp=await speciesForRaid(p,id),total=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||400;return bossTier(sp||{is_mythical:mythicalCandidates.includes(id),is_legendary:rareIds.includes(id)&&!mythicalCandidates.includes(id)},total)}
function pokemonStrength(p){const total=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||400;return Math.max(.8,Math.min(1.6,.8+(total-280)/400))}
function pokemonBaseHP(p){return p.stats?.find(x=>x.stat?.name==='hp')?.base_stat||60}
function rosterCompare(a,b){return (Number(b.dataset.affinity??-1)-Number(a.dataset.affinity??-1))||(Number(b.dataset.monLevel)-Number(a.dataset.monLevel))||(Number(a.dataset.rosterId)-Number(b.dataset.rosterId))}
function sortRoster(list){if(!list?.isConnected||list.dataset.dragging==='1')return;const cards=[...list.children].filter(el=>el.dataset.rosterId);if(cards.some(el=>el.dataset.affinity===undefined))return;const hint=list.parentNode?.querySelector?.('.raidRosterSortHint');if(hint)hint.textContent='약점 공격 우선 · 같은 상성은 Lv. 높은 순';const sorted=[...cards].sort(rosterCompare);if(sorted.some((el,i)=>el!==cards[i])){const top=list.scrollTop;list.append(...sorted);list.scrollTop=top}}
async function populateTraits(node){const id=Number(node.dataset.traitId),boss=previewBoss;try{const p=await pokemonInfo(id);if(!node.isConnected)return;const row=$r('div','raidTraitTypes');for(const t of p.types||[]){const key=t.type.name,mark=typeof CATCH_TYPE_MARKS!=='undefined'?CATCH_TYPE_MARKS[key]:null;const chip=$r('span','raidTraitType',(mark?mark[0]+' ':'')+(types[key]||key));if(mark)chip.style.background=mark[1];row.append(chip)}const aScale=node.dataset.role?roleTuning(node.dataset.role).attackScale:1,level=Number(node.dataset.level),power=Number(node.dataset.power),ml=Number(node.dataset.monLevel),d=await details({id,power,monLevel:ml},boss);if(!node.isConnected||previewBoss!==boss)return;const attack=raidAttackPower(level,power,d.strength,ml,aScale,d.tier),hp=raidHealth(level,d.baseHP,ml,d.tier),affinity=boss?effectiveness(d.moves[0].type,boss.types):1,damage=damageFor(attack*Math.max(.8,Math.min(1.2,d.moves[0].power/60)),affinity),card=node.parentNode;node.replaceChildren(row,$r('small','raidMonAttack','⚔ '+attack+' · ♥ '+hp),$r('small','raidMonGrade',(RAID_TIERS[d.tier]?.label||'일반')+' · 공격 ×'+affinity+' · 예상 '+damage));if(card?.dataset){card.dataset.affinity=String(affinity);sortRoster(card.parentNode)}}catch{if(node.isConnected){node.textContent='타입 정보 확인 불가';if(node.parentNode?.dataset){node.parentNode.dataset.affinity='-1';sortRoster(node.parentNode.parentNode)}}}}
function pumpTraits(){while(traitRunning<3&&traitPending.length){const node=traitPending.shift();if(!node.isConnected)continue;traitRunning++;populateTraits(node).finally(()=>{traitRunning--;pumpTraits()})}}
function watchTraits(body){const nodes=[...body.querySelectorAll('[data-trait-id]')];traitPending=traitPending.filter(n=>n.isConnected);traitPending.push(...nodes);pumpTraits()}
const detailCache=new Map();
function recommendedTypes(defense){return Object.keys(types).filter(t=>effectiveness(t,defense)>1).sort((a,b)=>effectiveness(b,defense)-effectiveness(a,defense)).map(t=>(types[t]||t)+' ×'+effectiveness(t,defense)).join(' · ')||'일반 상성'}
const mythicalCandidates=[151,251,385,386,489,490,491,492,493,494,647,648,649,719,720,721,801,802,807,808,809,893,1025];
const RAID_TIERS={
 ordinary:{label:'일반',level:1,hp:[155,205],first:35000,interval:28000,attack:7,tries:3,catchBase:.20,catchAim:.50},
 strong:{label:'강력',level:3,hp:[230,295],first:32000,interval:24000,attack:9,tries:4,catchBase:.15,catchAim:.43},
 elite:{label:'최상급',level:5,hp:[330,420],first:30000,interval:21000,attack:10,tries:4,catchBase:.10,catchAim:.36},
 legendary:{label:'전설',level:8,hp:[480,600],first:28000,interval:17000,attack:12,tries:5,catchBase:.07,catchAim:.28},
 mythical:{label:'환상',level:12,hp:[620,760],first:26000,interval:15000,attack:13,tries:5,catchBase:.05,catchAim:.25}
};
function bossTier(sp,stats){return sp.is_mythical?'mythical':sp.is_legendary?'legendary':stats>=550?'elite':stats>=450?'strong':'ordinary'}
const SOLO_TIERS=Object.fromEntries(['ordinary','strong','elite'].map((k,i)=>{const r=RAID_TIERS[k];return [k,{...r,level:[1,4,7][i],hp:r.hp.map(n=>Math.round(n*.55)),first:Math.round(r.first*1.2),interval:Math.round(r.interval*1.2),attack:Math.max(1,Math.round(r.attack*.72)),tries:Math.max(2,r.tries-1),catchBase:r.catchBase,catchAim:r.catchAim}]}));
function raidTiers(mode=raidMode()){return mode==='cooperative'?RAID_TIERS:SOLO_TIERS}
function teamLevel(){const roles=raidRoles();return roles.length?Math.min(...roles.map(r=>profile(r).level)):1}
function canChallenge(boss,level=teamLevel(),mode=raidMode()){const rule=boss&&raidTiers(mode)[boss.tier];return !!rule&&level>=rule.level&&(!boss.mode||boss.mode===mode)}
function bossTierChoices(level,mode=raidMode()){const tiers=raidTiers(mode),unlocked=Object.keys(tiers).filter(k=>tiers[k].level<=level);const top=unlocked.length-1;return [unlocked[Math.max(0,top-2)],unlocked[Math.max(0,top-1)],unlocked[top]]}
const normalBossIds=[1,4,7,10,13,16,19,25,27,29,32,35,37,39,41,43,46,48,50,52,54,56,58,60,63,66,69,72,74,77,79,81,83,84,86,88,90,92,95,96,98,100,102,104,108,109,111,116,118,120,129,133,147,152,155,158,161,163,165,170,172,175,179,183,187,194,200,201,204,216,220,223,228,246,252,255,258,263,265,270,273,280,283,285,287,290,293,296,298,300,304,307,309,315,318,320,322,325,328,331,333,339,341,343,345,347,349,353,355,360,361,363,371,374];
const strongBossIds=[18,26,28,34,36,38,45,49,55,57,62,65,68,71,73,76,78,80,82,85,87,89,91,94,97,99,101,103,106,107,110,112,121,123,125,126,127,128,130,131,134,135,136,139,141,142,143,154,157,160,181,186,196,197,208,212,214,227,229,232,237,241,254,257,260,282,306,310,321,330,334,350,359,362,365,392,395,405,407,409,411,419,426,429,430,448,450,452,454,460,461,462,464,466,467,468,470,471,472,473,474,475,476,477,478];
const eliteBossIds=[59,149,248,289,373,376,445,635,637,706,784,887,901,998,475,671];
function buildBoss(sp,p,mode=raidMode()){const stats=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||420,tier=bossTier(sp,stats),rule=raidTiers(mode)[tier];if(!rule)return null;const ratio=Math.max(0,Math.min(1,(stats+pokemonBaseHP(p)*1.5-380)/480)),hp=Math.round(rule.hp[0]+(rule.hp[1]-rule.hp[0])*ratio);return {mode,evolutionDepth:sp.evolves_from_species?1:0,id:sp.id,name:ko(sp),types:p.types.map(t=>t.type.name),rarity:rule.label,tier,requiredLevel:rule.level,hp,first:rule.first,interval:rule.interval,attack:rule.attack,tries:rule.tries,catchBase:rule.catchBase,catchAim:rule.catchAim}}
async function loadBossOfTier(tier,seen,mode=raidMode()){const candidates=tier==='ordinary'?normalBossIds:tier==='strong'?strongBossIds:tier==='elite'?eliteBossIds:tier==='mythical'?mythicalCandidates:rareIds.filter(n=>!mythicalCandidates.includes(n));for(const id of shuffled(candidates).filter(id=>!seen.has(id)).slice(0,24)){seen.add(id);try{const sp=await get('pokemon-species/'+id),p=await get(sp.varieties.find(v=>v.is_default).pokemon.url),boss=buildBoss(sp,p,mode);if(boss?.tier===tier){if(typeof getCatchEvolutionDepth==='function')boss.evolutionDepth=await getCatchEvolutionDepth(sp);return boss}}catch{}}throw Error('보스 정보를 불러오지 못했어요.')}
async function loadBossOptions(level,mode=raidMode()){const seen=new Set(),result=[];for(const tier of bossTierChoices(level,mode))result.push(await loadBossOfTier(tier,seen,mode));return result}
const TIER_POWER={ordinary:1,strong:1.15,elite:1.35,legendary:1.6,mythical:1.75};
function raidAttackPower(level,power,strength=1,monLevel=1,attackScale=1,tier='ordinary'){const l=Math.max(0,Number(level||1)-1),ml=Math.max(0,Number(monLevel||1)-1),scale=1+Math.min(.65,.025*Math.min(l,20)+.008*Math.max(0,l-20)),growth=1+Math.min(1.1,.05*Math.min(ml,20)+.012*Math.max(0,ml-20)),st=Math.max(.85,Math.min(1.25,.85+(Math.max(.8,Math.min(1.6,Number(strength)||1))-.8)*.5)),tune=clampScale(attackScale,0.7,1.4);return Math.max(1,Math.round((10+Math.min(6,Math.max(0,Number(power)||0)))*scale*st*growth*tune*(TIER_POWER[tier]||1)*trainerBenefits(level).attackBonus))}
function raidHealth(level,baseHP=60,monLevel=1,tier='ordinary'){const base=75+Math.min(80,(Number(baseHP)||60)*.45)+Math.min(40,Math.max(0,Number(level||1)-1)*2)+Math.min(100,Math.max(0,Number(monLevel||1)-1)*4);return Math.round(Math.max(90,base*(1+((TIER_POWER[tier]||1)-1)*.55)+trainerBenefits(level).hpBonus))}
async function ensureBossOptions(){if(previewBusy||bossOptions.length)return;previewBusy=true;const ticket=session;try{const options=await loadBossOptions(teamLevel(),raidMode());if(ticket===session&&root){bossOptions=options;previewError=''}}catch(e){if(ticket===session)previewError='보스 정보를 불러오지 못했어요.'}finally{if(ticket===session){previewBusy=false;if(root?.querySelector('.raidBossBoard'))renderLobby()}}}
async function details(m,boss=previewBoss){const id=m.id;if(!detailCache.has(id))detailCache.set(id,(async()=>{const p=await pokemonInfo(id),t=p.types.map(x=>x.type.name);const settled=await Promise.allSettled((p.moves||[]).slice(0,12).map(x=>raidMoveInfo(x.move.url)));let moves=settled.flatMap(x=>x.status==='fulfilled'&&x.value.power>0?[{name:ko(x.value),type:x.value.type.name,power:x.value.power,damageClass:x.value.damage_class?.name}]:[]);if(!moves.length)moves=[{name:'기본 공격',type:t[0],power:40}];return {types:t,moves,strength:pokemonStrength(p),baseHP:pokemonBaseHP(p),tier:await raidMonTier(p,id)}})().catch(e=>{detailCache.delete(id);throw e}));const d=await detailCache.get(id);const rank=x=>(boss?effectiveness(x.type,boss.types):1)*Math.max(30,x.power)*(d.types.includes(x.type)?1.2:1);const moves=[...d.moves].sort((a,b)=>(boss?effectiveness(b.type,boss.types)-effectiveness(a.type,boss.types):0)||rank(b)-rank(a));const best=moves[0],second=moves.find(x=>x!==best&&(!boss||effectiveness(x.type,boss.types)>=effectiveness(best.type,boss.types)))||best;return {...m,types:d.types,moves:[best,second],strength:d.strength,baseHP:d.baseHP,tier:d.tier}}
async function startRaid(){const roles=raidRoles(),mode=raidMode();if(busy||!previewBoss||!roles.length||!roles.every(r=>selected[r]&&ready[r]))return;if(!canChallenge(previewBoss)){alert('아직 도전 레벨이 부족해요.');previewBoss=null;selected={};ready={};renderLobby();return}const chosen=roles.map(r=>{const base=selected[r].practice?selected[r]:profile(r).roster.find(m=>m.id===selected[r].id);return base||null});if(chosen.some(m=>!m)){alert('보유 목록이 바뀌었어요. 출전 몬스터를 다시 선택하세요.');selected={};ready={};renderLobby();return}busy=true;const ticket=++session,boss=previewBoss;const body=shell('레이드 준비');body.append($r('h2','',boss.name+'에게 도전!'));root.append(body);try{
 const team=await Promise.all(chosen.map(m=>details(m,boss)));if(!root||session!==ticket)return;if(team.every(m=>effectiveness(m.moves[0].type,boss.types)===0)){busy=false;ready={};alert('보스에게 공격이 통하지 않아요. 상성이 좋은 몬스터로 바꿔 주세요.');renderLobby();return}const cScale=counterScaleFor(roles),firstMs=Math.round(boss.first*cScale),intervalMs=Math.round(boss.interval*cScale),now=Date.now();battle={id:uid(),roles,mode,boss,hp:boss.hp,team:Object.fromEntries(roles.map((r,i)=>[r,team[i]])),players:{},study:{},last:null,phase:'battle',comboCount:0,firstMs,intervalMs,untilAttack:firstMs,lastTick:now,attackCount:0,weakenNext:false};for(const r of roles)battle.players[r]={correct:0,energy:trainerBenefits(profile(r).level).energy,hp:raidHealth(profile(r).level,battle.team[r].baseHP,battle.team[r].monLevel,battle.team[r].tier),maxHp:raidHealth(profile(r).level,battle.team[r].baseHP,battle.team[r].monLevel,battle.team[r].tier),streak:0,input:'',q:freshQuestion(r,null,mode),qAt:now,locked:false,feedback:'',capture:0,wrong:0,keyGroup:0};busy=false;sound('special');renderBattle();startAttacks();
 }catch(e){if(root&&session===ticket){busy=false;ready={};alert('레이드 준비 실패: '+(e.message||'인터넷 연결 확인'));renderLobby()}}}
function effectiveness(type,bossTypes){const row=typeof attackChart!=='undefined'?attackChart[type]:null;const map=Object.fromEntries((row||'').split(' ').filter(Boolean).map(x=>x.split(':')));return bossTypes.reduce((v,t)=>v*Number(map[t]??1),1)}
function damageFor(base,affinity,charged=false,combo=false){if(affinity===0)return 0;const mult=affinity>=4?2.4:affinity>=2?1.6:affinity;return Math.max(1,Math.round(base*mult*(charged?1.35:1)+(combo?4:0)))}
function stopAttacks(){clearInterval(attackTimer);attackTimer=0}
function anyRaidAiChecking(){return !!(battle&&Object.values(battle.players||{}).some(pl=>pl?.checking))}
function stopRaidAiChecks(targetRole=null){if(!battle?.players)return;for(const [r,pl] of Object.entries(battle.players)){if(targetRole&&r!==targetRole)continue;try{pl?.aiAbort?.abort()}catch{}if(pl){pl.aiAbort=null;pl.checking=false}}}
function updateAttackClock(){const clock=root?.querySelector('.raidBossClock');if(clock&&battle)clock.textContent=battle.finishing?'🤝 마지막 협동 문제':anyRaidAiChecking()?'🤖 손글씨 확인 중 · 반격 일시정지':'⚠ 다음 반격 '+Math.max(0,Math.ceil(battle.untilAttack/1000))+'초'}
function startAttacks(){stopAttacks();attackTimer=setInterval(()=>{if(!battle||battle.phase!=='battle'){stopAttacks();return}const now=Date.now(),dt=Math.min(1000,now-battle.lastTick);battle.lastTick=now;if(document.hidden||anyRaidAiChecking()){updateAttackClock();return}battle.untilAttack-=dt;if(battle.untilAttack<=0){battle.untilAttack=battle.intervalMs||battle.boss.interval;bossAttack()}updateAttackClock()},250)}
function awardTraining(won){if(!battle)return;for(const r of battleRoles()){const m=battle.team[r],p=battle.players[r];if(m.practice||!p.correct)continue;const xp=won?(battleRoles().length===1?20+Math.min(25,p.correct*5):25+Math.min(35,p.correct*5)):Math.min(20,p.correct*3);try{addEvent(r,'train',{monId:m.id,xp},battle.id+'-train');p.trainingXp=xp}catch(e){console.warn('Training not saved',e)}}}
const FX_COLORS={fire:'#ff702e',water:'#39c9ff',electric:'#ffe34a',grass:'#8af05a',ice:'#baf8ff',psychic:'#fa8dff',ghost:'#c49aff',dark:'#a0a0bd',fighting:'#ff9355',dragon:'#a8a0ff',fairy:'#ff9bd7',rock:'#d4bd80',ground:'#c59862',poison:'#c76bff',steel:'#dce8ff',flying:'#bcdefe',bug:'#c6ef6d',normal:'#fff9cf'};
function fxNode(el,cls,text,x,y,color){const n=$r('div',cls,text);n.style.left=x+'px';n.style.top=y+'px';n.style.setProperty('--fx',color);el.append(n);return n}
function center(el){const b=el.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}}
function floatHit(target,color,text){if(!target?.isConnected||!root)return;const a=center(target),n=fxNode(root,'raidImpact',text,a.x,a.y,color);n.addEventListener('animationend',()=>n.remove(),{once:true});setTimeout(()=>n.remove(),900);target.animate?.([{transform:'translateX(0) scale(1)',filter:'brightness(1)'},{transform:'translateX(-9px) scale(.92)',filter:'brightness(2)'},{transform:'translateX(8px) scale(1.08)'},{transform:'translateX(0) scale(1)',filter:'brightness(1)'}],{duration:420});}
function flyAttack(from,to,label,move,type,special,onImpact){const current=battle,ticket=session,wait=620,color=FX_COLORS[type]||FX_COLORS.normal;const valid=()=>battle===current&&session===ticket&&current?.phase==='battle';if(root&&from?.isConnected&&to?.isConnected){const a=center(from),b=center(to),dx=b.x-a.x,dy=b.y-a.y;from.animate?.([{opacity:1},{opacity:.12},{opacity:.12},{opacity:1}],{duration:550});const ghost=from.cloneNode(false);ghost.className='raidLungeSprite';ghost.style.cssText='left:'+a.x+'px;top:'+a.y+'px;width:'+from.getBoundingClientRect().width+'px;height:'+from.getBoundingClientRect().height+'px;--dx:'+dx*.24+'px;--dy:'+dy*.24+'px';root.append(ghost);setTimeout(()=>ghost.remove(),560);const name=fxNode(root,'raidMoveName',move,a.x,a.y-35,color);const marks={fire:'🔥',water:'💧',electric:'⚡',grass:'🍃',ice:'❄',psychic:'✧',rock:'◆',ground:'◈',poison:'✦',ghost:'✺',flying:'➶',steel:'✶',fighting:'✸',dragon:'✹',fairy:'✧',bug:'✿',dark:'●',normal:'✦'};const shot=fxNode(root,'raidProjectile'+(special?' raidProjectileSpecial':''),(marks[type]||'✦')+' '+label,a.x,a.y,color);shot.style.setProperty('--dx',dx+'px');shot.style.setProperty('--dy',dy+'px');shot.addEventListener('animationend',()=>shot.remove(),{once:true});setTimeout(()=>{name.remove();shot.remove()},900)}setTimeout(()=>{if(valid())onImpact(color)},wait)}
function playerImage(role){return root?.querySelector('[data-player="'+role+'"] .raidPlayerHead .raidArt')}
function bossImage(){return root?.querySelector('.raidBoss>.raidArt')}
function updateLife(role){const p=battle.players[role],card=root?.querySelector('[data-player="'+role+'"]');if(card){card.querySelector('.raidPlayerHPFill').style.width=(100*p.hp/p.maxHp)+'%';card.querySelector('.raidPlayerHPText').textContent='♥ '+p.hp+'/'+p.maxHp;card.classList.toggle('raidLowHP',p.hp/p.maxHp<=.25)}}
function bossAttack(){if(!battle||battle.phase!=='battle'||battle.finishing||battle.counterPending)return;const current=battle;current.counterPending=true;const t=battle.boss.types[battle.attackCount++%battle.boss.types.length],hits=[];let finished=0;const boss=root?.querySelector('.raidBossEffect');if(boss)boss.textContent=(types[t]||t)+' 반격!';const roles=battleRoles();for(const role of roles){const p=current.players[role],m=current.team[role],mult=effectiveness(t,m.types),dmg=mult===0?0:Math.min(32,Math.max(1,Math.round(((current.boss.attack||9)+Math.min(3,Math.floor(current.attackCount/3)))*mult)));flyAttack(bossImage(),playerImage(role),'✦',(types[t]||t)+' 반격',t,false,color=>{if(current.finishing||current.hp===0)return;p.hp=Math.max(0,p.hp-dmg);hits.push(NAMES[role]+(dmg?' −'+dmg+' (×'+mult+')':' 방어 성공! (면역)'));updateLife(role);floatHit(playerImage(role),color,dmg?'−'+dmg:'방어!');sound('hit');if(++finished===roles.length){current.counterPending=false;current.effect=(types[t]||t)+' 반격! '+hits.join(' · ');if(boss?.isConnected)boss.textContent=current.effect;if(roles.some(r=>current.players[r].hp<=0)){current.phase='failed';stopRaidAiChecks();stopAttacks();flushStudy(current);awardTraining(false);setTimeout(()=>{if(battle===current&&current.phase==='failed')renderFailure()},450)}}})}}

function renderFailure(){stopRaidAiChecks();const boss=battle.boss,body=shell('레이드 실패');body.append($r('h2','','체력이 모두 떨어졌어요!'),art(boss),$r('p','',battleRoles().map(r=>NAMES[r]+' ♥ '+battle.players[r].hp+'/'+battle.players[r].maxHp+(battle.players[r].trainingXp?' · 출전 경험치 +'+battle.players[r].trainingXp:'')).join(' · ')),button('다시 도전',()=>{battle=null;previewBoss=boss;raidSelecting=true;selected={};ready={};renderLobby()},'raidPrimary'),button('레이드 메뉴',()=>{battle=null;raidSelecting=false;renderLobby()}));body.classList.add('raidFailure');root.append(body)}
function drawJamoWord(q,p,inlineInk=null){const wrap=$r('div','raidWord');let slot=null;for(const [i,ch] of [...q.word].entries()){if(i!==q.target){wrap.append($r('div','raidFullSyllable',ch));continue}const grid=$r('div','raidJamoGrid');grid.style.gridTemplateAreas=q.task.areas.join(' ');grid.style.gridTemplateColumns=q.task.columns;grid.style.gridTemplateRows=q.task.rows;for(const part of q.task.parts){const el=$r('span','raidJamoPart'+(part.missing?' raidJamoBlank':''),part.missing?(JOIN_KEYS[p.input]||p.input):part.text);el.style.gridArea=part.area;if(part.missing){slot=el;el.setAttribute('aria-label','빈칸');if(inlineInk){el.textContent='';el.classList.add('raidInlineBlank');el.append(inlineInk)}}grid.append(el)}wrap.append(grid)}return {wrap,update:()=>{if(slot&&!inlineInk)slot.textContent=JOIN_KEYS[p.input]||p.input}}}
// V128: Upgraded offline handwriting recognizer (stroke-width normalization, 4-dir HoG, holes, multi-angle, kid stroke templates) + hybrid Gemini AI fallback.
const INK_SIDE=32,INK_MAX_SCORE=5.4,RAID_AI_URL='https://pokedex-ai.khg1077.workers.dev',RAID_AI_TIMEOUT_MS=8000,inkTemplateCache=new Map();
const HAND_STROKES={
 '0':['50,14 26,28 22,52 28,76 50,86 72,76 78,52 74,28 50,14','50,16 32,30 30,54 34,74 50,84 66,74 70,54 68,30 50,16'],
 '1':['50,14 50,88','34,28 50,14 50,88','36,26 52,14 52,88|32,88 72,88'],
 '2':['24,30 34,16 54,14 74,24 76,40 56,58 22,86 80,86','26,26 48,14 72,22 72,42 24,84 80,84'],
 '3':['24,22 48,14 72,22 72,38 46,48 74,58 74,76 50,86 24,78','26,20 72,20 48,46 74,60 72,80 46,86 24,78'],
 '4':['28,14 20,58 80,58|64,14 64,88','62,14 18,60 82,60|62,14 62,88','26,16 26,56 80,56|62,16 62,88'],
 '5':['74,16 28,16 24,48 52,44 76,54 74,74 52,86 24,80','28,16 24,48 52,44 76,54 74,74 52,86 24,80|28,16 74,16'],
 '6':['68,18 44,18 26,42 24,68 42,86 68,82 76,64 62,48 36,50 24,64','60,14 34,36 24,66 38,84 66,82 74,64 56,48 28,56'],
 '7':['20,18 78,18 44,88','20,18 78,18 44,88|36,52 68,52','20,30 20,18 78,18 44,88'],
 '8':['50,48 30,36 28,22 50,14 72,22 70,36 50,48 26,60 26,78 50,86 74,78 74,60 50,48','50,14 30,24 30,40 50,48 70,40 70,24 50,14|50,48 26,60 26,78 50,86 74,78 74,60 50,48'],
 '9':['74,34 62,16 38,16 24,32 32,50 56,52 74,38 66,86','74,34 62,16 38,16 24,32 32,50 56,52 74,38 72,66 56,86 30,84'],
 'a':['72,42 54,32 30,42 24,62 36,80 60,78 74,60|74,34 74,82','72,42 54,32 30,42 24,62 36,80 60,78 74,60|74,34 74,78 84,82'],
 'b':['28,14 28,84|28,54 48,40 72,48 74,68 58,84 30,80'],
 'c':['74,34 52,26 28,40 26,64 46,82 74,74'],
 'd':['72,14 72,84|72,54 52,40 28,48 26,68 42,84 70,80'],
 'e':['26,56 76,54 72,36 50,28 28,42 26,66 46,82 74,76'],
 'f':['70,18 52,14 42,26 42,86|24,46 66,46'],
 'g':['72,38 54,26 30,36 26,56 44,68 68,60 72,40|72,30 72,76 58,90 34,88'],
 'h':['28,14 28,84|28,52 46,38 68,44 72,62 72,84'],
 'i':['50,38 50,84|50,20 50,22'],
 'j':['58,36 58,76 46,90 28,84|58,18 58,20'],
 'k':['28,14 28,84|70,38 30,60 72,84','28,14 28,84|70,38 32,60|44,54 72,84'],
 'l':['50,14 50,86','44,14 44,78 58,86'],
 'm':['18,36 18,82|18,52 34,36 50,48 50,82|50,52 66,36 82,48 82,82'],
 'n':['28,36 28,82|28,52 48,36 72,46 72,82'],
 'o':['50,28 26,42 26,68 50,82 74,68 74,42 50,28'],
 'p':['28,26 28,90|28,40 50,28 74,38 74,58 54,68 28,60'],
 'q':['72,26 72,90|72,40 50,28 26,38 26,58 46,68 72,60','72,26 72,90 84,82|72,40 50,28 26,38 26,58 46,68 72,60'],
 'r':['34,34 34,84|34,52 48,36 70,38'],
 's':['72,34 50,26 28,36 32,52 68,60 72,76 48,84 26,76'],
 't':['46,16 46,74 58,84 72,80|26,40 70,40','50,16 50,84|26,42 74,42'],
 'u':['26,34 26,70 44,82 68,72 72,34|72,34 72,82','26,34 26,70 48,82 72,70 72,34'],
 'v':['24,34 50,82 76,34'],
 'w':['14,34 32,82 50,48 68,82 86,34'],
 'x':['24,32 76,82|76,32 24,82'],
 'y':['26,32 50,62|74,32 42,90','26,32 28,58 48,66 72,56|72,32 72,76 54,90 30,86'],
 'z':['24,34 76,34 24,82 76,82'],
 'ㄱ':['22,24 78,24 76,82','22,24 78,24 68,82'],
 'ㄲ':['14,24 46,24 44,82|54,24 86,24 84,82'],
 'ㄴ':['24,20 24,78 80,78'],
 'ㄷ':['24,22 76,22|24,22 24,78 78,78'],
 'ㄸ':['14,22 46,22|14,22 14,78 46,78|54,22 86,22|54,22 54,78 86,78'],
 'ㄹ':['22,20 76,20 76,48 24,48 24,78 78,78','22,22 76,22|76,22 76,48|24,48 76,48|24,48 24,78 78,78'],
 'ㅁ':['24,22 24,78|24,22 76,22 76,78|24,78 76,78'],
 'ㅂ':['26,18 26,80|74,18 74,80|26,50 74,50|26,80 74,80'],
 'ㅃ':['14,20 14,80|44,20 44,80|14,50 44,50|14,80 44,80|56,20 56,80|86,20 86,80|56,50 86,50|56,80 86,80'],
 'ㅅ':['52,18 42,54 18,84|46,48 82,84','50,18 18,84|50,18 82,84'],
 'ㅆ':['32,20 14,82|28,50 48,82|68,20 52,82|66,50 86,82'],
 'ㅇ':['50,20 24,38 24,66 50,82 76,66 76,38 50,20'],
 'ㅈ':['22,24 78,24|52,24 42,56 18,84|46,50 82,84','22,26 78,26 48,54 20,84|48,54 80,84'],
 'ㅉ':['12,26 46,26|30,26 14,82|28,54 46,82|54,26 88,26|70,26 54,82|68,54 86,82'],
 'ㅊ':['42,14 58,14|22,32 78,32|50,32 20,84|48,54 80,84','50,10 50,24|22,34 78,34|50,34 20,84|48,56 80,84'],
 'ㅋ':['22,22 78,22 74,82|24,52 74,52'],
 'ㅌ':['24,20 76,20|24,50 72,50|24,20 24,80 78,80'],
 'ㅍ':['20,24 80,24|36,24 36,78|64,24 64,78|20,78 80,78'],
 'ㅎ':['40,14 60,14|18,30 82,30|50,42 28,54 28,74 50,84 72,74 72,54 50,42','50,10 50,24|18,32 82,32|50,44 28,56 28,74 50,84 72,74 72,56 50,44'],
 'ㅏ':['38,14 38,86|38,50 74,50'],
 'ㅐ':['28,16 28,84|28,50 62,50|68,16 68,84'],
 'ㅑ':['38,14 38,86|38,38 74,38|38,62 74,62'],
 'ㅒ':['28,16 28,84|28,38 62,38|28,62 62,62|68,16 68,84'],
 'ㅓ':['26,50 62,50|62,14 62,86'],
 'ㅔ':['20,50 52,50|52,16 52,84|76,16 76,84'],
 'ㅕ':['26,38 62,38|26,62 62,62|62,14 62,86'],
 'ㅖ':['20,38 52,38|20,62 52,62|52,16 52,84|76,16 76,84'],
 'ㅗ':['50,24 50,64|16,64 84,64'],
 'ㅘ':['36,24 36,60|14,60 58,60|70,16 70,84|70,50 90,50'],
 'ㅚ':['38,24 38,60|14,60 62,60|76,16 76,84'],
 'ㅛ':['36,24 36,64|64,24 64,64|16,64 84,64'],
 'ㅜ':['16,36 84,36|50,36 50,76'],
 'ㅝ':['14,34 62,34|38,34 38,76|48,54 76,54|76,16 76,84'],
 'ㅟ':['14,34 62,34|38,34 38,76|76,16 76,84'],
 'ㅠ':['16,36 84,36|36,36 36,76|64,36 64,76'],
 'ㅡ':['14,50 86,50'],
 'ㅢ':['14,60 62,60|76,16 76,84'],
 'ㅣ':['50,14 50,86']
};
function parseStrokeSpec(spec){return spec.split('|').map(part=>part.trim().split(/\s+/).map(p=>p.split(',').map(Number)))}
function strokesLength(strokes){let len=0;if(!Array.isArray(strokes))return 0;for(const s of strokes){if(!Array.isArray(s))continue;for(let i=1;i<s.length;i++)len+=Math.hypot(s[i][0]-s[i-1][0],s[i][1]-s[i-1][1])}return len}
function rotateStrokes(strokes,rad){if(!rad)return strokes;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of strokes)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}const cx=(minX+maxX)/2,cy=(minY+maxY)/2,c=Math.cos(rad),sn=Math.sin(rad);return strokes.map(s=>s.map(([x,y])=>[cx+(x-cx)*c-(y-cy)*sn,cy+(x-cx)*sn+(y-cy)*c]))}
function inkHog(alpha){const hog=new Float32Array(64);for(let y=1;y<INK_SIDE-1;y++)for(let x=1;x<INK_SIDE-1;x++){const i=y*INK_SIDE+x;const gx=-alpha[i-INK_SIDE-1]+alpha[i-INK_SIDE+1]-2*alpha[i-1]+2*alpha[i+1]-alpha[i+INK_SIDE-1]+alpha[i+INK_SIDE+1];const gy=-alpha[i-INK_SIDE-1]-2*alpha[i-INK_SIDE]-alpha[i-INK_SIDE+1]+alpha[i+INK_SIDE-1]+2*alpha[i+INK_SIDE]+alpha[i+INK_SIDE+1];const mag=Math.hypot(gx,gy);if(mag<30)continue;let th=Math.atan2(gx,-gy);if(th<0)th+=Math.PI;if(th>=Math.PI)th-=Math.PI;const pos=th/(Math.PI/4),b0=Math.floor(pos)&3,b1=(b0+1)&3,f=pos-Math.floor(pos),base=((y>>3)*4+(x>>3))*4;hog[base+b0]+=mag*(1-f);hog[base+b1]+=mag*f}let norm=0;for(let i=0;i<64;i++)norm+=hog[i]*hog[i];norm=Math.sqrt(norm)||1;for(let i=0;i<64;i++)hog[i]/=norm;return hog}
function inkHoles(alpha){const N=INK_SIDE,vis=new Uint8Array(N*N),q=[];for(let i=0;i<N*N;i++)if(alpha[i]>80)vis[i]=1;const push=idx=>{if(!vis[idx]){vis[idx]=2;q.push(idx)}};for(let i=0;i<N;i++){push(i);push((N-1)*N+i);push(i*N);push(i*N+N-1)}for(let h=0;h<q.length;h++){const idx=q[h],x=idx%N,y=(idx-x)/N;if(x>0)push(idx-1);if(x+1<N)push(idx+1);if(y>0)push(idx-N);if(y+1<N)push(idx+N)}let holes=0;for(let i=0;i<N*N;i++){if(vis[i])continue;const comp=[i];vis[i]=3;for(let h=0;h<comp.length;h++){const idx=comp[h],x=idx%N,y=(idx-x)/N;for(const next of [x>0?idx-1:-1,x+1<N?idx+1:-1,y>0?idx-N:-1,y+1<N?idx+N:-1])if(next>=0&&!vis[next]){vis[next]=3;comp.push(next)}}if(comp.length>=4)holes++}return holes}
function inkFeatureFromCanvas(out,iw,ih){const d=out.getContext('2d').getImageData(0,0,INK_SIDE,INK_SIDE).data,pts=[],alpha=new Uint8Array(INK_SIDE*INK_SIDE);for(let y=0;y<INK_SIDE;y++)for(let x=0;x<INK_SIDE;x++){const a=d[(y*INK_SIDE+x)*4+3];alpha[y*INK_SIDE+x]=a;if(a>75)pts.push([x,y])}return pts.length?{pts,aspect:Math.log(Math.max(1,iw)/Math.max(1,ih)),hog:inkHog(alpha),holes:inkHoles(alpha)}:null}
function strokesToFeature(strokes,angleRad=0){const list=rotateStrokes(strokes,angleRad).filter(s=>s&&s.length);if(!list.length)return null;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of list)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}if(!isFinite(minX))return null;const rawW=maxX-minX,rawH=maxY-minY,span=Math.max(10,rawW,rawH),iw=Math.max(span*.14,rawW),ih=Math.max(span*.14,rawH),scale=25/Math.max(iw,ih),ox=(INK_SIDE-rawW*scale)/2-minX*scale,oy=(INK_SIDE-rawH*scale)/2-minY*scale;const out=document.createElement('canvas');out.width=out.height=INK_SIDE;const ctx=out.getContext('2d');if(!ctx||!ctx.getImageData)return null;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2.4;ctx.strokeStyle=ctx.fillStyle='#000';for(const s of list){if(s.length===1){ctx.beginPath();ctx.arc(s[0][0]*scale+ox,s[0][1]*scale+oy,1.3,0,Math.PI*2);ctx.fill();continue}ctx.beginPath();ctx.moveTo(s[0][0]*scale+ox,s[0][1]*scale+oy);for(let i=1;i<s.length;i++)ctx.lineTo(s[i][0]*scale+ox,s[i][1]*scale+oy);ctx.stroke()}return inkFeatureFromCanvas(out,iw,ih)}
function handwritingExpected(q){return q.sizes?[...q.word]:q.task?[q.task.expected]:[...q.answer]}
function inkCandidates(q){if(q.sizes)return [...new Set([...KOREAN_WORDS.join(''),...HANGUL_PICTURES.map(x=>x[1]).join(''),...(q.word?[...q.word]:[])])];if(q.task){const missing=q.task.parts?.find(pt=>pt.missing),base=missing?.area==='vowel'?CATCH_JAMO_VOWEL:missing?.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;return [...new Set([...base,q.task.expected].filter(Boolean))]}if(q.jamoPool==='initial')return [...CATCH_JAMO_INITIAL];return q.subject==='math'?[...'0123456789']:[...'abcdefghijklmnopqrstuvwxyz']}
function inkMask(canvas){const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,a=c.getImageData(0,0,w,h).data;let l=w,r=-1,t=h,b=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a[(y*w+x)*4+3]>85){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}if(r<l||b<t)return null;const iw=r-l+1,ih=b-t+1,scale=26/Math.max(iw,ih),nw=Math.max(1,iw*scale),nh=Math.max(1,ih*scale),out=document.createElement('canvas');out.width=out.height=INK_SIDE;const oc=out.getContext('2d');oc.drawImage(canvas,l,t,iw,ih,(INK_SIDE-nw)/2,(INK_SIDE-nh)/2,nw,nh);return inkFeatureFromCanvas(out,iw,ih)}
function inkField(mask){if(mask.field)return mask.field;const d=new Float32Array(INK_SIDE*INK_SIDE).fill(100);for(const [x,y] of mask.pts)d[y*INK_SIDE+x]=0;for(let y=0;y<INK_SIDE;y++)for(let x=0;x<INK_SIDE;x++){const i=y*INK_SIDE+x;if(x)d[i]=Math.min(d[i],d[i-1]+1);if(y){d[i]=Math.min(d[i],d[i-INK_SIDE]+1);if(x)d[i]=Math.min(d[i],d[i-INK_SIDE-1]+1.414);if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i-INK_SIDE+1]+1.414)}}for(let y=INK_SIDE-1;y>=0;y--)for(let x=INK_SIDE-1;x>=0;x--){const i=y*INK_SIDE+x;if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i+1]+1);if(y+1<INK_SIDE){d[i]=Math.min(d[i],d[i+INK_SIDE]+1);if(x)d[i]=Math.min(d[i],d[i+INK_SIDE-1]+1.414);if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i+INK_SIDE+1]+1.414)}}return mask.field=d}
function inkDistance(a,b){const average=(x,y)=>{const field=inkField(y);return x.pts.reduce((s,[px,py])=>s+Math.min(10,field[py*INK_SIDE+px]),0)/x.pts.length};let d=(average(a,b)+average(b,a))/2;const aspectDiff=Math.abs((a.aspect||0)-(b.aspect||0));if(a.hog&&b.hog){let dot=0;for(let i=0;i<a.hog.length;i++)dot+=a.hog[i]*b.hog[i];d+=Math.max(0,1-dot)*2.6+Math.min(2.2,Math.max(0,aspectDiff-.16))*.55;if(typeof a.holes==='number'&&typeof b.holes==='number'&&a.holes!==b.holes)d+=Math.min(2,Math.abs(a.holes-b.holes))*.24;return d}return d+Math.min(3,aspectDiff)*.65}
function inkTemplates(ch,allowUpper=true){const key=ch+(allowUpper?'':':lo');if(inkTemplateCache.has(key))return inkTemplateCache.get(key);const arr=[];for(const spec of HAND_STROKES[ch]||[]){const f=strokesToFeature(parseStrokeSpec(spec),0);if(f)arr.push(f)}const letters=/^[a-z]$/.test(ch)&&allowUpper?[ch,ch.toUpperCase()]:[ch];const weights=/[가-힣]/.test(ch)?[400,700]:[500];for(const letter of letters)for(const font of ['sans-serif','serif','monospace'])for(const weight of weights){const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');if(!ctx||!ctx.fillText)continue;ctx.font=weight+' 70px '+font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(letter,48,48);const a=inkMask(c);if(a)arr.push(a)}inkTemplateCache.set(key,arr);return arr}
function drawInk(canvas,strokes){const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle=ctx.fillStyle='#183c40';for(const stroke of strokes){if(!stroke.length)continue;ctx.beginPath();ctx.arc(stroke[0][0],stroke[0][1],3.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(...stroke[0]);for(const point of stroke.slice(1))ctx.lineTo(...point);ctx.stroke()}}
function recognizeInkDetail(strokes,candidates,opts={}){if(!strokes?.length||strokesLength(strokes)<8)return {char:'?',score:Infinity,secondChar:'?',secondScore:Infinity,margin:0,confident:false};const allowUpper=opts.allowUpper!==false;const angles=[[0,0],[-.17,.06],[.17,.06]],inputs=[];for(const [rad,pen] of angles){const f=strokesToFeature(strokes,rad);if(f)inputs.push([f,pen])}if(!inputs.length)return {char:'?',score:Infinity,secondChar:'?',secondScore:Infinity,margin:0,confident:false};let best='?',score=Infinity,secondChar='?',secondScore=Infinity;for(const ch of candidates){let chBest=Infinity;for(const tmpl of inkTemplates(ch,allowUpper))for(const [inp,pen] of inputs){const d=inkDistance(inp,tmpl)+pen;if(d<chBest)chBest=d}if(chBest<score){secondScore=score;secondChar=best;score=chBest;best=ch}else if(chBest<secondScore){secondScore=chBest;secondChar=ch}}const margin=isFinite(secondScore)?secondScore-score:Infinity,char=score<=INK_MAX_SCORE?best:'?';return {char,score,secondChar,secondScore,margin,confident:char!=='?'&&score<=2.5&&margin>=.2}}
function recognizeInk(strokes,candidates,opts={}){return recognizeInkDetail(strokes,candidates,opts).char}
function readInkDetail(p){const expected=handwritingExpected(p.q);if(!p.ink||p.ink.length!==expected.length)return null;const candidates=inkCandidates(p.q),allowUpper=p.q.typeKey!=='english:match',cells=[];for(let i=0;i<expected.length;i++){if(p.inkOk?.[i]){cells.push({char:p.inkOk[i],score:0,margin:Infinity,confident:true,locked:true});continue}if(!p.ink[i]?.length||strokesLength(p.ink[i])<8)return null;cells.push(recognizeInkDetail(p.ink[i],candidates,{allowUpper}))}return {text:cells.map(c=>c.char).join(''),cells,allConfident:cells.every(c=>c.confident)}}
function readInk(p){return readInkDetail(p)?.text||null}
function raidAiToken(){try{if(typeof getDexToken==='function')return String(getDexToken()||'').trim()}catch{}try{return String(localStorage.getItem('dexGeminiToken')||'').trim()}catch{return ''}}
function normalizeRaidJamo(value){const text=String(value??'').trim().normalize('NFC'),chars=[...text];if(chars.length!==1)return '?';const n=chars[0].codePointAt(0);if(n>=0x1100&&n<=0x1112)return CATCH_JAMO_INITIAL[n-0x1100];if(n>=0x1161&&n<=0x1175)return CATCH_JAMO_VOWEL[n-0x1161];if(n>=0x11a8&&n<=0x11c2)return CATCH_JAMO_FINAL[n-0x11a7];return chars[0]}
function makeRaidInkImage(inkCells){const side=220,canvas=document.createElement('canvas');canvas.width=side*inkCells.length;canvas.height=side;const ctx=canvas.getContext('2d');if(!ctx||!ctx.fillRect||!canvas.toDataURL)return '';ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);inkCells.forEach((strokes,i)=>{ctx.strokeStyle='#b0b0b0';ctx.lineWidth=2;ctx.strokeRect(i*side+2,2,side-4,side-4);if(!strokes?.length)return;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of strokes)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}if(!isFinite(minX))return;const pad=10,w=Math.max(12,maxX-minX),h=Math.max(12,maxY-minY),scale=Math.min(1.85,(side-44)/Math.max(w,h)),ox=i*side+(side-w*scale)/2-minX*scale,oy=(side-h*scale)/2-minY*scale;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=9;ctx.strokeStyle=ctx.fillStyle='#102e27';for(const s of strokes){if(!s.length)continue;ctx.beginPath();ctx.arc(s[0][0]*scale+ox,s[0][1]*scale+oy,4.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(s[0][0]*scale+ox,s[0][1]*scale+oy);for(let k=1;k<s.length;k++)ctx.lineTo(s[k][0]*scale+ox,s[k][1]*scale+oy);ctx.stroke()}});return canvas.toDataURL('image/png').split(',')[1]||''}
function parseRaidAiCells(q,result,count){const raw=(result?.candidates?.[0]?.content?.parts||[]).filter(x=>!x.thought).map(x=>x.text||'').join('').trim().replace(/^`{3}(?:json)?\s*/i,'').replace(/\s*`{3}$/,'');let arr=null;try{const parsed=JSON.parse(raw);if(Array.isArray(parsed.cells))arr=parsed.cells}catch{return null}if(!arr||arr.length!==count)return null;return arr.map(item=>{const s=String(item??'').normalize('NFKC').replace(/\s+/g,'').trim();if(!s)return '?';if(q.task||q.jamoPool){const j=normalizeRaidJamo(s);return JKEY.includes(j)?j:'?'}if(q.subject==='math')return /^[0-9]$/.test(s)?s:'?';if(q.subject==='english'){const lo=s.toLowerCase();return /^[a-z]$/.test(lo)?lo:'?'}const ch=[...s.normalize('NFC')];return ch.length===1&&/[가-힣]/.test(ch[0])?ch[0]:'?'})}
async function recognizeInkWithAI(q,inkCells,signal){const token=raidAiToken();if(!token||typeof fetch!=='function')return null;const data=makeRaidInkImage(inkCells);if(!data)return null;const count=inkCells.length;let prompt='';if(q.sizes)prompt='이미지는 왼쪽부터 '+count+'개의 네모 칸입니다. 각 칸에 아이가 손으로 쓴 한글 완성 글자 1개씩을 그대로 판독하세요. 단어를 추측하거나 자동 교정하지 마세요. 판독 불가 칸은 빈 문자열("")로 두고 정확히 '+count+'개 요소 JSON 객체만 출력하세요. 예: {"cells":["사","과"]}';else if(q.task||q.jamoPool){const area=q.task?.parts?.find(pt=>pt.missing)?.area,kind=area==='vowel'?'한글 모음':'한글 자음(초성 또는 받침)';prompt='이미지의 네모 칸에 아이가 손으로 쓴 '+kind+' 1개를 그대로 판독하세요. 음절로 합치지 말고 보이는 호환 자모 1개(예: ㄱ, ㄴ, ㅏ, ㅗ)만 출력하세요. 판독 불가하면 빈 문자열("")을 쓰세요. 정확히 1개 요소 JSON 객체만 출력하세요. 예: {"cells":["ㄱ"]}'}else if(q.subject==='math')prompt='이미지는 왼쪽부터 '+count+'개의 네모 칸입니다. 각 칸에 아이가 손으로 쓴 숫자 0~9 중 한 자리씩을 그대로 판독하세요. 판독 불가 칸은 빈 문자열("")로 두고 정확히 '+count+'개 요소 JSON 객체만 출력하세요. 예: {"cells":["5"]}';else prompt='이미지의 네모 칸에 아이가 손으로 쓴 영어 알파벳 1글자(a~z)를 그대로 판독하세요. 소문자 1글자로 출력하고 판독 불가하면 빈 문자열("")을 쓰세요. 정확히 1개 요소 JSON 객체만 출력하세요. 예: {"cells":["a"]}';const res=await fetch(RAID_AI_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt},{inlineData:{mimeType:'image/png',data}}]}]}),signal});if(!res.ok)return null;const json=await res.json().catch(()=>null),cells=parseRaidAiCells(q,json,count);return cells?{cells,text:cells.join('')}:null}
function clearInkState(p){p.ink=null;p.inkReview=null;p.inkOk=null;p.inkHistory=[]}
function undoInkStroke(role){if(!battle||battle.phase!=='battle')return;const p=battle.players[role];if(!p||p.locked||!Array.isArray(p.ink))return;if(!Array.isArray(p.inkHistory))p.inkHistory=[];while(p.inkHistory.length){const idx=p.inkHistory.pop();if(p.ink[idx]?.length){p.ink[idx].pop();if(p.inkReview)p.inkReview[idx]=null;if(p.inkOk)p.inkOk[idx]=null;p.feedback='';refreshPlayer(role);return}}for(let i=p.ink.length-1;i>=0;i--){if(p.ink[i]?.length&&!p.inkOk?.[i]){p.ink[i].pop();if(p.inkReview)p.inkReview[i]=null;p.feedback='';refreshPlayer(role);return}}}
function handwritingPad(role,p){const expected=handwritingExpected(p.q),wrap=$r('div','raidInkPad');if(!p.ink||p.ink.length!==expected.length)p.ink=expected.map(()=>[]);if(!p.inkReview||p.inkReview.length!==expected.length)p.inkReview=expected.map(()=>null);if(!p.inkOk||p.inkOk.length!==expected.length)p.inkOk=expected.map(()=>null);if(!Array.isArray(p.inkHistory))p.inkHistory=[];wrap.style.setProperty('--ink-count',expected.length);expected.forEach((_,i)=>{const c=$r('canvas','raidInkCell');c.width=c.height=160;c.dataset.inkIndex=String(i);c.setAttribute('aria-label',(i+1)+'번째 글자 쓰기');if(p.inkReview[i]==='ok')c.classList.add('raidInkCellOk');else if(p.inkReview[i]==='wrong')c.classList.add('raidInkCellWrong');if(p.checking)c.classList.add('raidInkCellChecking');const strokes=p.ink[i];drawInk(c,strokes);let active=null;const pt=e=>{const b=c.getBoundingClientRect();return [Math.max(0,Math.min(160,(e.clientX-b.left)*160/b.width)),Math.max(0,Math.min(160,(e.clientY-b.top)*160/b.height))]};c.onpointerdown=e=>{if(p.locked||active!==null)return;e.preventDefault();active=e.pointerId;p.inkReview[i]=null;p.inkOk[i]=null;c.classList.remove('raidInkCellOk','raidInkCellWrong');strokes.push([pt(e)]);p.inkHistory.push(i);try{c.setPointerCapture(active)}catch{}drawInk(c,strokes)};c.onpointermove=e=>{if(active!==e.pointerId||p.locked)return;e.preventDefault();strokes.at(-1).push(pt(e));drawInk(c,strokes)};c.onpointerup=c.onpointercancel=e=>{if(e.pointerId===active){active=null;e.preventDefault()}};wrap.append(c)});return wrap}

function raidWaitState(role){if(!battle||battle.phase!=='battle')return null;const roles=battleRoles(),p=battle.players[role],otherRole=roles.find(r=>r!==role),other=otherRole?battle.players[otherRole]:null;if(!p||!other)return null;if(battle.finishing&&p.correct>=3)return {kind:'finish',badge:'🔥 마지막 협동 마무리!',title:NAMES[otherRole]+'의 마무리를 기다려요!',feedback:'친구의 마무리를 기다려요!',sub:NAMES[role]+' 3/3 완료 · '+NAMES[otherRole]+' '+Math.min(3,other.correct)+'/3 · 끝까지 응원해 줘요!',selfRole:role,otherRole,selfCount:p.correct,otherCount:other.correct};if(p.correct>=other.correct+3){const diff=p.correct-other.correct;return {kind:'gap',badge:'🚨 협동 대기 · '+diff+'문제 차이!',title:NAMES[otherRole]+'의 공격을 기다려요!',feedback:'다른 친구의 공격을 기다려요!',sub:NAMES[otherRole]+'가 1문제 맞히면 바로 다시 공격할 수 있어요!',selfRole:role,otherRole,selfCount:p.correct,otherCount:other.correct}}return null}
function buildWaitOverlay(wait){const overlay=$r('div','raidWaitOverlay');overlay.dataset.waitKind=wait.kind;overlay.setAttribute('role','alert');overlay.setAttribute('aria-live','polite');const banner=$r('div','raidWaitBanner');const badge=$r('span','raidWaitBadge',wait.badge),title=$r('strong','raidWaitTitle',wait.title),score=$r('div','raidWaitScore');score.append($r('span','raidWaitChip raidWaitSelf',NAMES[wait.selfRole]+' '+wait.selfCount+'개'),$r('span','raidWaitVs','VS'),$r('span','raidWaitChip raidWaitOther',NAMES[wait.otherRole]+' '+wait.otherCount+'개'));const sub=$r('p','raidWaitSub',wait.sub);banner.append(badge,title,score,sub);overlay.append(banner);return overlay}

function feedbackNode(text){const msg=text||' ';const kind=/정답|추가 공격|성공/.test(msg)?'success':/다시|오답|인식:|또렷/.test(msg)?'wrong':/기다려|먼저|빈칸|확인 중/.test(msg)?'warn':'info';const el=$r('p','raidFeedback raidFeedback_'+kind,msg);el.setAttribute('aria-live','polite');return el}
function playerPanel(role){const p=battle.players[role],m=battle.team[role],card=$r('div','raidPlayer');card.dataset.player=role;const wait=raidWaitState(role);const head=$r('div','raidPlayerHead');const identity=$r('div','raidPlayerIdentity');identity.append($r('span','',NAMES[role]+' · '+m.name+' Lv.'+(m.monLevel||1)));head.append(art(m),identity,$r('strong','',battleRoles().length===1?'정답 '+p.correct+'개':'협동 '+Math.min(3,p.correct)+' / 3'));card.append(head);const energy=$r('div','raidEnergy');energy.append($r('small','raidChargeText','⚡ '+p.energy+'%'));const meter=$r('div','raidMeter'),fill=$r('div','raidChargeFill');fill.style.width=p.energy+'%';meter.append(fill);energy.append(meter);const life=$r('div','raidEnergy raidLife'),lifeText=$r('small','raidPlayerHPText','♥ '+p.hp+'/'+p.maxHp),hpBar=$r('div','raidMeter'),hpFill=$r('div','raidPlayerHPFill');hpFill.style.width=(100*p.hp/p.maxHp)+'%';hpBar.append(hpFill);life.append(lifeText,hpBar);card.append(life,energy);
 card.classList.toggle('raidLowHP',p.hp/p.maxHp<=.25);if(wait){card.classList.add('raidPlayerWaiting');card.dataset.waiting=wait.kind}const q=p.q,useHand=!!q.hand&&battleRoles().length>1&&battle?.mode!=='solo',questionBox=$r('div','raidQuestion'),questionTop=$r('div','raidQuestionTop');questionTop.append($r('strong','',q.title));const spoken=q.memory&&p.memoryRevealed?{text:'방금 본 그림 순서를 골라요.',lang:'ko-KR'}:raidQuestionSpeech(q,useHand);if(spoken.text){const listen=tap('🔊 듣기',()=>{if(battle?.phase==='battle'&&battle.players[role]?.q===q)say(spoken.text,spoken.lang,role,q)},'raidListen');listen.setAttribute('aria-label','문제 듣기');questionTop.append(listen)}questionBox.append(questionTop);
 if(q.emoji)questionBox.append($r('div','raidEmojiCue',q.emoji));
 let updateInput;
 if(q.memory&&!p.memoryRevealed){questionBox.append($r('div','raidVisual',q.visual),tap('기억했어요!',()=>{if(!p.locked){p.memoryRevealed=true;refreshPlayer(role)}},'raidPrimary'));card.append(questionBox);const footer=$r('div','raidPlayerFooter');footer.append(tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'));card.append(footer);return card}
 const inlineInk=useHand&&role==='minhu'&&!!q.task;
 if(q.task){const v=drawJamoWord(q,p,inlineInk?handwritingPad(role,p):null);questionBox.append(v.wrap);updateInput=v.update}
 else if(q.sizes&&!useHand){if(q.visual)questionBox.append($r('div','raidVisual raidVisualSub',q.visual));const cells=$r('div','raidSyllables');const nodes=q.sizes.map(()=>{const n=$r('div','raidSyllable');cells.append(n);return n});questionBox.append(cells);updateInput=()=>displaySyllables(p.input,q.sizes).forEach((v,i)=>{nodes[i].textContent=v;nodes[i].classList.toggle('hasInput',!!v)});updateInput()}
 else if(useHand){if(q.visual)questionBox.append($r('div','raidVisual',q.visual));if(q.sizes)questionBox.append($r('small','','한 칸에 한 글자씩 써요'));updateInput=()=>{}}
 else{questionBox.append($r('div','raidVisual',q.memory?'어떤 순서였나요?':q.visual));const answer=$r('div','raidAnswer',p.input||'?');questionBox.append(answer);updateInput=()=>answer.textContent=p.input||'?'}
 card.append(questionBox);
 if(useHand){questionTop.firstChild.textContent+=' · 손글씨';if(!inlineInk){const ink=handwritingPad(role,p);card.append(ink)}const footer=$r('div','raidPlayerFooter'),actions=$r('div','raidActions raidHandActions');const undoBtn=tap('↩ 획취소',()=>undoInkStroke(role)),eraseBtn=tap('⌫ 지우기',()=>{if(!p.locked){clearInkState(p);p.input='';p.feedback='';refreshPlayer(role)}}),skipBtn=tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'),attackBtn=tap(p.checking?'⏳ 확인 중…':'⚔ 공격',()=>submit(role),'raidPrimary');if(p.checking){undoBtn.disabled=eraseBtn.disabled=skipBtn.disabled=attackBtn.disabled=true}actions.append(undoBtn,eraseBtn,skipBtn,attackBtn);footer.append(feedbackNode(p.feedback||(wait?wait.feedback:' ')),actions);card.append(footer);if(wait)card.append(buildWaitOverlay(wait));return card}
 const keyboard=$r('div','raidKeyboard'),keypad=$r('div','raidKeys'+(q.keyboard?' raidQwerty':q.choiceOnly?' raidChoiceKeys':q.keys.length<=10?' raidKeysCompact':''));function inputKey(key){if(p.locked||battle.phase!=='battle')return;if(q.keyboard==='ko'&&(q.task||q.jamoPool)){p.input=q.answer.length===1?key:(p.input.length<q.answer.length?p.input+key:key)}else if(q.task||(!q.sizes&&q.keys!==NKEY))p.input=key;else if(p.input.length<(q.sizes?q.sizes.reduce((a,b)=>a+b,0):2))p.input+=key;updateInput();if(p.shift){p.shift=false;renderKeys()}}
 function renderKeys(){keypad.replaceChildren();if(q.keyboard){const rows=q.keyboard==='en'?EN_ROWS:p.shift?KO_SHIFT:KO_ROWS;rows.forEach((row,i)=>{const line=$r('div','raidQwertyRow');if(q.keyboard==='ko'&&i===2){const shift=tap('⇧',()=>{p.shift=!p.shift;renderKeys()},'raidShift raidKey');shift.setAttribute('aria-label','쌍자음과 ㅒ·ㅖ');shift.setAttribute('aria-pressed',String(!!p.shift));line.append(shift)}for(const key of row)line.append(tap(key,()=>inputKey(key),'raidKey'));keypad.append(line)})}else{const keys=q.groups?q.groups[p.keyGroup||0].keys:q.keys;for(const key of keys)keypad.append(tap(key,()=>inputKey(key),'raidKey'))}keypad.scrollTop=0}
 if(q.groups&&!q.keyboard){const tabs=$r('div','raidKeyTabs');q.groups.forEach((g,i)=>{const t=tap(g.name,()=>{p.keyGroup=i;for(const [j,b] of [...tabs.children].entries())b.classList.toggle('active',j===i);renderKeys()});t.classList.toggle('active',i===(p.keyGroup||0));tabs.append(t)});keyboard.append(tabs)}keyboard.append(keypad);renderKeys();card.append(keyboard);
 const footer=$r('div','raidPlayerFooter'),actions=$r('div','raidActions');actions.append(tap('⌫ 지우기',()=>{if(!p.locked){p.input=q.choiceOnly?'':p.input.slice(0,-1);updateInput()}}),tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'),tap('⚔ 공격',()=>submit(role),'raidPrimary'));footer.append(feedbackNode(p.feedback||(wait?wait.feedback:' ')),actions);card.append(footer);if(wait)card.append(buildWaitOverlay(wait));return card}
function skipRaidQuestion(role,automatic=false){if(!battle||battle.phase!=='battle')return;const p=battle.players[role];if(!p||p.locked)return;stopRaidAiChecks(role);recordStudyAttempt(battle,role,p,{skipped:true,autoSkip:automatic});stopRaidSpeech(role,p.q);p.q=freshQuestion(role,p.q,undefined,true);p.memoryRevealed=false;p.qAt=Date.now();clearInkState(p);p.input='';p.wrong=0;p.keyGroup=0;p.shift=false;p.feedback=automatic?'다음 문제로 넘어갔어요.':'새 문제!';refreshPlayer(role)}
function refreshPlayer(role,attack=false){const old=root?.querySelector('[data-player="'+role+'"]');if(old)old.replaceWith(playerPanel(role));const boss=root?.querySelector('.raidBoss');if(boss&&attack){boss.querySelector('.raidBossHP>div').style.width=(battle.hp/battle.boss.hp*100)+'%';boss.querySelector('.raidBossHP+strong').textContent=battle.hp+' / '+battle.boss.hp;boss.querySelector('.raidBossEffect').textContent=battle.effect||'';boss.classList.remove('raidHit','raidCounter');void boss.offsetWidth;boss.classList.add('raidHit');if(battle.counter)boss.classList.add('raidCounter');boss.dataset.hit=battle.hitType||'normal'}}
function renderBattle(){if(!root||!battle)return;const body=shell('협동 전투');const layout=$r('div','raidBattle');const boss=$r('div','raidBoss');boss.append($r('small','',battle.boss.rarity+' 레이드'),$r('h2','',battle.boss.name),art(battle.boss));const meter=$r('div','raidBossHP'),fill=$r('div');fill.style.width=(battle.hp/battle.boss.hp*100)+'%';meter.append(fill);boss.append(meter,$r('strong','',battle.hp+' / '+battle.boss.hp),$r('p','','타입 '+battle.boss.types.map(t=>types[t]||t).join(' · ')));const fx=$r('div','raidBossEffect',battle.effect||(battleRoles().length===1?'문제를 풀고 공격해요!':'두 아이 모두 문제를 풀어요!'));boss.append(fx,$r('div','raidBossClock','⚠ 다음 반격 '+Math.ceil(battle.untilAttack/1000)+'초'));if(battle.effect){boss.classList.add('raidHit');boss.dataset.hit=battle.hitType||'normal'}if(battleRoles().length===1)layout.append(boss,playerPanel(battleRoles()[0]));else layout.append(playerPanel('dohu'),boss,playerPanel('minhu'));body.append(layout);root.append(body)}
function inkAnswerToInput(q,result){return q.sizes?(q.keyboard==='ko'?expandKeys(jamo(result)):jamo(result)):(q.task||q.jamoPool)&&q.keyboard==='ko'?expandKeys(result):result}
function answersEqual(q,input){return q.caseSensitive?input===q.answer:String(input).toLowerCase()===String(q.answer).toLowerCase()}
function finalizeSubmit(role,useHand){if(!battle||battle.phase!=='battle')return;const roles=battleRoles(),p=battle.players[role];if(!p||!roles.includes(role)||p.locked)return;if(!p.input){p.feedback='먼저 입력해요.';refreshPlayer(role);return}if(!answersEqual(p.q,p.input)){p.streak=0;p.energy=0;p.wrong=(p.wrong||0)+1;if(p.wrong>=3){skipRaidQuestion(role,true);return}if(useHand){const expected=handwritingExpected(p.q),readChars=[...(p.inkRead||'')];if(expected.length>1&&Array.isArray(p.ink)&&p.ink.length===expected.length){if(!p.inkReview||p.inkReview.length!==expected.length)p.inkReview=expected.map(()=>null);if(!p.inkOk||p.inkOk.length!==expected.length)p.inkOk=expected.map(()=>null);const retry=[];for(let i=0;i<expected.length;i++){const ok=(readChars[i]||'').toLowerCase()===expected[i].toLowerCase();if(ok){p.inkReview[i]='ok';p.inkOk[i]=expected[i]}else{p.inkReview[i]='wrong';p.inkOk[i]=null;p.ink[i]=[];retry.push(i+1)}}p.inkHistory=(p.inkHistory||[]).filter(idx=>!retry.includes(idx+1));p.feedback='인식: '+(p.inkRead||'?')+' · '+(retry.length?retry.join(', ')+'번째 칸만 다시 써요':'다시 해 볼까요?')+' ('+p.wrong+'/3)'}else{clearInkState(p);p.ink=expected.map(()=>[]);p.inkReview=expected.map(()=>'wrong');p.feedback=(p.inkRead==='?'?'조금 더 또렷하게 써 볼까요? ':'인식: '+p.inkRead+' · 다시 해 볼까요? ')+'('+p.wrong+'/3)'}}else{p.feedback='다시 해 볼까요? ('+p.wrong+'/3)'}p.input='';p.keyGroup=0;p.shift=false;refreshPlayer(role);return}
 if(p.q.link&&!p.q.linkStage){const link=p.q.link;stopRaidSpeech(role,p.q);p.q={...p.q,linkStage:2,title:'첫 알파벳은?',visual:link.emoji+' '+link.word.toUpperCase(),answer:link.word[0].toUpperCase(),keys:smallKeys(link.word[0].toUpperCase(),EKEY.map(x=>x.toUpperCase()),4),prompt:'방금 고른 영어 단어의 첫 알파벳을 골라요.',caseSensitive:true,choiceOnly:true};p.input='';p.feedback='1단계 정답! 첫 글자까지 맞히면 추가 공격!';refreshPlayer(role);sound('special');return}
 const current=battle;stopRaidSpeech(role,p.q);recordStudyAttempt(current,role,p,{solved:true});const answerText=p.q.sizes?p.q.word:p.q.task?p.q.task.expected:p.q.answer;p.locked=true;p.feedback='정답! 공격 중…';const m=battle.team[role];p.energy=Math.min(100,p.energy+34);const charged=p.energy===100;if(charged)p.energy=0;const move=m.moves[charged&&m.moves.length>1?1:0],otherRecent=roles.length>1&&battle.last&&battle.last.role!==role&&Date.now()-battle.last.at<3500;const affinity=effectiveness(move.type,battle.boss.types),base=raidAttackPower(profile(role).level,m.power,m.strength,m.monLevel,roleTuning(role).attackScale,m.tier)*Math.max(.8,Math.min(1.2,move.power/60));const dmg=Math.round(damageFor(base,affinity,charged,otherRecent)*(p.q.linkStage===2?1.25:1));battle.last={role,at:Date.now()};const impact=color=>{p.correct++;p.streak++;p.locked=false;const min=roles.length===1||roles.every(r=>battle.players[r].correct>=3);battle.hp=Math.max(0,battle.hp-dmg);floatHit(bossImage(),color,dmg?'−'+dmg:'효과 없음');battle.effect=(otherRecent?'협동 필살기! · ':charged?'강화 기술! · ':'')+move.name+' −'+dmg+' · ×'+affinity+(affinity===0?' 효과 없음':affinity>1?' 효과적!':'');battle.hitType=move.type;p.feedback='정답! '+move.name;clearInkState(p);p.input='';p.wrong=0;p.keyGroup=0;p.shift=false;p.q=freshQuestion(role,p.q);p.memoryRevealed=false;p.qAt=Date.now();sound(charged||otherRecent?'special':'hit');if(battle.hp===0&&!min){battle.finishing=true;stopAttacks();battle.effect='보스 체력 0! 마지막 협동 문제 · '+roles.map(r=>NAMES[r]+' '+Math.min(3,battle.players[r].correct)+'/3').join(' · ');updateAttackClock()}if(battle.hp===0&&min){refreshPlayer(role,true);battle.phase='capture';stopRaidAiChecks();stopRaidSpeech();stopAttacks();flushStudy(current);awardTraining(true);for(const r of roles){try{awardTrainerXp(r,'win',{xp:roles.length===1?35:50},battle.id+'-win')}catch(e){alert('경험치를 저장하지 못했어요: '+e.message)}}setTimeout(()=>{if(battle===current&&current.phase==='capture')renderCapture()},450);return}battle.counter=false;refreshPlayer(role,true);const otherRole=roles.find(r=>r!==role);if(otherRole){const oldOther=root?.querySelector('[data-player="'+otherRole+'"]'),prevWait=oldOther?.dataset.waiting||'',nextWait=raidWaitState(otherRole);if(prevWait!==(nextWait?.kind||'')||nextWait)refreshPlayer(otherRole,false)}};if(current.hp===0){impact(FX_COLORS[move.type]||FX_COLORS.normal);return}const effect=root?.querySelector('.raidBossEffect');if(effect)effect.textContent=NAMES[role]+' · '+move.name;flyAttack(playerImage(role),bossImage(),answerText,move.name,move.type,charged||otherRecent,impact)}
function submit(role){if(!battle||battle.phase!=='battle')return;const roles=battleRoles(),p=battle.players[role];if(!p||!roles.includes(role)||p.locked)return;const wait=raidWaitState(role);if(wait){p.feedback=wait.feedback;refreshPlayer(role);return}const useHand=!!p.q.hand&&roles.length>1&&battle.mode!=='solo';if(useHand){const offline=readInkDetail(p);if(!offline){p.feedback='빈칸에 글자를 써 주세요.';refreshPlayer(role);return}p.inkRead=offline.text;p.input=inkAnswerToInput(p.q,offline.text);if(answersEqual(p.q,p.input)){finalizeSubmit(role,true);return}const online=typeof navigator==='undefined'||navigator.onLine!==false;if(raidAiToken()&&online){const current=battle,q=p.q,inkSnapshot=p.ink.map(cell=>cell.map(s=>s.map(pt=>[pt[0],pt[1]]))),lockedCells=[...(p.inkOk||[])],ac=typeof AbortController!=='undefined'?new AbortController():null,timer=ac?setTimeout(()=>ac.abort(),RAID_AI_TIMEOUT_MS):0;p.locked=true;p.checking=true;p.aiAbort=ac;p.feedback='🤖 손글씨를 다시 확인하고 있어요…';refreshPlayer(role);updateAttackClock();return recognizeInkWithAI(q,inkSnapshot,ac?.signal).catch(()=>null).then(ai=>{if(timer)clearTimeout(timer);if(battle!==current||current.phase!=='battle'||p.q!==q)return;p.checking=false;p.locked=false;p.aiAbort=null;updateAttackClock();if(ai&&ai.cells.length===inkSnapshot.length){const merged=ai.cells.map((ch,i)=>lockedCells[i]||ch).join('');p.inkRead=merged;p.input=inkAnswerToInput(q,merged)}else{p.inkRead=offline.text;p.input=inkAnswerToInput(q,offline.text)}finalizeSubmit(role,true)})}}finalizeSubmit(role,useHand)}

function raidCaptureBall(boss){const ball=typeof randomCatchBall==='function'?randomCatchBall():pick([{key:'monster',name:'몬스터볼',chance:.55},{key:'great',name:'슈퍼볼',chance:.75},{key:'ultra',name:'하이퍼볼',chance:.9}]);return typeof catchBallForEvolution==='function'?catchBallForEvolution(ball,boss.evolutionDepth||0,['legendary','mythical'].includes(boss.tier)):ball}
function raidCaptureMax(role,p){const base=Math.min(1,p.ball.chance+trainerBenefits(profile(role).level).catchBonus);return p.boost?(typeof boostedCatchChance==='function'?Math.max(base,boostedCatchChance(base)):Math.min(.95,base+.2)):base}
function raidAimChance(max,near){const angle=(1-Math.max(0,Math.min(1,near)))*55;return typeof catchAimChance==='function'?catchAimChance(max,angle):Math.min(1,max*(.5+.5*near)+(near>.96?.1:0))}
function captureCard(role){const p=battle.players[role],card=$r('div','raidCapture raidCaptureLane');card.dataset.captureRole=role;p.ball||=raidCaptureBall(battle.boss);card.append($r('h2','',NAMES[role]+' · '+battle.boss.name));const levelUp=levelUpCard(role,p);if(levelUp)card.append(levelUp);if(p.trainingXp)card.append($r('small','','출전 포켓몬 경험치 +'+p.trainingXp));const stage=$r('div','raidCaptureScene');stage.append(art(battle.boss));if(p.caught)stage.classList.add('raidCaught');else if(p.capturing)stage.classList.add('raidCaptureInBall');else if(p.capture>0)stage.classList.add('raidCaptureEscaped');if(p.caught){stage.append($r('div','raidCaptureWin','✓ 포획 성공!'));card.append(stage,$r('strong','','통합 목록에 저장했어요!'));if(p.reward)card.append($r('div','raidLoot','💎 행운 결정 +1'));return card}
 const orb=$r('button','raidCaptureOrb');orb.dataset.ball=p.ball.key;orb.type='button';orb.setAttribute('aria-label',p.ball.name+' 조준');stage.append(orb);const max=raidCaptureMax(role,p),last=p.capture>=battle.boss.tries-1,remaining=battle.boss.tries-p.capture;card.append(stage,$r('p','raidBallSummary',p.ball.name+' · 남은 '+remaining+'회 · '+(last?'마지막 포획 보장':'최대 '+Math.round(max*100)+'%')));
 const item=button((p.boost?'✓ ':'')+'💎 행운 결정 '+itemsFor(role)+'개 · +20%p',()=>{if(!p.capturing&&itemsFor(role)>0){p.boost=!p.boost;refreshCapture(role)}},'raidBoostButton');item.disabled=p.capturing||itemsFor(role)<1||last;item.setAttribute('aria-pressed',String(!!p.boost));card.append(item);
 const gauge=$r('div','raidAim raidAimFan'),target=$r('div','raidAimCenter'),needle=$r('div','raidNeedle');gauge.append(target,needle);card.append(gauge);const chance=$r('strong','raidAimChance','포획 확률 '+(last?'100':Math.round(raidAimChance(max,0)*100))+'%');card.append(chance);
 let started=0,press=null,raf=0;const sweep=typeof catchAimSweep==='function'?catchAimSweep(battle.boss.evolutionDepth||0,['legendary','mythical'].includes(battle.boss.tier)):1200;const pos=elapsed=>{if(typeof catchAimAngle==='function')return catchAimAngle(elapsed,sweep)/55;const t=(elapsed%(2*sweep))/sweep;return -1+2*(t<=1?t:2-t)},tick=()=>{if(press===null||!card.isConnected)return;const x=pos(performance.now()-started);needle.style.transform='translateX(-50%) rotate('+(x*55)+'deg)';const prob=last?1:raidAimChance(max,1-Math.abs(x));chance.textContent=(Math.abs(x)<=2/55?'✨ 완벽! ':'포획 확률 ')+Math.round(prob*100)+'%';raf=requestAnimationFrame(tick)};const fire=$r('button','raidPrimary','길게 누르고 중앙에서 놓기');fire.type='button';function wire(el){el.onpointerdown=e=>{if(p.caught||p.capturing||press!==null)return;press=e.pointerId;started=performance.now();item.disabled=true;try{el.setPointerCapture(press)}catch{}e.preventDefault();tick()};el.onpointercancel=e=>{if(press!==e.pointerId)return;press=null;cancelAnimationFrame(raf);item.disabled=itemsFor(role)<1||last};el.onpointerup=e=>{if(press!==e.pointerId)return;press=null;cancelAnimationFrame(raf);capture(role,1-Math.abs(pos(performance.now()-started)))};el.onlostpointercapture=el.onpointercancel;el.oncontextmenu=e=>e.preventDefault();el.onclick=e=>{if(e.detail===0&&!p.capturing)capture(role,.5)}}wire(fire);wire(orb);if(p.capturing){fire.disabled=true;orb.disabled=true;card.classList.add('raidShaking')}card.append(fire,$r('p','raidCaptureFeedback',p.captureFeedback||'가운데에 맞춰 던져요!'));return card}
function refreshCapture(role){if(!root||!battle)return;const old=root?.querySelector('[data-capture-role="'+role+'"]');if(old)old.replaceWith(captureCard(role));if(battleRoles().every(r=>battle.players[r].caught)&&!root.querySelector('.raidEnd'))root.querySelector('.raidContent').append(button('레이드 결과 · 다시 출전',()=>{battle=null;previewBoss=null;bossOptions=[];selected={};ready={};raidSelecting=false;renderLobby()},'raidPrimary raidEnd'))}
function renderCapture(){stopAttacks();const body=shell('레이드 승리 · 각자 포획');body.classList.add('raidCaptureScreen');const layout=$r('div','raidRosterGrid raidCaptureGrid');for(const role of battleRoles())layout.append(captureCard(role));body.append(layout);root.append(body)}
function capture(role,near){if(!battle||battle.phase!=='capture')return;const p=battle.players[role];if(!p||!battleRoles().includes(role)||p.caught||p.capturing)return;const current=battle,last=p.capture>=current.boss.tries-1;p.ball||=raidCaptureBall(current.boss);const chance=last?1:raidAimChance(raidCaptureMax(role,p),near);if(p.boost&&!last&&!spendFor(role)){p.boost=false;p.captureFeedback='행운 결정이 부족해요.';refreshCapture(role);return}p.boost=false;p.capturing=true;p.capture++;const ticket=session;p.captureFeedback=p.ball.name+' · '+Math.round(chance*100)+'% · 흔들리고 있어요…';sound('hit');refreshCapture(role);setTimeout(()=>{if(battle!==current||session!==ticket)return;const success=last||Math.random()<chance;if(success){try{p.reward=Math.random()<.125+trainerBenefits(profile(role).level).lootBonus;awardTrainerXp(role,'caught',{mon:cleanMon(battle.boss),route:'raid',xp:battleRoles().length===1?20:35,reward:p.reward},battle.id+'-capture');p.caught=true;p.captureFeedback='포획 성공!';sound('special')}catch(e){p.capture--;p.captureFeedback='저장 공간을 확인하고 다시 시도해 주세요.'}}else{p.captureFeedback='빠져나왔어요! 남은 기회 '+(battle.boss.tries-p.capture)+'회';sound('hit')}p.capturing=false;refreshCapture(role)},1250)}
const accountMain=document.querySelector('#familyAccount');if(accountMain)accountMain.onclick=openSettings;applyDeviceMode();
window.FamilyRaid={deviceMode,deviceKind,raidTitle,activeRole,parentMode,openSettings,open,openCollection,offerLegacy,collectionFor,itemsFor,captureFor,spendFor,legacyCaught,legacyEvolved,project,validEvent,question,effectiveness};
})();
