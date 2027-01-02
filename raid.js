/* Family cooperative raid — isolated from legacy game storage. */
(() => {
'use strict';
const STORE='familyRaidEventsV1', SETTINGS='familyRaidSettingsV1', URL='https://pokedex-backup.khg1077.workers.dev';
const ROLES=['dohu','minhu'], NAMES={dohu:'도후',minhu:'민후'}, ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const $r=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
const button=(text,fn,cls='')=>{const b=$r('button',cls,text);b.type='button';b.onclick=fn;return b};
const uid=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))||f}catch{return f}};
const APP_VERSION=135;
function kstParts(ts=Date.now()){
 const d=new Date(Number(ts)+9*3600000),pad=n=>String(n).padStart(2,'0');
 const year=d.getUTCFullYear(),month=d.getUTCMonth()+1,day=d.getUTCDate(),hour=d.getUTCHours(),minute=d.getUTCMinutes();
 return {year,month,day,hour,minute,dateKey:year+'-'+pad(month)+'-'+pad(day),short:pad(month)+'/'+pad(day)+' '+pad(hour)+':'+pad(minute)};
}
function formatKstDateTime(ts){return Number.isFinite(ts)&&ts>0?kstParts(ts).short:'플레이 기록 없음'}
// Extensible age-stage curriculum registry (앱 자체 세부 단계; 2019 개정 누리과정 · 2022 개정 초등 교육과정 참고).
const CURRICULUM_AGES=[3,4,5,6,7,8];
const STAGE_STEPS=[{step:1,name:'기초'},{step:2,name:'중간'},{step:3,name:'심화'}];
const CURRICULUM_STAGES=[];
for(const age of CURRICULUM_AGES){
 for(const st of STAGE_STEPS){
  CURRICULUM_STAGES.push({
   id:age+'-'+st.step,
   age,
   step:st.step,
   index:CURRICULUM_STAGES.length,
   label:'만 '+age+'세 · '+st.name+' ('+age+'-'+st.step+')',
   short:age+'-'+st.step,
   phase:age<=5?'누리과정 참고(만 '+age+'세)':age===6?'초등 입학 연계 참고(만 6세)':'초등 교육과정 참고(만 '+age+'세)'
  });
 }
}
const STAGE_MAP=new Map(CURRICULUM_STAGES.map(s=>[s.id,s]));
const isValidStage=s=>typeof s==='string'&&STAGE_MAP.has(s);
const stageIndex=s=>STAGE_MAP.has(s)?STAGE_MAP.get(s).index:0;
const stageByIndex=i=>CURRICULUM_STAGES[Math.max(0,Math.min(CURRICULUM_STAGES.length-1,Math.round(Number(i)||0)))].id;
const stageAge=s=>STAGE_MAP.has(s)?STAGE_MAP.get(s).age:3;
const stageStep=s=>STAGE_MAP.has(s)?STAGE_MAP.get(s).step:1;
const stageLabel=s=>STAGE_MAP.has(s)?STAGE_MAP.get(s).label:String(s||'3-1');
const stageToLegacyLevel=s=>stageAge(s)>=5?2:1;
const compareStage=(a,b)=>stageIndex(a)-stageIndex(b);
function clampStage(s,minS='3-1',maxS=CURRICULUM_STAGES.at(-1).id){const lo=stageIndex(minS),hi=stageIndex(maxS),cur=isValidStage(s)?stageIndex(s):lo;return stageByIndex(Math.max(lo,Math.min(hi,cur)))}
function stepStage(s,delta,minS='3-1',maxS=CURRICULUM_STAGES.at(-1).id){return clampStage(stageByIndex(stageIndex(s)+delta),minS,maxS)}
// Exact birth days are intentionally NOT invented; only year and month are stored.
const CHILD_BIRTH={dohu:{year:2021,month:6},minhu:{year:2023,month:3}};
function childFullAge(role,nowDate=new Date()){
 const b=CHILD_BIRTH[role];if(!b)return 5;
 const y=nowDate.getFullYear(),m=nowDate.getMonth()+1;
 return Math.max(0,m<b.month?y-b.year-1:y-b.year);
}
function recommendedAgeStage(role,nowDate=new Date()){
 const age=Math.max(CURRICULUM_AGES[0],Math.min(CURRICULUM_AGES.at(-1),childFullAge(role,nowDate)));
 return age+'-1';
}
const DEFAULT_CHILD_CONFIG={
 dohu:{subject:'mixed',level:2,counterScale:1.4,attackScale:1.2,handRatio:35,traceRatio:0},
 minhu:{subject:'mixed',level:1,counterScale:1.4,attackScale:1.2,handRatio:0,traceRatio:15}
};
const RAID_BALANCE_DEFAULTS={
 solo:{bossHpScale:1,bossAttackScale:1,counterScale:1,playerAttackScale:1,catchBonus:0},
 cooperative:{bossHpScale:1,bossAttackScale:1,counterScale:1,playerAttackScale:1,catchBonus:0}
};
const RAID_BALANCE_LIMITS={
 bossHpScale:{min:0.6,max:1.8,label:'보스 체력',rec:1,pct:true},
 bossAttackScale:{min:0.6,max:1.8,label:'보스 공격력',rec:1,pct:true},
 counterScale:{min:0.7,max:1.8,label:'반격 간격',rec:1,pct:true},
 playerAttackScale:{min:0.7,max:1.6,label:'플레이어 공격력 보정',rec:1,pct:true},
 catchBonus:{min:-0.15,max:0.25,label:'포획 확률 보정',rec:0,pct:false}
};
const RAID_STAR_IDS=[1,2,3];
const RAID_STAR_RULES={
 solo:{1:{hits:6,growth:.15,tempo:1,counterRef:0},2:{hits:14,growth:.9,tempo:.50,counterRef:.32},3:{hits:22,growth:1.8,tempo:.34,counterRef:.48}},
 cooperative:{1:{hits:8,growth:.12,tempo:1,counterRef:0},2:{hits:13,growth:.55,tempo:.75,counterRef:.22},3:{hits:21,growth:1.15,tempo:.50,counterRef:.38}}
};
function validRaidStarBalancePatch(rb){
 if(!rb||typeof rb!=='object'||Array.isArray(rb))return false;
 const modes=Object.keys(rb);if(!modes.length)return false;
 return modes.every(m=>(m==='solo'||m==='cooperative')&&rb[m]&&typeof rb[m]==='object'&&!Array.isArray(rb[m])&&Object.keys(rb[m]).length>0&&Object.entries(rb[m]).every(([star,entry])=>/^[123]$/.test(star)&&validRaidBalancePatch({[m]:entry})));
}
function cleanRaidBalanceMode(raw){
 const out={...RAID_BALANCE_DEFAULTS.solo};
 if(raw&&typeof raw==='object')for(const [k,lim] of Object.entries(RAID_BALANCE_LIMITS)){
  if(raw[k]!==undefined&&Number.isFinite(Number(raw[k])))out[k]=clampScale(raw[k],lim.min,lim.max,RAID_BALANCE_DEFAULTS.solo[k]);
 }
 return out;
}
function validRaidBalancePatch(rb){
 if(!rb||typeof rb!=='object'||Array.isArray(rb))return false;
 const modes=Object.keys(rb);if(!modes.length)return false;
 return modes.every(m=>(m==='solo'||m==='cooperative')&&rb[m]&&typeof rb[m]==='object'&&!Array.isArray(rb[m])&&Object.keys(rb[m]).length>0&&Object.keys(rb[m]).every(k=>{
  const lim=RAID_BALANCE_LIMITS[k];if(!lim)return false;
  const v=rb[m][k];return typeof v==='number'&&Number.isFinite(v)&&v===clampScale(v,lim.min,lim.max);
 }));
}
const defaultSettings=()=>({active:'',codes:{},imported:{},difficulty:{dohu:{subject:'mixed',level:2},minhu:{subject:'mixed',level:1}},tuning:{dohu:{counterScale:1.4,attackScale:1.2},minhu:{counterScale:1.4,attackScale:1.2}}});
function clampScale(v,min,max,fallback=1){const n=Number(v);return Number.isFinite(n)?Math.round(Math.max(min,Math.min(max,n))*100)/100:fallback}
function clampRatio(v,fallback=0){const n=Math.round(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(100,n)):fallback}
function cleanTuning(t,role='dohu'){const def=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu;return {counterScale:clampScale(t?.counterScale,0.7,1.8,def.counterScale),attackScale:clampScale(t?.attackScale,0.7,1.6,def.attackScale)}}
function settings(){const d=defaultSettings(),x=read(SETTINGS,{});return {...d,...x,codes:{...d.codes,...x.codes},imported:{...d.imported,...x.imported},difficulty:{...d.difficulty,...x.difficulty},tuning:{dohu:cleanTuning(x.tuning?.dohu,'dohu'),minhu:cleanTuning(x.tuning?.minhu,'minhu')}}}
function saveSettings(x){localStorage.setItem(SETTINGS,JSON.stringify(x))}
// Data-driven 8-domain, 65-type question catalog (V134; 공식 누리과정 5개 영역과 구분되는 앱 자체 분류).
const SUBJECT_NAMES={math:'수학',hangul:'한글',english:'영어',logic:'사고력',nature:'자연·과학',safety:'생활·안전',social:'사회·정서',art:'예술·창의'};
const SUBJECT_KEYS=Object.keys(SUBJECT_NAMES);
const LEGACY_TYPE_ALIASES={'life:nature':'nature:animal','life:season':'nature:season','life:commonsense':'safety:hygiene','life:traffic':'safety:traffic','life:tool':'safety:tool','life:routine':'safety:routine'};
const normalizeTypeKey=k=>LEGACY_TYPE_ALIASES[k]||k;
const QCAT_DEF=(subject,name,minStage,maxStage,defaultRange,inputModes,curriculum,stageDesc,speedBudgetSec={choice:10,hand:16,trace:18},defaultWeight=100)=>({subject,name,minStage,maxStage,defaultRange,inputModes,defaultWeight,curriculum,stageDesc,speedBudgetSec});
const QUESTION_CATALOG={
 // ① 수학 (14)
 'math:count':QCAT_DEF('math','개수 세기','3-1','6-3',['3-1','5-3'],['choice','hand','trace'],'누리 자연탐구 참고 / 2수01-01','3세 1~5 → 4세 1~8 → 5세 1~12 → 6세 묶음 수 세기',{choice:8,hand:13,trace:16}),
 'math:compare':QCAT_DEF('math','크기 비교','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'누리 자연탐구 참고 / 2수01-03','3세 1~6 → 5세 1~20 → 7세 두 자리 → 8세 세 수 비교',{choice:7,hand:12,trace:15}),
 'math:order':QCAT_DEF('math','수의 순서','3-2','8-3',['3-2','8-3'],['choice','hand','trace'],'누리 자연탐구 참고 / 2수01-03','바로 다음·앞 수 → 사이 수 → 세 수 정렬',{choice:9,hand:14,trace:16}),
 'math:picture':QCAT_DEF('math','그림 더하기·빼기','3-1','6-3',['3-1','6-3'],['choice','hand','trace'],'누리 자연탐구 참고 / 2수01-05','그림 합 5 이하 → 10 이하 → 뺄셈·혼합',{choice:10,hand:15,trace:17}),
 'math:calc':QCAT_DEF('math','계산하기','4-1','8-3',['4-1','8-3'],['choice','hand','trace'],'2수01-05·06 참고','합 6 이하 → 10~20 → 받아올림·두 자리 → 세 수 연산',{choice:10,hand:15,trace:18}),
 'math:blank':QCAT_DEF('math','수학 빈칸','4-2','8-3',['5-1','8-3'],['choice','hand','trace'],'2수01-07 참고','합 8 이하 빈칸 → 15~20 → 두 자리·뺄셈 빈칸',{choice:11,hand:16,trace:18}),
 'math:mul':QCAT_DEF('math','곱셈·묶어 세기','5-1','8-3',['6-1','8-3'],['choice','hand','trace'],'2수01-08·09 참고','묶어 세기 → 2·5단 → 2~5단 → 구구단 전체',{choice:12,hand:16,trace:18}),
 'math:clock':QCAT_DEF('math','시계 읽기','4-1','8-3',['5-1','8-3'],['choice','hand','trace'],'2수03-08·09 참고','5세 정각만(긴 바늘 12) → 6세 30분 → 7세 5분 → 8세 경과 시간',{choice:12,hand:17,trace:18}),
 'math:seq':QCAT_DEF('math','규칙 찾기','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'누리 자연탐구 참고 / 2수02-01','3세 +1 → 4세 +1/+2 → 5세 +2/+3/-1 → 7세 계차·두 배',{choice:11,hand:16,trace:18}),
 'math:measure':QCAT_DEF('math','길이·무게·크기 비교','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2수03-06·07','3~4세 직관 비교 → 5세 막대 길이·무게 → 6~8세 cm 눈금·단위',{choice:10,hand:15,trace:16}),
 'math:wordProblem':QCAT_DEF('math','생활 속 수학 문장제','4-2','8-3',['5-1','8-3'],['choice','hand'],'2수01-05·06 참고','사과·구슬 한 단계 → 20 이하 → 두 단계 문장제',{choice:14,hand:19,trace:20}),
 'math:money':QCAT_DEF('math','화폐와 물건 가격','5-1','8-3',['5-1','8-3'],['choice'],'2수01-05 실생활 참고','동전 10·100원 → 물건 합계 → 거스름돈',{choice:13,hand:18,trace:19}),
 'math:calendar':QCAT_DEF('math','요일 및 날짜','5-1','8-3',['5-1','8-3'],['choice'],'2수03-08 달력 참고','어제·오늘·내일 → 며칠 뒤 요일 → 주/달 개념',{choice:12,hand:17,trace:18}),
 'math:shape':QCAT_DEF('math','도형과 꼭짓점','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2수03-01','3~4세 동그라미·세모·네모 → 5세 변·꼭짓점 → 6세+ 다각형·직각',{choice:9,hand:13,trace:15}),
 // ② 한글 (12)
 'hangul:same':QCAT_DEF('hangul','같은 글자 찾기','3-1','5-3',['3-1','4-3'],['choice'],'누리 의사소통 참고','친숙한 한글 글자 모양 변별(만 5세 기본 제외)',{choice:7,hand:12,trace:15}),
 'hangul:jamo':QCAT_DEF('hangul','한글 빈칸','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'누리 의사소통 참고 / 2국04-01','3-1 회색 자모 따라 쓰기 → 초성/모음 → 받침 포함',{choice:10,hand:16,trace:18}),
 'hangul:combine':QCAT_DEF('hangul','자음·모음 조합','4-1','8-3',['5-1','8-3'],['choice'],'2국04-01 참고','가/나/다 기본 조합 → 어/오/우/이 → 받침 결합',{choice:11,hand:16,trace:18}),
 'hangul:initial':QCAT_DEF('hangul','초성 퀴즈','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'누리 의사소통 참고 / 2국04-01','3~4세 그림 첫 자음(따라 쓰기 지원) → 5세 쉬운 2글자 → 6세+ 3글자',{choice:11,hand:17,trace:19}),
 'hangul:emoji':QCAT_DEF('hangul','그림 보고 쓰기','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'누리 의사소통 참고 / 2국03-01','3~4세 빈칸/따라 쓰기 → 5세 쉬운 2글자 → 6세+ 3글자',{choice:12,hand:19,trace:20}),
 'hangul:readWord':QCAT_DEF('hangul','쉬운 단어 읽기','4-1','8-3',['4-1','8-3'],['choice'],'2국02-01 참고','글자를 읽고 맞는 그림 고르기(2글자 → 3글자 → 유사 단어)',{choice:10,hand:15,trace:16}),
 'hangul:easyWord':QCAT_DEF('hangul','쉬운 한글 단어 쓰기','4-3','8-3',['4-3','8-3'],['choice','hand','trace'],'2국03-01 참고','4-3부터 사과·나무·모자 등 쉬운 2글자 → 6세+ 확장 단어',{choice:14,hand:20,trace:22}),
 'hangul:word':QCAT_DEF('hangul','한글 보고 쓰기','4-2','8-3',['6-1','8-3'],['choice'],'2국03-01 참고','긴 단어 포함 키패드 보고 입력(손글씨 기본 제외)',{choice:16,hand:22,trace:22}),
 'hangul:batchim':QCAT_DEF('hangul','받침 구별','5-1','8-3',['5-1','8-3'],['choice'],'2국04-02 참고','기본 ㄱ·ㄴ·ㄹ·ㅁ·ㅂ·ㅅ·ㅇ 받침 → 비슷한 받침 구별',{choice:12,hand:17,trace:18}),
 'hangul:spelling':QCAT_DEF('hangul','바른 글자 찾기','5-1','8-3',['5-1','8-3'],['choice'],'2국04-02 참고','자주 틀리는 소리/표기 구별(5세 2지 → 6세+ 3지)',{choice:11,hand:16,trace:17}),
 'hangul:opposite':QCAT_DEF('hangul','반대말','4-2','8-3',['5-1','8-3'],['choice'],'누리 의사소통 / 어휘 참고','크다↔작다 → 높다↔낮다 → 추상 반대 어휘',{choice:10,hand:15,trace:16}),
 'hangul:sentence':QCAT_DEF('hangul','짧은 문장 이해','5-1','8-3',['5-1','8-3'],['choice'],'2국02-02 참고','짧은 문장을 읽고 알맞은 낱말/그림 고르기',{choice:13,hand:18,trace:19}),
 // ③ 영어 (13 — 유아 파닉스·기초 단어 자체 단계)
 'english:recognize':QCAT_DEF('english','알파벳 인지','3-1','6-3',['3-1','5-3'],['choice','trace'],'유아 영어 자체 단계','3~4세 대문자(3-1 따라 쓰기 지원) → 5세 대/소문자 혼합 인지',{choice:7,hand:12,trace:15}),
 'english:case':QCAT_DEF('english','대문자·소문자 구별','3-1','7-3',['3-1','6-3'],['choice'],'유아 영어 자체 단계','보이는 알파벳이 대문자인지 소문자인지 구별',{choice:8,hand:12,trace:14}),
 'english:match':QCAT_DEF('english','영어 같은 글자','4-2','7-3',['6-1','7-3'],['choice','hand','trace'],'유아 영어 자체 단계','대문자와 같은 소문자 짝짓기(유아 기본 제외)',{choice:9,hand:14,trace:16}),
 'english:next':QCAT_DEF('english','영어 다음 글자','3-1','8-3',['3-1','8-3'],['choice','hand','trace'],'유아 영어 자체 단계','3~4세 대문자 A→B→□(따라 쓰기 지원) → 5세+ 대/소문자·앞뒤 글자',{choice:9,hand:15,trace:17}),
 'english:color':QCAT_DEF('english','영어 색깔','3-1','6-3',['3-1','6-3'],['choice'],'유아 영어 자체 단계','기본 색깔 → 다양한 색깔 영어 이름 연결',{choice:8,hand:13,trace:15}),
 'english:link':QCAT_DEF('english','그림 영어 단어 → 첫 글자','3-1','7-3',['3-1','6-3'],['choice','trace'],'유아 파닉스 자체 단계','1단계 그림→영어 단어, 2단계 첫 알파벳(+25% 피해)',{choice:12,hand:16,trace:18}),
 'english:picture':QCAT_DEF('english','영어 그림 첫 글자','4-1','8-3',['5-1','8-3'],['choice','hand','trace'],'유아 파닉스 자체 단계','🍎 □ P P L E · 첫 알파벳 채우기(4-1 힌트/4-2 직접 쓰기)',{choice:10,hand:15,trace:17}),
 'english:phonics':QCAT_DEF('english','파닉스','4-2','8-3',['5-1','8-3'],['choice'],'유아 파닉스 자체 단계','첫소리/끝소리/같은 모음 소리(CVC) 연결',{choice:11,hand:16,trace:17}),
 'english:wordChoice':QCAT_DEF('english','영어 단어 고르기','4-2','8-3',['5-1','8-3'],['choice'],'유아 파닉스 자체 단계','그림 + 유사 철자 3지선다(car/cup/cat 등)',{choice:10,hand:15,trace:16}),
 'english:word':QCAT_DEF('english','영어 단어 완성','5-1','8-3',['5-1','8-3'],['choice','hand'],'유아 영어 자체 단계','단어 빈칸 알파벳 채우기(3글자 → 4~5글자)',{choice:12,hand:17,trace:19}),
 'english:easyWord':QCAT_DEF('english','쉬운 영어 단어 쓰기','4-3','8-3',['5-1','8-3'],['choice','hand','trace'],'유아 영어 자체 단계','4-3부터 cat/dog/car 등 3글자 → 4~5글자 전체 입력',{choice:14,hand:20,trace:22}),
 'english:order':QCAT_DEF('english','영어 글자 순서','5-1','8-3',['5-1','8-3'],['choice'],'유아 영어 자체 단계','섞인 철자를 바른 단어 순서로 고르기',{choice:13,hand:17,trace:18}),
 'english:sentence':QCAT_DEF('english','영어 짧은 문장 이해','6-1','8-3',['6-1','8-3'],['choice'],'초등 영어 기초 연계 참고','I see a cat. 등 그림과 함께 짧은 문장 이해',{choice:14,hand:18,trace:19}),
 // ④ 사고력 (9)
 'logic:match':QCAT_DEF('logic','같은 그림 찾기','3-1','4-3',['3-1','4-3'],['choice'],'누리 자연탐구 참고','만 3~4세 시각 변별(만 5세 기본 제외)',{choice:6,hand:10,trace:12}),
 'logic:odd':QCAT_DEF('logic','다른 것 찾기','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2수04-01','3세 색·모양 → 4~5세 종류 분류(🐶🐱🐰🚗) → 6세+ 속성·서식지',{choice:9,hand:13,trace:14}),
 'logic:pattern':QCAT_DEF('logic','색·모양 규칙','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2수02-01','3세 ABAB → 4세 ABC → 5세 AAB/ABB → 6세 중간 빈칸',{choice:10,hand:14,trace:15}),
 'logic:memory':QCAT_DEF('logic','그림 순서 기억','3-2','8-3',['4-1','8-3'],['choice'],'누리 자연탐구 참고(기억)','2개 → 3개 → 3~4개 → 4~5개 → 5~6개 순서 기억',{choice:12,hand:16,trace:17}),
 'logic:size':QCAT_DEF('logic','크기 비교','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2수03-06','3세 2개 비교 → 4세 3개 → 5세 4개 중 두 번째(SVG)',{choice:9,hand:13,trace:14}),
 'logic:classify':QCAT_DEF('logic','종류별 분류','4-1','8-3',['4-2','8-3'],['choice'],'누리 자연탐구 참고 / 2수04-01','동물·과일·탈것·문구·옷 기준 분류',{choice:10,hand:14,trace:15}),
 'logic:direction':QCAT_DEF('logic','위치와 방향','4-1','8-3',['4-2','8-3'],['choice'],'누리 자연탐구 참고 / 2수03-03','위·아래·왼쪽·오른쪽 → 격자 이동 위치 추론',{choice:11,hand:15,trace:16}),
 'logic:spatial':QCAT_DEF('logic','공간지각·도형 회전','4-2','8-3',['5-1','8-3'],['choice'],'2수03-01·02 참고','회전 도형 찾기 → 90° 회전 → 쌓기나무 개수',{choice:12,hand:16,trace:17}),
 'logic:deduce':QCAT_DEF('logic','논리적 추론','5-1','8-3',['5-1','8-3'],['choice'],'누리·초등 추론 참고','간단한 힌트 2~3개로 정답 찾기(순서·조건)',{choice:14,hand:18,trace:19}),
 // ⑤ 자연·과학 (4)
 'nature:animal':QCAT_DEF('nature','동물 탐구·분류','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2슬(생태)','육지·바다·하늘 동물, 먹이·서식지 특징',{choice:9,hand:13,trace:14}),
 'nature:season':QCAT_DEF('nature','계절과 날씨','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2바03-02','봄·여름·가을·겨울 옷차림·날씨·활동',{choice:9,hand:13,trace:14}),
 'nature:plant':QCAT_DEF('nature','식물과 자람','3-1','8-3',['3-1','8-3'],['choice'],'누리 자연탐구 참고 / 2슬(식물)','열매·꽃 → 씨앗 자람 조건 → 뿌리·줄기·잎 역할',{choice:9,hand:13,trace:14}),
 'nature:phenomena':QCAT_DEF('nature','자연현상·과학','4-1','8-3',['4-2','8-3'],['choice'],'누리 자연탐구 / 초등 과학 참고','그림자·무지개·얼음 → 자석·빛·소리·물 상태변화',{choice:11,hand:15,trace:16}),
 // ⑥ 생활·안전 (5)
 'safety:traffic':QCAT_DEF('safety','교통안전','3-1','8-3',['3-1','8-3'],['choice'],'누리 신체운동·건강 참고 / 2바01-01','신호등·횡단보도·안전벨트·길 건너기',{choice:9,hand:13,trace:14}),
 'safety:hygiene':QCAT_DEF('safety','위생·건강·생활 습관','3-1','8-3',['3-1','8-3'],['choice'],'누리 신체운동·건강 참고 / 2바01','손 씻기·양치질·식습관·수면·기침 예절',{choice:9,hand:13,trace:14}),
 'safety:tool':QCAT_DEF('safety','물건의 용도','3-1','8-3',['3-1','8-3'],['choice'],'누리 생활 탐구 참고','가위·칫솔·우산·자 등 상황에 맞는 도구',{choice:9,hand:13,trace:14}),
 'safety:routine':QCAT_DEF('safety','일상생활 순서','3-1','8-3',['3-1','8-3'],['choice'],'누리 건강한 생활 참고','기상→양치→등원, 손 씻기, 씨앗 자람 순서',{choice:10,hand:14,trace:15}),
 'safety:hazard':QCAT_DEF('safety','위험 상황 판단','3-2','8-3',['4-1','8-3'],['choice'],'누리 안전 / 2바01-02 참고','뜨거운 물·콘센트 → 낯선 사람 → 화재·지진 119 대처',{choice:10,hand:14,trace:15}),
 // ⑦ 사회·정서 (4)
 'social:emotion':QCAT_DEF('social','감정 이해','3-1','8-3',['3-1','8-3'],['choice'],'누리 사회관계 참고','표정·상황에 어울리는 기쁨·슬픔·화남·걱정 이해',{choice:9,hand:13,trace:14}),
 'social:manners':QCAT_DEF('social','예절과 질서','3-1','8-3',['3-1','8-3'],['choice'],'누리 사회관계 참고 / 2바02','인사말·줄 서기·공공장소·식사 예절',{choice:9,hand:13,trace:14}),
 'social:empathy':QCAT_DEF('social','배려와 친구 관계','3-2','8-3',['4-1','8-3'],['choice'],'누리 사회관계 참고 / 2바02-02','나누기·넘어진 친구 돕기·사과와 협동',{choice:10,hand:14,trace:15}),
 'social:situation':QCAT_DEF('social','상황 판단·사회 역할','4-2','8-3',['5-1','8-3'],['choice'],'2슬01(우리 동네) 참고','길 잃음·분실물 대처·공정함·동네 일하는 분',{choice:11,hand:15,trace:16}),
 // ⑧ 예술·창의 (4)
 'art:color':QCAT_DEF('art','색깔과 느낌','3-1','7-3',['3-1','6-3'],['choice'],'누리 예술경험 참고','색 팔레트 SVG: 기본색 → 따뜻한/차가운 색·밝기',{choice:8,hand:12,trace:14}),
 'art:shape':QCAT_DEF('art','모양과 무늬','3-1','8-3',['3-1','8-3'],['choice'],'누리 예술경험 참고','도형 조합 그림(집·나무·로켓), 무늬·대칭 SVG',{choice:9,hand:13,trace:15}),
 'art:mix':QCAT_DEF('art','색 조합(물감 섞기)','4-1','8-3',['4-2','8-3'],['choice'],'누리 예술경험 참고','물감 방울 SVG: 빨강+노랑→주황, 파랑+노랑→초록 등',{choice:9,hand:13,trace:15}),
 'art:express':QCAT_DEF('art','그림·음악·창의 표현','4-1','8-3',['4-2','8-3'],['choice'],'누리 예술경험 참고','그림 도구·악기 소리·분위기에 맞는 표현',{choice:10,hand:14,trace:15})
};
const STUDY_TYPES=Object.fromEntries(Object.entries(QUESTION_CATALOG).map(([k,v])=>[k,[v.subject,v.name]]));
const STUDY_TYPE_KEYS=new Set(Object.keys(STUDY_TYPES));
const isKnownTypeKey=k=>STUDY_TYPE_KEYS.has(normalizeTypeKey(k));
const V134_NEW_TYPES=new Set(['math:shape','nature:plant','nature:phenomena','safety:hazard','social:emotion','social:manners','social:empathy','social:situation','art:color','art:shape','art:mix','art:express']);
const HANGUL_LADDER_TYPES=new Set(['hangul:jamo','hangul:initial','hangul:emoji','hangul:easyWord']);
const ENGLISH_LADDER_TYPES=new Set(['english:recognize','english:next','english:link','english:picture','english:easyWord']);
const MINHU_EXCLUDED_TYPES=['english:match','english:word','english:picture','english:order','english:wordChoice','english:easyWord','hangul:word','hangul:easyWord','hangul:spelling','math:clock'];
function stageInRange(stage,rangePair){if(!Array.isArray(rangePair)||rangePair.length!==2)return true;const idx=stageIndex(stage);return idx>=stageIndex(rangePair[0])&&idx<=stageIndex(rangePair[1])}
function availableQuestionTypes(){return [...STUDY_TYPE_KEYS]}
function defaultQuestionTypes(role='dohu',stage=recommendedAgeStage(role)){
 const st=isValidStage(stage)?stage:recommendedAgeStage(role);
 return [...STUDY_TYPE_KEYS].filter(k=>stageInRange(st,QUESTION_CATALOG[k].defaultRange));
}
// Keep V124 device-local settings as fallbacks; only explicit parent changes
// become encrypted, per-child events. Merge each field & sub-key independently.
const CONFIG_FIELDS=['subject','level','stage','counterScale','attackScale','questionTypes','handRatio','traceRatio','typeOverrides','raidBalance','raidStarBalance'];
const VALID_INPUT_MODES=new Set(['choice','guided','hand']);
function validTypeOverrideEntry(e){
 if(!e||typeof e!=='object'||Array.isArray(e))return false;
 const ks=Object.keys(e);if(!ks.length)return false;
 return ks.every(k=>{
  const v=e[k];
  if(k==='enabled')return typeof v==='boolean';
  if(k==='stage')return v===null||isValidStage(v);
  if(k==='weight')return Number.isInteger(v)&&v>=10&&v<=300;
  if(k==='handRatio'||k==='traceRatio')return v===null||(Number.isInteger(v)&&v>=0&&v<=100);
  if(k==='inputMode')return v===null||VALID_INPUT_MODES.has(v);
  return false;
 });
}
function validTypeOverrides(obj){
 if(!obj||typeof obj!=='object'||Array.isArray(obj))return false;
 const ks=Object.keys(obj);if(!ks.length||ks.length>STUDY_TYPE_KEYS.size+Object.keys(LEGACY_TYPE_ALIASES).length)return false;
 return ks.every(k=>isKnownTypeKey(k)&&validTypeOverrideEntry(obj[k]));
}
function validConfigPatch(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return false;
 const keys=Object.keys(p);
 return keys.length>0&&keys.every(k=>CONFIG_FIELDS.includes(k)&&(
 k==='subject'?['mixed','life',...SUBJECT_KEYS].includes(p[k]):
 k==='level'?[1,2].includes(p[k]):
 k==='stage'?isValidStage(p[k]):
 k==='questionTypes'?Array.isArray(p[k])&&p[k].length>0&&p[k].length<=STUDY_TYPE_KEYS.size&&new Set(p[k]).size===p[k].length&&p[k].every(isKnownTypeKey):
 k==='typeOverrides'?validTypeOverrides(p[k]):
 k==='raidBalance'?validRaidBalancePatch(p[k]):
 k==='raidStarBalance'?validRaidStarBalancePatch(p[k]):
 (k==='handRatio'||k==='traceRatio')?Number.isInteger(p[k])&&p[k]>=0&&p[k]<=100:
 typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]===clampScale(p[k],0.7,k==='counterScale'?1.8:1.6)));
}
const parsedEventCache=new Map(),roleEventsCache={dohu:null,minhu:null},profileCache={dohu:null,minhu:null},roleConfigCache={dohu:null,minhu:null},raidBalanceCache=new Map();
let storeRev=0;
function invalidateRoleCache(role){
 if(role){roleEventsCache[role]=null;profileCache[role]=null;roleConfigCache[role]=null}
 else{for(const r of ROLES){roleEventsCache[r]=null;profileCache[r]=null;roleConfigCache[r]=null}}
 raidBalanceCache.clear();storeRev++;
}
function readEventCached(k,raw){
 if(raw===null||raw===undefined)return null;
 const hit=parsedEventCache.get(k);
 if(hit&&hit.raw===raw)return hit.ev;
 let ev=null;
 try{const parsed=JSON.parse(raw);ev=validEvent(parsed)?parsed:null}catch{ev=null}
 if(parsedEventCache.size>2500&&!parsedEventCache.has(k))parsedEventCache.delete(parsedEventCache.keys().next().value);
 parsedEventCache.set(k,{raw,ev});
 return ev;
}
function eventsSnapshotFor(role){
 const baseRaw=localStorage.getItem(STORE),prefix=STORE+':'+role+':',prev=roleEventsCache[role];
 let match=!!prev&&prev.baseRaw===baseRaw;
 const rawMap=new Map();
 for(let i=0;i<localStorage.length;i++){
  const k=localStorage.key(i);if(!k?.startsWith(prefix))continue;
  const raw=localStorage.getItem(k);
  rawMap.set(k,raw);
  if(match&&prev.rawMap.get(k)!==raw)match=false;
 }
 if(match&&rawMap.size===prev.rawMap.size)return prev;
 const baseObj=baseRaw?(()=>{try{return JSON.parse(baseRaw)}catch{return null}})():null;
 const map={...(baseObj?.[role]||{})};
 for(const [k,raw] of rawMap){const ev=readEventCached(k,raw);if(ev)map[ev.id]=ev}
 const configs=Object.values(map).filter(e=>e.kind==='raidConfig'&&validEvent(e));
 const snap={baseRaw,rawMap,map,configs,rev:++storeRev};
 roleEventsCache[role]=snap;profileCache[role]=null;roleConfigCache[role]=null;raidBalanceCache.clear();
 return snap;
}
function eventsFor(role){return ROLES.includes(role)?eventsSnapshotFor(role).map:{}}
function configUpdates(role){return ROLES.includes(role)?eventsSnapshotFor(role).configs:[]}
function defaultRoleConfigPatch(role){
 const def=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu,stage=recommendedAgeStage(role);
 return {...def,stage,level:stageToLegacyLevel(stage),questionTypes:defaultQuestionTypes(role,stage)};
}
function roleConfig(role){
 const settingsRaw=localStorage.getItem(SETTINGS),recStage=recommendedAgeStage(role);
 const snap=ROLES.includes(role)?eventsSnapshotFor(role):{rev:0,configs:[]};
 const hit=roleConfigCache[role];
 if(hit&&hit.settingsRaw===settingsRaw&&hit.rev===snap.rev&&hit.recStage===recStage)return hit.val;
 const rawCfg=read(SETTINGS,{}),def=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu;
 const d=rawCfg?.difficulty?.[role],t=rawCfg?.tuning?.[role],migrated=!!rawCfg?.v130TuningMigrated?.[role];
 const out={...def,stage:recStage,level:stageToLegacyLevel(recStage),questionTypes:defaultQuestionTypes(role,recStage),typeOverrides:{},raidBalance:{solo:{...RAID_BALANCE_DEFAULTS.solo},cooperative:{...RAID_BALANCE_DEFAULTS.cooperative}},raidStarBalance:{solo:{},cooperative:{}}};
 out.recommendedStage=recStage;out.hasExplicitStage=false;out.hasExplicitLevel=false;
 const latest={},ovLatest={},rbLatest={solo:{},cooperative:{}},rsLatest={solo:{},cooperative:{}};
 if(['mixed','life',...SUBJECT_KEYS].includes(d?.subject))out.subject=d.subject==='life'?'nature':d.subject;
 if(Number(d?.level)===2)out.level=2;else if(Number(d?.level)===1)out.level=1;
 if(Number.isFinite(Number(t?.counterScale))&&(migrated||Number(t.counterScale)!==1))out.counterScale=clampScale(t.counterScale,0.7,1.8,def.counterScale);
 if(Number.isFinite(Number(t?.attackScale))&&(migrated||Number(t.attackScale)!==1))out.attackScale=clampScale(t.attackScale,0.7,1.6,def.attackScale);
 if(Number.isFinite(Number(rawCfg?.ratios?.[role]?.handRatio)))out.handRatio=clampRatio(rawCfg.ratios[role].handRatio,def.handRatio);
 if(Number.isFinite(Number(rawCfg?.ratios?.[role]?.traceRatio)))out.traceRatio=clampRatio(rawCfg.ratios[role].traceRatio,def.traceRatio);
 const newer=(prev,e)=>!prev||e.at>prev.at||(e.at===prev.at&&e.id>prev.id);
 for(const e of configUpdates(role)){
  const isLegacy=!(Number(e.configVersion)>=130);
  for(const k of Object.keys(e.config)){
   if(isLegacy&&(k==='counterScale'||k==='attackScale')&&e.config[k]===1)continue;
   if(k==='typeOverrides'){
    for(const [rawTk,entry] of Object.entries(e.config.typeOverrides)){
     const tk=normalizeTypeKey(rawTk);if(!STUDY_TYPE_KEYS.has(tk))continue;
     ovLatest[tk]||={};out.typeOverrides[tk]||={};
     for(const [sk,sv] of Object.entries(entry)){
      if(newer(ovLatest[tk][sk],e)){ovLatest[tk][sk]=e;out.typeOverrides[tk][sk]=sv}
     }
    }
    continue;
   }
   if(k==='raidStarBalance'){
    for(const [mode,stars] of Object.entries(e.config.raidStarBalance)){
     for(const [star,entry] of Object.entries(stars)){
      rsLatest[mode][star]||={};out.raidStarBalance[mode][star]||={};
      for(const [field,value] of Object.entries(entry))if(newer(rsLatest[mode][star][field],e)){rsLatest[mode][star][field]=e;out.raidStarBalance[mode][star][field]=value}
     }
    }
    continue;
   }
   if(k==='raidBalance'){
    for(const [mode,entry] of Object.entries(e.config.raidBalance)){
     if(mode!=='solo'&&mode!=='cooperative')continue;
     for(const [sk,sv] of Object.entries(entry)){
      if(newer(rbLatest[mode][sk],e)){rbLatest[mode][sk]=e;out.raidBalance[mode][sk]=sv}
     }
    }
    continue;
   }
   if(newer(latest[k],e)){latest[k]=e;out[k]=k==='subject'&&e.config[k]==='life'?'nature':e.config[k]}
  }
 }
 out.hasExplicitStage=!!latest.stage;out.hasExplicitLevel=!!latest.level;
 if(out.hasExplicitStage&&!out.hasExplicitLevel)out.level=stageToLegacyLevel(out.stage);
 if(latest.questionTypes){
  const list=new Set(latest.questionTypes.config.questionTypes.map(normalizeTypeKey).filter(k=>STUDY_TYPE_KEYS.has(k)));
  const cv=Number(latest.questionTypes.configVersion)||0;
  const v131List=cv>=131,v134List=cv>=134;
  // Preserve pre-V134 explicit selections & migrate life:* aliases seamlessly; new types use defaultRange unless overridden.
  const defSet=new Set(defaultQuestionTypes(role,out.stage));
  const merged=[];
  for(const k of STUDY_TYPE_KEYS){
   const ov=out.typeOverrides[k]?.enabled;
   if(typeof ov==='boolean'){if(ov)merged.push(k);continue}
   if(list.has(k)){merged.push(k);continue}
   if(!v134List&&V134_NEW_TYPES.has(k)&&defSet.has(k)){merged.push(k);continue}
   if(!v131List&&!['math:count','math:compare','math:seq','math:calc','math:blank','math:mul','hangul:jamo','hangul:emoji','hangul:initial','hangul:word','hangul:easyWord','english:match','english:next','english:picture','english:word','english:wordChoice','english:easyWord','math:picture','math:clock','hangul:same','hangul:opposite','hangul:spelling','english:case','english:recognize','english:link','english:order','english:color','logic:pattern','logic:odd','logic:memory','logic:size','logic:match'].includes(k)&&defSet.has(k))merged.push(k);
  }
  out.questionTypes=merged;
 }else{
  const defSet=new Set(defaultQuestionTypes(role,out.stage));
  out.questionTypes=[...STUDY_TYPE_KEYS].filter(k=>{
   const ov=out.typeOverrides[k]?.enabled;
   return typeof ov==='boolean'?ov:defSet.has(k);
  });
 }
 if(!out.questionTypes.length)out.questionTypes=defaultQuestionTypes(role,out.stage);
 roleConfigCache[role]={settingsRaw,rev:snap.rev,recStage,val:out};
 return out;
}
function roleStage(role){return roleConfig(role).stage}
function roleDifficulty(role){const {subject,level}=roleConfig(role);return {subject,level}}
function roleTuning(role){const {counterScale,attackScale}=roleConfig(role);return {counterScale,attackScale}}
function effectiveTypeConfig(role,typeKey,cfg=roleConfig(role)){
 const nk=normalizeTypeKey(typeKey),spec=QUESTION_CATALOG[nk],ov=cfg.typeOverrides?.[nk]||{},def=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu;
 if(!spec)return null;
 const enabled=typeof ov.enabled==='boolean'?ov.enabled:cfg.questionTypes.includes(nk);
 const rawStage=isValidStage(ov.stage)?ov.stage:cfg.stage;
 const stage=clampStage(rawStage,spec.minStage,spec.maxStage);
 const weight=Number.isInteger(ov.weight)?Math.max(10,Math.min(300,ov.weight)):spec.defaultWeight;
 const handRatio=Number.isInteger(ov.handRatio)?clampRatio(ov.handRatio,def.handRatio):clampRatio(cfg.handRatio,def.handRatio);
 const traceRatio=Number.isInteger(ov.traceRatio)?clampRatio(ov.traceRatio,def.traceRatio):clampRatio(cfg.traceRatio,def.traceRatio);
 const inputMode=VALID_INPUT_MODES.has(ov.inputMode)?ov.inputMode:null;
 return {typeKey:nk,spec,enabled,stage,stageIsOverride:isValidStage(ov.stage),weight,handRatio,traceRatio,handIsOverride:Number.isInteger(ov.handRatio),traceIsOverride:Number.isInteger(ov.traceRatio),inputMode};
}
function effectiveRaidBalance(mode='cooperative',roles=ROLES){
 const m=mode==='solo'?'solo':'cooperative',list=(roles||[]).filter(r=>ROLES.includes(r));
 if(!list.length)return {...RAID_BALANCE_DEFAULTS[m]};
 const snaps=list.map(r=>[r,eventsSnapshotFor(r)]);
 const cacheKey=m+'|'+snaps.map(([r,s])=>r+':'+s.rev).join(',');
 if(raidBalanceCache.has(cacheKey))return {...raidBalanceCache.get(cacheKey)};
 const latest={};const out={...RAID_BALANCE_DEFAULTS[m]};
 const newer=(prev,e)=>!prev||e.at>prev.at||(e.at===prev.at&&e.id>prev.id);
 for(const [,snap] of snaps){
  for(const e of snap.configs){
   const entry=e.config?.raidBalance?.[m];if(!entry)continue;
   for(const [k,v] of Object.entries(entry)){
    if(RAID_BALANCE_LIMITS[k]&&newer(latest[k],e)){latest[k]=e;out[k]=v}
   }
  }
 }
 const res=cleanRaidBalanceMode(out);
 raidBalanceCache.set(cacheKey,res);
 return {...res};
}
function effectiveRaidStarBalance(mode='cooperative',stars=1,roles=ROLES){
 const m=mode==='solo'?'solo':'cooperative',star=RAID_STAR_IDS.includes(Number(stars))?Number(stars):1,list=(roles||[]).filter(r=>ROLES.includes(r));
 const snaps=list.map(r=>[r,eventsSnapshotFor(r)]),cacheKey='star|'+m+'|'+star+'|'+snaps.map(([r,s])=>r+':'+s.rev).join(',');
 if(raidBalanceCache.has(cacheKey))return {...raidBalanceCache.get(cacheKey)};
 const out={...RAID_BALANCE_DEFAULTS[m]},latest={};
 const newer=(prev,e)=>!prev||e.at>prev.at||(e.at===prev.at&&e.id>prev.id);
 for(const [,snap] of snaps)for(const e of snap.configs){
  const entry=e.config?.raidStarBalance?.[m]?.[star];if(!entry)continue;
  for(const [k,v] of Object.entries(entry))if(RAID_BALANCE_LIMITS[k]&&newer(latest[k],e)){latest[k]=e;out[k]=v}
 }
 const res=cleanRaidBalanceMode(out);raidBalanceCache.set(cacheKey,res);return {...res};
}
function raidGradeRule(boss,mode){
 if(boss?.secretRoom)return {hits:23,growth:.6,tempo:1,counterRef:0};
 return RAID_STAR_RULES[mode==='solo'?'solo':'cooperative'][perceivedBossStars(boss,mode)];
}
function battleRaidBalance(boss,mode,roles){
 const common=effectiveRaidBalance(mode,roles);
 if(boss?.secretRoom)return common;
 const grade=effectiveRaidStarBalance(mode,perceivedBossStars(boss,mode),roles),out={};
 for(const k of Object.keys(common)){
  const lim=RAID_BALANCE_LIMITS[k];
  // Bound the product of two sets of parent controls; both remain independent.
  out[k]=k==='catchBonus'?clampScale(common[k]+grade[k],lim.min,lim.max,0):clampScale(common[k]*grade[k],lim.min,lim.max,1);
 }
 return out;
}
function raidBattleTiming(boss,mode,roles,bal=battleRaidBalance(boss,mode,roles)){
 const scale=counterScaleFor(roles)*bal.counterScale*raidGradeRule(boss,mode).tempo;
 return {firstMs:Math.max(3500,Math.round(boss.first*scale)),intervalMs:Math.max(3500,Math.round(boss.interval*scale))};
}
function setRoleConfig(role,patch){
 if(!ROLES.includes(role)||!validConfigPatch(patch))throw Error('학습 설정을 확인해 주세요.');
 const at=configUpdates(role).reduce((n,e)=>Math.max(n,e.at+1),Date.now());
 const e=addEvent(role,'raidConfig',{at,config:patch,configVersion:APP_VERSION});
 if('counterScale' in patch||'attackScale' in patch){const s=read(SETTINGS,{});s.v130TuningMigrated={...s.v130TuningMigrated,[role]:true};saveSettings({...settings(),...s,v130TuningMigrated:s.v130TuningMigrated})}
 syncState[role]=validCode(codeText(settings().codes[role]))?'설정 저장 · 동기화 대기':'이 기기에 설정 저장 · 계정 연결 후 동기화';
 refreshSync();return e;
}
function enabledQuestionTypes(role,config=roleConfig(role)){
 const enabled=[...new Set((config.questionTypes||[]).map(normalizeTypeKey).filter(k=>STUDY_TYPE_KEYS.has(k)))];
 const all=enabled.length?enabled:defaultQuestionTypes(role,config.stage);
 const selected=config.subject==='life'?all.filter(k=>STUDY_TYPES[k][0]==='nature'||STUDY_TYPES[k][0]==='safety'):all.filter(k=>STUDY_TYPES[k][0]===config.subject);
 return config.subject==='mixed'||!selected.length?all:selected;
}
function counterScaleFor(roles){const list=(roles||[]).filter(r=>ROLES.includes(r));if(!list.length)return 1.4;return list.reduce((s,r)=>s+roleTuning(r).counterScale,0)/list.length}
function events(){return {dohu:eventsFor('dohu'),minhu:eventsFor('minhu')}}
function merge(role,incoming){if(!ROLES.includes(role))throw Error('잘못된 프로필');let wrote=false;for(const ev of incoming){if(!validEvent(ev))continue;const k=STORE+':'+role+':'+ev.id;if(localStorage.getItem(k)===null){localStorage.setItem(k,JSON.stringify(ev));wrote=true}}if(wrote)invalidateRoleCache(role)}
const STUDY_LOG='familyRaidStudyLogV1';
function validStudyStat(x){
 if(!x||typeof x!=='object')return false;
 const nk=normalizeTypeKey(x.k);if(!STUDY_TYPE_KEYS.has(nk))return false;
 const subjectOk=STUDY_TYPES[nk][0]===x.s||(x.s==='life'&&!!LEGACY_TYPE_ALIASES[x.k]);
 return subjectOk&&(x.l===1||x.l===2)&&(x.h===0||x.h===1||x.h===2)&&
 (x.st===undefined||x.st===null||isValidStage(x.st))&&
 (x.re===undefined||(Number.isSafeInteger(x.re)&&x.re>=0&&x.re<=2000))&&
 (x.eu===undefined||(Number.isSafeInteger(x.eu)&&x.eu>=0&&x.eu<=2000))&&
 Number.isSafeInteger(x.n)&&x.n>=1&&x.n<=500&&Number.isSafeInteger(x.ok)&&x.ok>=0&&x.ok<=x.n&&Number.isSafeInteger(x.sk)&&x.sk>=0&&x.ok+x.sk<=x.n&&Number.isSafeInteger(x.w)&&x.w>=0&&x.w<=2000&&Number.isSafeInteger(x.ms)&&x.ms>=0&&x.ms<=36000000&&Number.isSafeInteger(x.maxMs)&&x.maxMs>=0&&x.maxMs<=180000;
}
const AVATAR_OPTS={
 hair:[['spiky','뾰족 머리','⚡'],['bob','동글 머리','🍄'],['curly','곱슬 머리','☁'],['ponytail','묶은 머리','🎀'],['twin','양갈래','✨'],['wave','물결 머리','🌊']],
 hairColor:[['dark','까망','#242936'],['brown','갈색','#7b4b2a'],['gold','금발','#e7b63c'],['blue','파랑','#3c78d8'],['red','빨강','#d84a4a'],['mint','민트','#35b59c']],
 outfit:[['teal','바다 점퍼','#1d8f8b'],['amber','해님 점퍼','#e08a2d'],['crimson','불꽃 점퍼','#d94a42'],['cobalt','번개 점퍼','#3369c9'],['emerald','풀잎 점퍼','#2e9e5b'],['violet','환상 점퍼','#7c54c7']],
 hat:[['none','없음','🚫'],['cap','트레이너 모자','🧢'],['pikachu','전기 귀','⚡'],['crown','황금 왕관','👑'],['beanie','포근 비니','🧶'],['wizard','마법사 모자','🎩'],['ribbon','큰 리본','🎀'],['helmet','탐험 헬멧','⛑'],['star_crown','별빛 왕관','🌟'],['dragon_hood','드래곤 후드','🐉']],
 face:[['none','없음','🚫'],['goggles','탐험 고글','🥽'],['shades','선글라스','🕶'],['glasses','동글 안경','👓'],['blush','발그레 볼','🌸'],['star','별 스티커','⭐'],['hero_mask','히어로 마스크','🎭']],
 item:[['none','없음','🚫'],['ball','몬스터볼','🔴'],['scarf','히어로 머플러','🧣'],['cape','챔피언 망토','🦸'],['wings','천사 날개','🪽'],['wand','별빛 지팡이','🪄'],['shield','레이드 방패','🛡'],['backpack','모험 가방','🎒'],['trophy','황금 트로피','🏆'],['phoenix_wing','불새 날개','🔥']],
 effect:[['none','없음','🚫'],['sparkles','반짝별','✨'],['bolts','전기 스파크','⚡'],['flame','불꽃 오라','🔥'],['bubbles','물방울','💧'],['hearts','하트','💖'],['rainbow','무지개','🌈'],['aurora','오로라 빛','🌌'],['confetti','축하 꽃가루','🎉']],
 bg:[['sky','하늘빛','#245c7d','#122940'],['sunset','노을빛','#8c4d3e','#2b213b'],['forest','숲빛','#236954','#112d2d'],['galaxy','우주별','#433478','#131630'],['lightning','번개빛','#7c6725','#232539'],['sakura','벚꽃빛','#874667','#281d38'],['gold_castle','황금 성','#b5892e','#3b2a10']]
};
const CHEST_COSMETICS=[
 {key:'hat',val:'star_crown',label:'별빛 왕관',icon:'🌟'},
 {key:'hat',val:'dragon_hood',label:'드래곤 후드',icon:'🐉'},
 {key:'face',val:'hero_mask',label:'히어로 마스크',icon:'🎭'},
 {key:'item',val:'trophy',label:'황금 트로피',icon:'🏆'},
 {key:'item',val:'phoenix_wing',label:'불새 날개',icon:'🔥'},
 {key:'effect',val:'aurora',label:'오로라 빛',icon:'🌌'},
 {key:'effect',val:'confetti',label:'축하 꽃가루',icon:'🎉'},
 {key:'bg',val:'gold_castle',label:'황금 성',icon:'🏰'}
];
const CHEST_COSMETIC_SET=new Set(CHEST_COSMETICS.map(x=>x.key+':'+x.val));
const AVATAR_KEYS=Object.keys(AVATAR_OPTS);
const AVATAR_VALID=Object.fromEntries(AVATAR_KEYS.map(k=>[k,new Set(AVATAR_OPTS[k].map(x=>x[0]))]));
const DEFAULT_AVATAR={
 dohu:{hair:'spiky',hairColor:'dark',outfit:'teal',hat:'cap',face:'none',item:'ball',effect:'bolts',bg:'sky'},
 minhu:{hair:'bob',hairColor:'brown',outfit:'amber',hat:'beanie',face:'blush',item:'scarf',effect:'sparkles',bg:'sunset'}
};
function cleanAvatar(role,raw){const base=DEFAULT_AVATAR[role]||DEFAULT_AVATAR.dohu,out={...base};if(raw&&typeof raw==='object')for(const k of AVATAR_KEYS)if(AVATAR_VALID[k].has(raw[k]))out[k]=raw[k];return out}
function validAvatar(a){return !!a&&typeof a==='object'&&AVATAR_KEYS.every(k=>AVATAR_VALID[k].has(a[k]))}
function validMon(m){return m&&Number.isInteger(m.id)&&m.id>0&&m.id<=99999&&typeof m.name==='string'&&m.name.length<=80&&(m.id<=1025||Number.isInteger(m.baseId)&&m.baseId>=1&&m.baseId<=1025&&m.mega===true)&&(m.gmax===undefined||m.gmax===true&&m.id>1025)}
// mega is the legacy alternate-form marker used for old clients; gmax identifies the actual form.
function cleanMon(m){return {id:m.id,name: m.name,...(m.id>1025?{baseId:m.baseId,mega:true,...(m.gmax===true?{gmax:true}:{})}:{})}}
function validEvent(e){if(!e||typeof e.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(e.id)||!Number.isFinite(e.at))return false;
 if(e.kind==='import')return Array.isArray(e.items)&&e.items.length<=4096&&e.items.every(m=>validMon(m)&&['writing','silhouette'].includes(m.route)&&Number.isSafeInteger(m.count)&&m.count>0&&m.count<1000000);
 if(e.kind==='itemImport')return Number.isSafeInteger(e.writing)&&e.writing>=0&&e.writing<1000000&&Number.isSafeInteger(e.silhouette)&&e.silhouette>=0&&e.silhouette<1000000;
 if(e.kind==='itemSpend')return true;
 if(e.kind==='keySpend')return Number.isInteger(e.count)&&e.count>=1&&e.count<=10&&typeof e.roomId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(e.roomId);
 if(e.kind==='caught')return validMon(e.mon)&&['writing','silhouette','raid'].includes(e.route)&&Number.isSafeInteger(e.xp)&&e.xp>=0&&e.xp<=1000&&(e.special===undefined||typeof e.special==='boolean')&&(e.key===undefined||typeof e.key==='boolean');
 if(e.kind==='train')return Number.isInteger(e.monId)&&e.monId>0&&e.monId<=99999&&Number.isSafeInteger(e.xp)&&e.xp>0&&e.xp<=1000;
 if(e.kind==='win')return Number.isSafeInteger(e.xp)&&e.xp>0&&e.xp<=1000;
 if(e.kind==='evolve')return Number.isInteger(e.from)&&e.from>0&&validMon(e.mon)&&[2,4].includes(e.cost)&&['writing','silhouette'].includes(e.route);
 if(e.kind==='raidEvolve')return Number.isInteger(e.from)&&e.from>=1&&e.from<=1025&&validMon(e.mon)&&[2,4].includes(e.cost)&&e.mon.id!==e.from;
 if(e.kind==='upgrade')return Number.isInteger(e.monId)&&e.monId>0;
 if(e.kind==='awaken')return Number.isInteger(e.monId)&&e.monId>0&&e.monId<=99999;
 if(e.kind==='chestGrant')return Number.isInteger(e.level)&&e.level>=2&&e.level<=999&&typeof e.special==='boolean';
 if(e.kind==='chestOpen')return typeof e.chestId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(e.chestId)&&Number.isInteger(e.level)&&e.level>=2&&e.level<=999&&typeof e.special==='boolean'&&Number.isInteger(e.items)&&e.items>=0&&e.items<=20&&(e.cosmetic===null||e.cosmetic===undefined||(typeof e.cosmetic==='object'&&!!AVATAR_VALID[e.cosmetic.key]?.has(e.cosmetic.val)));
 if(e.kind==='avatar')return validAvatar(e.avatar);
 if(e.kind==='raidConfig')return Number.isSafeInteger(e.at)&&e.at>=0&&validConfigPatch(e.config);
 if(e.kind==='study')return ['solo','cooperative'].includes(e.mode)&&(e.v===undefined||(Number.isInteger(e.v)&&e.v>=100&&e.v<=9999))&&Array.isArray(e.stats)&&e.stats.length>=1&&e.stats.length<=128&&e.stats.every(validStudyStat);
 return false}
function addEvent(role,kind,fields,id=uid()){const at=fields?.at!==undefined?fields.at:(['upgrade','evolve','raidEvolve','awaken','train','chestOpen','keySpend'].includes(kind)?Object.values(eventsFor(role)).reduce((n,x)=>Math.max(n,x.at+1),Date.now()):Date.now());const e={id,at,kind,...fields};if(!validEvent(e))throw Error('저장할 기록이 올바르지 않아요.');merge(role,[e]);scheduleSync(role,kind==='raidConfig'?'config':'push');return e}
const SECRET_ROOM_KEY_COST=10,SECRET_KEY_DROP_GENERAL=0.25,SECRET_KEY_DROP_RAID=0.40;
function localDateKey(ts=Date.now()){const d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
const ROSTER_ROUTES=['raid','writing','silhouette','evolved'];
const totalOf=p=>ROSTER_ROUTES.reduce((n,r)=>n+(p[r]||0),0);
const normalOf=p=>Math.max(0,totalOf(p)-Math.min(totalOf(p),p.specialCount||0));
const monLevelOf=xp=>1+Math.floor((Number(xp)||0)/80);
function monVisualTier(level){const l=Number(level)||1;return l>=30?30:l>=20?20:l>=15?15:l>=10?10:l>=5?5:0}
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
function makeStudyAgg(){const empty=()=>({n:0,ok:0,sk:0,w:0,ms:0,maxMs:0,re:0,eu:0});return {totals:empty(),subjects:Object.fromEntries(SUBJECT_KEYS.map(s=>[s,empty()])),buckets:new Map(),byStage:new Map(),inputModes:{choice:empty(),hand:empty(),trace:empty()}}}
function addStatToAgg(agg,st){
 const add=(o,x)=>{o.n+=x.n;o.ok+=x.ok;o.sk+=x.sk;o.w+=x.w;o.ms+=x.ms;o.maxMs=Math.max(o.maxMs,x.maxMs);o.re+=(x.re||0);o.eu+=(x.eu||0)};
 const nk=normalizeTypeKey(st.k),ns=STUDY_TYPES[nk]?.[0]||st.s;
 const stKey=isValidStage(st.st)?st.st:null,bk=nk+'|'+(stKey||st.l)+'|'+st.h;let b=agg.buckets.get(bk);
 if(!b){b={s:ns,k:nk,label:STUDY_TYPES[nk]?.[1]||nk,l:st.l,st:stKey,h:st.h,n:0,ok:0,sk:0,w:0,ms:0,maxMs:0,re:0,eu:0};agg.buckets.set(bk,b)}
 add(b,st);if(agg.subjects[ns])add(agg.subjects[ns],st);add(agg.totals,st);
 const sKey=stKey||'기존 기록';let sb=agg.byStage.get(sKey);
 if(!sb){sb={stage:sKey,n:0,ok:0,sk:0,w:0,ms:0,maxMs:0,re:0,eu:0};agg.byStage.set(sKey,sb)}
 add(sb,st);
 const mk=st.h===2?'trace':st.h===1?'hand':'choice';add(agg.inputModes[mk],st);
}
function finalizeAgg(agg){return {totals:agg.totals,subjects:agg.subjects,buckets:[...agg.buckets.values()],byStage:[...agg.byStage.values()].sort((a,b)=>(isValidStage(a.stage)?stageIndex(a.stage):999)-(isValidStage(b.stage)?stageIndex(b.stage):999)),inputModes:agg.inputModes}}
function project(list,role='dohu'){
 const map=new Map(),allAgg=makeStudyAgg(),curAgg=makeStudyAgg(),byVer=new Map(),studyRecent=[],studyAllEvents=[];
 const chestsGranted=new Map(),chestsOpened=new Set(),unlockedCosmetics=new Set();
 let xp=0,oldXp=0,newXp=0,wins=0,items=0,keys=0,baseWriting=0,baseShadow=0,avatar=null,studySessions=0,soloSessions=0,coopSessions=0,unrecordedCount=0,lastPlayedAt=0;
 const ensure=m=>{if(!map.has(m.id))map.set(m.id,{...cleanMon(m),writing:0,silhouette:0,raid:0,evolved:0,power:0,monXp:0,specialCount:0,awakened:false});return map.get(m.id)};
 const sorted=Object.values(list||{}).filter(validEvent).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 for(const e of sorted){if(e.kind==='import')for(const m of e.items){const p=ensure(m);p[m.route]=Math.max(p[m.route],m.count)}
 if(e.kind==='itemImport'){baseWriting=Math.max(baseWriting,e.writing);baseShadow=Math.max(baseShadow,e.silhouette)}}
 items=baseWriting+baseShadow;
 for(const e of sorted){
  if(e.kind==='study'||e.kind==='win'||e.kind==='train'||(e.kind==='caught'&&e.route==='raid')){if(Number.isFinite(e.at)&&e.at>lastPlayedAt)lastPlayedAt=e.at}
  if(e.kind==='caught'){const p=ensure(e.mon);p[e.route]++;if(e.special===true)p.specialCount=(p.specialCount||0)+1;if(e.key===true)keys++;xp+=e.xp;if(e.xpVersion===2)newXp+=e.xp;else oldXp+=e.xp;if(e.reward===true)items++}else if(e.kind==='itemSpend'){items=Math.max(0,items-1)}else if(e.kind==='keySpend'){keys=Math.max(0,keys-e.count)}else if(e.kind==='win'){xp+=e.xp;if(e.xpVersion===2)newXp+=e.xp;else oldXp+=e.xp;wins++}else if(e.kind==='train'){const p=map.get(e.monId);if(p&&totalOf(p)>0)p.monXp+=e.xp}
 else if(e.kind==='evolve'){const p=map.get(e.from);if(p&&p[e.route]>=e.cost+1&&normalOf(p)>=e.cost){p[e.route]-=e.cost;const next=ensure(e.mon);next[e.route]++;next.monXp=Math.max(next.monXp,p.monXp)}}
 else if(e.kind==='raidEvolve'){const p=map.get(e.from);if(p&&totalOf(p)>=e.cost+1&&normalOf(p)>=e.cost){let left=e.cost;for(const route of ROSTER_ROUTES){const used=Math.min(left,p[route]);p[route]-=used;left-=used}const next=ensure(e.mon);next[e.via==='unified'?'evolved':'raid']++;next.monXp=Math.max(next.monXp,p.monXp)}}
 else if(e.kind==='upgrade'){const p=map.get(e.monId);if(p&&totalOf(p)>1&&normalOf(p)>=1){const route=ROSTER_ROUTES.find(k=>p[k]>0);p[route]--;p.power++}}
 else if(e.kind==='awaken'){const p=map.get(e.monId);if(p&&totalOf(p)>0&&monLevelOf(p.monXp)>=20&&!p.awakened&&normalOf(p)>=1){p.specialCount=(p.specialCount||0)+1;p.awakened=true}}
 else if(e.kind==='chestGrant'){if(!chestsGranted.has(e.id))chestsGranted.set(e.id,{id:e.id,level:e.level,special:!!e.special,at:e.at})}
 else if(e.kind==='chestOpen'){if(!chestsOpened.has(e.chestId)){chestsOpened.add(e.chestId);items+=e.items;if(e.cosmetic&&AVATAR_VALID[e.cosmetic.key]?.has(e.cosmetic.val))unlockedCosmetics.add(e.cosmetic.key+':'+e.cosmetic.val)}}
 else if(e.kind==='avatar'){avatar=cleanAvatar(role,e.avatar)}
 else if(e.kind==='study'){
  studySessions++;if(e.mode==='solo')soloSessions++;else coopSessions++;
  const vKey=Number.isInteger(e.v)?'V'+e.v:'미기록';
  if(!byVer.has(vKey))byVer.set(vKey,makeStudyAgg());
  const va=byVer.get(vKey),isCur=Number(e.v)===APP_VERSION;
  let sn=0,sok=0,ssk=0,sw=0,sms=0,sre=0,seu=0;
  for(const st of e.stats){
   addStatToAgg(allAgg,st);addStatToAgg(va,st);if(isCur)addStatToAgg(curAgg,st);
   if(!Number.isInteger(e.v))unrecordedCount+=st.n;
   sn+=st.n;sok+=st.ok;ssk+=st.sk;sw+=st.w;sms+=st.ms;sre+=(st.re||0);seu+=(st.eu||0);
  }
  studyRecent.push({id:e.id,at:e.at,mode:e.mode,v:e.v||null,n:sn,ok:sok,sk:ssk,w:sw,ms:sms,re:sre,eu:seu});
  studyAllEvents.push({id:e.id,at:e.at,mode:e.mode,v:e.v||null,stats:e.stats});
 }}
 const byTypeStage=new Map();
 for(let i=studyAllEvents.length-1;i>=0;i--){
  const ev=studyAllEvents[i];if(!(Number(ev.v)>=131))continue;
  const seenKeys=new Set();
  for(const x of ev.stats||[]){
   if(!isValidStage(x.st))continue;
   const nk=normalizeTypeKey(x.k),key=nk+'|'+x.st;
   let acc=byTypeStage.get(key);
   if(acc?.locked)continue;
   if(!acc){acc={valid:0,ok:0,sk:0,w:0,re:0,eu:0,ms:0,budgetMsSum:0,locked:false};byTypeStage.set(key,acc)}
   const spec=QUESTION_CATALOG[nk],budgets=spec?.speedBudgetSec||{choice:10,hand:16,trace:18};
   const v=Math.max(0,x.n-(x.sk||0)),mk=x.h===2?'trace':x.h===1?'hand':'choice';
   acc.valid+=v;acc.ok+=x.ok;acc.sk+=(x.sk||0);acc.w+=x.w;acc.re+=(x.re||0);acc.eu+=(x.eu||0);acc.ms+=x.ms;acc.budgetMsSum+=v*((budgets[mk]||12)*1000);
   seenKeys.add(key);
  }
  for(const key of seenKeys){const acc=byTypeStage.get(key);if(acc&&acc.valid>=20)acc.locked=true}
 }
 const r20Agg=makeStudyAgg(),r20Slice=studyAllEvents.slice(-20);
 for(const ev of r20Slice)for(const st of ev.stats)addStatToAgg(r20Agg,st);
 const byVersion={};for(const [k,a] of byVer)byVersion[k]=finalizeAgg(a);
 const study={sessions:studySessions,soloSessions,coopSessions,unrecordedCount,...finalizeAgg(allAgg),byVersion,byTypeStage,currentVersion:{sessions:studyAllEvents.filter(ev=>Number(ev.v)===APP_VERSION).length,...finalizeAgg(curAgg)},recent20:{sessions:r20Slice.length,...finalizeAgg(r20Agg)},recent:studyRecent.slice(-12),allEvents:studyAllEvents};
 const unopenedChests=[...chestsGranted.values()].filter(c=>!chestsOpened.has(c.id)).sort((a,b)=>a.level-b.level||a.id.localeCompare(b.id));
 return {xp,wins,items,keys,lastPlayedAt,...trainerProgress(oldXp,newXp),avatar:cleanAvatar(role,avatar),unopenedChests,openedChestCount:chestsOpened.size,unlockedCosmetics:[...unlockedCosmetics],study,roster:[...map.values()].filter(m=>totalOf(m)>0).map(m=>{const count=totalOf(m),specialCount=Math.min(count,m.specialCount||0),normalCount=Math.max(0,count-specialCount);return {...m,count,specialCount,normalCount,hasSpecial:specialCount>0,awakened:!!m.awakened,monLevel:monLevelOf(m.monXp)}}).sort((a,b)=>a.id-b.id)}
}
function lastPlayTimestamp(role){
 let best=profile(role).lastPlayedAt||0;
 const logs=readStudyLog(role);
 for(const row of logs){if(Number.isFinite(row?.at)&&row.at>best)best=row.at}
 return best;
}
function openTreasureChest(role,chestId){
 const p=profile(role),chest=p.unopenedChests.find(c=>c.id===chestId);
 if(!chest)return null;
 const unlocked=new Set(p.unlockedCosmetics),pool=CHEST_COSMETICS.filter(c=>!unlocked.has(c.key+':'+c.val));
 const cosmetic=pool.length?pick(pool):null;
 const bonusItems=chest.special?(cosmetic?3:5):(cosmetic?1:2);
 const openId='chestopen-'+chestId;
 try{
  addEvent(role,'chestOpen',{chestId,level:chest.level,special:!!chest.special,items:bonusItems,cosmetic:cosmetic?{key:cosmetic.key,val:cosmetic.val}:null},openId);
  sound('special');
  return {chestId,level:chest.level,special:!!chest.special,items:bonusItems,cosmetic};
 }catch(e){console.warn('Chest open failed',e);return null}
}
function profile(role){
 if(!ROLES.includes(role))return project({},role);
 const snap=eventsSnapshotFor(role),hit=profileCache[role];
 if(hit&&hit.rev===snap.rev)return hit.val;
 const val=project(snap.map,role);
 profileCache[role]={rev:snap.rev,val};
 return val;
}
function legacyItems(){const items=[];for(const route of ['writing','silhouette'])for(const m of getCatchCollection(route)){if(validMon(m)&&Number.isSafeInteger(m.count)&&m.count>0)items.push({...cleanMon(m),route,count:m.count})}return items}
function importedHere(role){const mark=settings().imported[role];return mark===true?Object.values(eventsFor(role)).some(e=>e.kind==='import'&&e.items.length):!!mark}
function importLegacy(role){const cfg=settings();if(importedHere(role))throw Error('이 기기에서 이미 가져왔어요.');const items=legacyItems();if(!items.length)throw Error('이 기기에 기존 포획 기록이 없어요. 포켓몬을 잡은 원래 기기에서 가져오기를 실행하세요.');
 const e=addEvent(role,'import',{items});cfg.imported[role]=e.id;saveSettings(cfg);return {species:new Set(items.map(m=>m.id)).size,total:items.reduce((n,m)=>n+m.count,0)}}
function importExisting(role){const cfg=settings();const other=ROLES.find(r=>r!==role);if(importedHere(other)&&!importedHere(role))throw Error('이 기기의 공용 기록은 이미 '+NAMES[other]+'에게 이전했어요. 원본은 기존 기록·백업에 남아 있어요.');let result={species:0,total:0};if(!importedHere(role)&&legacyItems().length)result=importLegacy(role);const now=settings();if(!now.itemImported?.[role]){const writing=getCatchItems('writing'),silhouette=getCatchItems('silhouette');if(writing||silhouette)addEvent(role,'itemImport',{writing,silhouette});now.itemImported={...now.itemImported,[role]:true};saveSettings(now)}return result}
function legacyPending(role){const cfg=settings();if(ROLES.some(r=>r!==role&&importedHere(r))&&!importedHere(role))return false;return (!importedHere(role)&&legacyItems().length>0)||(!cfg.itemImported?.[role]&&(getCatchItems('writing')>0||getCatchItems('silhouette')>0))}
function needsLegacyRecovery(role){const cfg=settings();return !cfg.accounts?.[role]||cfg.verifiedAccounts?.[role]!==cfg.accounts[role]||legacyPending(role)}
function offerLegacy(role){if(!ROLES.includes(role))return;const cfg=settings();if(ROLES.some(importedHere)||!legacyItems().length||cfg.legacyAsked?.[role])return;if(confirm('이 기기의 기존 포획 목록은 아이 구분 없이 저장되어 있어요. 보호자가 '+NAMES[role]+'의 기록임을 확인했다면 가져올까요?')){try{importExisting(role)}catch(e){alert(e.message)}}else{const now=settings();now.legacyAsked={...now.legacyAsked,[role]:true};saveSettings(now)}}
function collectionFor(role){return profile(role).roster}
function itemsFor(role){return profile(role).items}
function keysFor(role){return profile(role).keys||0}
function teamKeys(){return ROLES.reduce((s,r)=>s+keysFor(r),0)}
function spendTeamKeys(cost=SECRET_ROOM_KEY_COST,roomId=uid()){
 const have={dohu:keysFor('dohu'),minhu:keysFor('minhu')};
 if(have.dohu+have.minhu<cost)return null;
 let dSpend=Math.min(have.dohu,Math.ceil(cost/2)),mSpend=Math.min(have.minhu,cost-dSpend);
 if(dSpend+mSpend<cost)dSpend=Math.min(have.dohu,cost-mSpend);
 if(dSpend+mSpend<cost)mSpend=Math.min(have.minhu,cost-dSpend);
 if(dSpend+mSpend<cost)return null;
 try{
  if(dSpend>0)addEvent('dohu','keySpend',{count:dSpend,roomId},'keyspend-'+roomId+'-dohu');
  if(mSpend>0)addEvent('minhu','keySpend',{count:mSpend,roomId},'keyspend-'+roomId+'-minhu');
  return {roomId,dohu:dSpend,minhu:mSpend,total:dSpend+mSpend};
 }catch(e){console.warn('Key spend failed',e);return null}
}
function captureFor(role,id,name,route,reward=false,special=null,keyDrop=null){try{const isSpecial=typeof special==='boolean'?special:Math.random()<0.03,gotKey=typeof keyDrop==='boolean'?keyDrop:Math.random()<SECRET_KEY_DROP_GENERAL;addEvent(role,'caught',{mon:{id,name},route,xp:0,reward:!!reward,...(isSpecial?{special:true}:{}),...(gotKey?{key:true}:{})});return {saved:true,reward:!!reward,special:isSpecial,key:gotKey}}catch(e){console.warn(e);return {saved:false,reward:false,special:false,key:false}}}
function spendFor(role){if(itemsFor(role)<1)return false;try{const at=Object.values(eventsFor(role)).reduce((n,e)=>Math.max(n,e.at+1),Date.now());addEvent(role,'itemSpend',{at});return true}catch{return false}}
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
async function req(path,body,opts={}){const payload=JSON.stringify(body),init={method:'POST',headers:{'Content-Type':'application/json'},body:payload,signal:AbortSignal.timeout(15000)};if(opts.keepalive&&payload.length<=55000)init.keepalive=true;const r=await fetch(URL+'/v2/raid/'+path,init);if(r.status===404)throw Error('레이드 서버 업데이트 필요');if(!r.ok){const e=Error('서버 오류 '+r.status);e.status=r.status;throw e}return r.json()}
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
 const pushOnly=mode==='pushOnly';
 const assertConnection=()=>{if(codeText(settings().codes[role])!==code)throw Error('계정 연결이 변경되었어요.')};
 try{
  const {lookup,key}=await credentials(code);assertConnection();meta=readSyncMeta(role,lookup);
  const now=Date.now(),auto=mode!=='full';
  if(auto&&now<meta.retryUntil)return false;
  if(pushOnly&&!meta.initialized)return false;
  // The very first scan must reconcile V125 and older local data before
  // uploading it. Later writes are sent directly without any KV list/read.
  full=!pushOnly&&(!auto||!meta.initialized||now>=meta.nextPull);syncModes[role]=full?'full':'push';if(full)syncFullRuns[role]=(syncFullRuns[role]||0)+1;
  const acked=new Set(meta.acked);
  let local=Object.values(eventsFor(role)).filter(e=>!acked.has(e.id));
  if(!full&&!local.length){
   if(!pushOnly&&syncState[role]==='연결 안 됨'){syncState[role]='연결됨 · 다음 자동 조회 대기';refreshSync()}
   return true
  }
  syncState[role]=full?'동기화 중…':'새 기록 저장 중…';refreshSync();
  if(full){
   let cursor='';const before=eventsFor(role);
   do{
    assertConnection();const r=await req('pull',{key:lookup,cursor});assertConnection();
    if(!Array.isArray(r.events))throw Error('서버 응답을 확인해 주세요.');
    for(const envelope of r.events){const val=await unseal(envelope,key);if(val){assertConnection();if(!before[val.id])changed=true;merge(role,[val]);acked.add(val.id)}else unreadable++}
    cursor=r.cursor||'';if(++pages>100)throw Error('기록이 많아요. 다시 동기화하세요.')
   }while(cursor);
   meta.initialized=true;meta.lastPull=Date.now();meta.lastPages=pages;meta.nextPull=meta.lastPull+nextPullDelay(pages);
   meta.acked=[...acked];saveSyncMeta(role,meta);
   local=Object.values(eventsFor(role)).filter(e=>!acked.has(e.id))
  }
  let sent=0;
  for(let i=0;i<local.length;){
   const batch=[];let bytes=0;
   while(i<local.length&&batch.length<8){const e=await seal(local[i],key),n=e.data.length+180;if(batch.length&&bytes+n>(pushOnly?45000:480000))break;batch.push(e);bytes+=n;i++}
   assertConnection();await req('push',{key:lookup,events:batch},{keepalive:pushOnly});assertConnection();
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
  refreshSync();if(changed&&root&&!battle&&!busy){const c=root.querySelector('.raidUnifiedList');if(c&&!root.querySelector('[data-split-pane]'))renderCollection(c.dataset.collectionRole);else if(parentUnlocked&&root.querySelector('[data-study-current="'+role+'"]'))renderStudyStats(role);else if(root.querySelector('[data-split-pane="'+role+'"]'))renderSplitPane(role);else if(root.querySelector('.raidRaidLobby')&&!root.querySelector('.raidAccountForm'))renderLobby()}
 }
 })();syncBusy[role]=task;task.finally(()=>{if(syncBusy[role]===task){delete syncBusy[role];delete syncModes[role];if(syncAgain[role]){delete syncAgain[role];scheduleSync(role,'push')}}});return task
}
function flushUnsentOnHide(){for(const role of autoSyncRoles()){if(settings().codes[role])sync(role,'pushOnly')}}
function scheduleSync(role,reason='auto'){
 if(!ROLES.includes(role)||!settings().codes[role])return;
 clearTimeout(syncTimers[role]);syncTimers[role]=setTimeout(()=>{delete syncTimers[role];return sync(role,'auto')},reason==='push'?PUSH_DELAY_MS:600)
}
function studySummaryText(role,p=profile(role)){const st=p.study.totals,cfg=roleConfig(role),summary=st.n?('누적 '+st.n+'문제 · 정답률 '+Math.round(st.ok*100/st.n)+'% · 평균 '+(st.ms/st.n/1000).toFixed(1)+'초 · 오답 '+st.w+'회'):'아직 레이드 풀이 기록이 없어요.';return summary+' · 단계 '+cfg.stage+' · 반격 '+Math.round(cfg.counterScale*100)+'% · 공격 '+Math.round(cfg.attackScale*100)+'%'}
function refreshSync(){if(!root)return;for(const role of ROLES){const el=root.querySelector('[data-raid-sync="'+role+'"]');if(el)el.textContent=syncState[role];const recovery=root.querySelector('[data-legacy-recovery="'+role+'"]');if(recovery)recovery.hidden=!needsLegacyRecovery(role);const owned=root.querySelector('[data-parent-owned="'+role+'"]'),study=root.querySelector('[data-parent-study="'+role+'"]'),lastPlay=root.querySelector('[data-parent-last-play="'+role+'"]');if(lastPlay)lastPlay.textContent=NAMES[role]+' · '+formatKstDateTime(lastPlayTimestamp(role));if(owned||study){const p=profile(role);if(owned)owned.textContent='보유 '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리';if(study)study.textContent=studySummaryText(role,p)}
 const subject=root.querySelector('[data-config-subject="'+role+'"]'),stageSel=root.querySelector('[data-config-stage="'+role+'"]'),level=root.querySelector('[data-config-level="'+role+'"]');
 const handSel=root.querySelector('[data-config-hand="'+role+'"]'),traceSel=root.querySelector('[data-config-trace="'+role+'"]'),cSel=root.querySelector('[data-config-counter="'+role+'"]'),aSel=root.querySelector('[data-config-attack="'+role+'"]');
 if(subject||stageSel||level||handSel||traceSel||cSel||aSel){const cfg=roleConfig(role);if(subject)subject.value=cfg.subject;if(stageSel)stageSel.value=cfg.stage;if(level)level.value=String(cfg.level);if(handSel)handSel.value=String(cfg.handRatio);if(traceSel)traceSel.value=String(cfg.traceRatio);if(cSel)cSel.value=String(cfg.counterScale);if(aSel)aSel.value=String(cfg.attackScale);
  for(const ck of root.querySelectorAll?.('[data-type-role="'+role+'"]')||[]){const tk=ck.dataset.questionType,eff=effectiveTypeConfig(role,tk,cfg);if(eff)ck.checked=eff.enabled}
  for(const sel of root.querySelectorAll?.('[data-type-stage="'+role+'"]')||[]){const tk=sel.dataset.questionType,ov=cfg.typeOverrides?.[tk];sel.value=isValidStage(ov?.stage)?ov.stage:''}
  for(const badge of root.querySelectorAll?.('[data-type-applied="'+role+'"]')||[]){const tk=badge.dataset.questionType,eff=effectiveTypeConfig(role,tk,cfg);if(eff)badge.textContent='적용 '+eff.stage+(eff.stageIsOverride?' (개별)':' (전체)')}
  for(const sel of root.querySelectorAll?.('[data-type-weight="'+role+'"]')||[]){const tk=sel.dataset.questionType,eff=effectiveTypeConfig(role,tk,cfg);if(eff)sel.value=String(eff.weight)}
  for(const sel of root.querySelectorAll?.('[data-type-input-mode="'+role+'"]')||[]){const tk=sel.dataset.questionType,eff=effectiveTypeConfig(role,tk,cfg);if(eff)sel.value=eff.inputMode||''}
 }}
 for(const mode of ['solo','cooperative']){
 const roles=activeRole()?[activeRole()]:ROLES,common=effectiveRaidBalance(mode,roles),grades={};
 for(const el of root.querySelectorAll?.('[data-raid-balance-mode="'+mode+'"]')||[]){
  const star=Number(el.dataset.raidBalanceStar),fk=el.dataset.raidBalanceField;
  const bal=star?(grades[star]||=effectiveRaidStarBalance(mode,star,roles)):common;
  if(fk&&fk in bal)el.value=String(bal[fk]);
 }
}
}
window.addEventListener('online',()=>autoSyncRoles().forEach(scheduleSync));window.addEventListener('storage',e=>{if(e.key?.startsWith(STORE))refreshSync()});
setInterval(()=>{if(!document.hidden)autoSyncRoles().forEach(r=>sync(r,'auto'))},AUTO_TICK_MS);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushUnsentOnHide();else autoSyncRoles().forEach(scheduleSync)});
window.addEventListener('pagehide',flushUnsentOnHide);
window.addEventListener('focus',()=>autoSyncRoles().forEach(scheduleSync));
setTimeout(()=>autoSyncRoles().forEach(scheduleSync),1000);

const failedArtUrls=new Set(),SPRITE_BASE='https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
function art(m,opts={}){
 const el=$r('img','raidArt');el.alt=m.name;el.draggable=false;el.decoding='async';if(opts.lazy!==false)el.loading='lazy';
 const primary=catchImage(m.id),isOfficial=typeof primary==='string'&&primary.includes('/sprites/pokemon/other/official-artwork/');
 const thumbUrl=SPRITE_BASE+m.id+'.png';
 const first=opts.thumb&&isOfficial?thumbUrl:primary;
 const fallback=opts.thumb&&isOfficial?primary:thumbUrl;
 if(failedArtUrls.has(first)){
  if(!failedArtUrls.has(fallback))el.src=fallback;
  return el;
 }
 el.onerror=()=>{
  failedArtUrls.add(first);
  if(failedArtUrls.has(fallback)){el.onerror=null;el.removeAttribute('src');return}
  el.onerror=()=>{failedArtUrls.add(fallback);el.onerror=null;el.removeAttribute('src')};
  el.src=fallback;
 };
 el.src=first;
 return el;
}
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
const WORD_CHOICE_SETS=[
 ['🚗','car',['cup','cat'],'자동차'],['🐱','cat',['car','cap'],'고양이'],['🐶','dog',['dig','dot'],'강아지'],
 ['🐟','fish',['dish','wish'],'물고기'],['✏️','pen',['pan','pin'],'펜'],['🎩','hat',['hot','hit'],'모자'],
 ['☀️','sun',['run','fun'],'해'],['🚌','bus',['bug','bun'],'버스'],['🛏️','bed',['bad','bet'],'침대'],
 ['📖','book',['look','cook'],'책'],['🎒','bag',['big','bug'],'가방'],['📦','box',['fox','six'],'상자'],
 ['🦊','fox',['box','fix'],'여우'],['🐷','pig',['big','dig'],'돼지'],['🥛','milk',['silk','mill'],'우유'],
 ['🎂','cake',['lake','make'],'케이크'],['🐻','bear',['pear','dear'],'곰'],['🍐','pear',['bear','wear'],'배'],
 ['⭐','star',['stir','scar'],'별'],['🌙','moon',['soon','noon'],'달']
];
const EASY_ENGLISH_WORDS=[
 ['🐱','cat','고양이'],['🐶','dog','강아지'],['🚗','car','자동차'],['☀️','sun','해'],['✏️','pen','펜'],
 ['🚌','bus','버스'],['🎩','hat','모자'],['☕','cup','컵'],['🎒','bag','가방'],['📦','box','상자'],
 ['🐷','pig','돼지'],['🛏️','bed','침대'],['🗺️','map','지도'],['🦊','fox','여우'],['🐮','cow','소'],
 ['🥚','egg','달걀'],['🟥','red','빨강']
];
const EASY_HANGUL_WORDS=[
 ['🍎','사과','과일'],['🌳','나무','자연'],['🎩','모자','물건'],['🥛','우유','음식'],['🌊','바다','자연'],
 ['☁️','구름','자연'],['🐰','토끼','동물'],['🥒','오이','채소'],['🥩','고기','음식'],['🚂','기차','탈것'],
 ['👖','바지','옷'],['👞','구두','신발'],['👶','아기','사람'],['🦛','하마','동물'],['🎒','가방','물건'],
 ['🦋','나비','동물'],['🦆','오리','동물'],['🦁','사자','동물'],['🦊','여우','동물'],['🍇','포도','과일'],
 ['🍉','수박','과일'],['☂️','우산','물건'],['🪑','의자','물건'],['🧼','비누','물건'],['🧀','치즈','음식'],
 ['🚌','버스','탈것']
];
const EASY_HANGUL_SET=new Set(EASY_HANGUL_WORDS.map(x=>x[1]));
function buildClockSvg(hour,minute=0){
 const h=((Number(hour)||12)%12),m=Math.max(0,Math.min(59,Number(minute)||0));
 const hAng=((h+m/60)*30-90)*Math.PI/180,hx=70+Math.cos(hAng)*30,hy=70+Math.sin(hAng)*30;
 const mEnd=m===0?{x:'70',y:'20'}:(()=>{const ma=(m*6-90)*Math.PI/180;return {x:(70+Math.cos(ma)*48).toFixed(1),y:(70+Math.sin(ma)*48).toFixed(1)}})();
 let ticks='';for(let i=1;i<=12;i++){const a=(i*30-90)*Math.PI/180,tx=70+Math.cos(a)*51,ty=70+Math.sin(a)*51;ticks+='<text x="'+tx.toFixed(1)+'" y="'+(ty+4.5).toFixed(1)+'" text-anchor="middle" font-size="13" font-weight="800" fill="#1b3042">'+i+'</text>'}
 const aria=m===0?'아날로그 정각 시계':'아날로그 시계';
 return '<svg class="raidClockSvg" viewBox="0 0 140 140" role="img" aria-label="'+aria+'"><circle cx="70" cy="70" r="64" fill="#fffdf7" stroke="#2c7a7b" stroke-width="5"/>'+ticks+'<line x1="70" y1="70" x2="'+mEnd.x+'" y2="'+mEnd.y+'" stroke="#2563eb" stroke-width="4" stroke-linecap="round"/><line x1="70" y1="70" x2="'+hx.toFixed(1)+'" y2="'+hy.toFixed(1)+'" stroke="#dc2626" stroke-width="6.5" stroke-linecap="round"/><circle cx="70" cy="70" r="5" fill="#1b3042"/></svg>';
}
function buildMeasureSvg(cfg){
 if(cfg.kind==='ruler'){
  const len=cfg.len,max=cfg.max||10,step=180/max,x0=18,barW=len*step;
  let marks='';for(let i=0;i<=max;i++){const x=x0+i*step;marks+='<line x1="'+x.toFixed(1)+'" y1="54" x2="'+x.toFixed(1)+'" y2="'+(i%5===0?72:66)+'" stroke="#334155" stroke-width="'+(i%5===0?2:1.2)+'"/><text x="'+x.toFixed(1)+'" y="86" text-anchor="middle" font-size="10" font-weight="700" fill="#1e293b">'+i+'</text>'}
  return '<svg class="raidCueSvg" viewBox="0 0 220 96" role="img" aria-label="길이 눈금자"><rect x="'+x0+'" y="22" width="'+barW.toFixed(1)+'" height="20" rx="6" fill="'+(cfg.color||'#0ea5e9')+'" stroke="#0369a1" stroke-width="2"/><line x1="'+x0+'" y1="54" x2="'+(x0+max*step)+'" y2="54" stroke="#334155" stroke-width="2.5"/>'+marks+'</svg>';
 }
 if(cfg.kind==='balance'){
  const leftHeavy=!!cfg.leftHeavy,tilt=leftHeavy?-10:10;
  return '<svg class="raidCueSvg" viewBox="0 0 220 100" role="img" aria-label="양팔 저울"><polygon points="100,90 120,90 110,60" fill="#64748b"/><g transform="rotate('+tilt+' 110 56)"><rect x="34" y="52" width="152" height="8" rx="4" fill="#334155"/><text x="58" y="42" text-anchor="middle" font-size="24">'+cfg.left+'</text><text x="162" y="42" text-anchor="middle" font-size="24">'+cfg.right+'</text></g><circle cx="110" cy="56" r="5" fill="#0f172a"/></svg>';
 }
 const bars=cfg.bars||[],maxV=Math.max(1,...bars.map(b=>b.v));
 const rows=bars.map((b,i)=>{const y=12+i*24,w=Math.round((b.v/maxV)*145);return '<text x="14" y="'+(y+14)+'" font-size="13" font-weight="800" fill="#0f172a">'+b.label+'</text><rect x="38" y="'+y+'" width="'+w+'" height="17" rx="5" fill="'+b.color+'" stroke="#1e293b" stroke-width="1.2"/>'+(cfg.showVal?'<text x="'+(44+w)+'" y="'+(y+13)+'" font-size="11" font-weight="800" fill="#334155">'+b.v+'cm</text>':'')}).join('');
 return '<svg class="raidCueSvg" viewBox="0 0 225 '+(14+bars.length*24)+'" role="img" aria-label="길이 비교 막대">'+rows+'</svg>';
}
function buildSizeOrderSvg(items){
 const n=items.length,w=Math.max(210,n*56),gap=w/n;
 const shapes=items.map((it,i)=>{const cx=gap*i+gap/2,r=it.r,fill=it.color;return '<circle cx="'+cx.toFixed(1)+'" cy="42" r="'+r+'" fill="'+fill+'" stroke="#1e293b" stroke-width="2"/><text x="'+cx.toFixed(1)+'" y="84" text-anchor="middle" font-size="13" font-weight="800" fill="#0f172a">'+it.label+'</text>'}).join('');
 return '<svg class="raidCueSvg" viewBox="0 0 '+w+' 96" role="img" aria-label="크기 비교 도형">'+shapes+'</svg>';
}
function buildGridSvg(cols,rows,cells){
 const s=38,pad=12,w=cols*s+pad*2,h=rows*s+pad*2;
 let out='';
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  const x=pad+c*s,y=pad+r*s,val=cells?.[r+','+c]||'';
  out+='<rect x="'+x+'" y="'+y+'" width="'+s+'" height="'+s+'" rx="6" fill="'+(val==='★'?'#fef08a':val?'#e0f2fe':'#fffdf7')+'" stroke="#64748b" stroke-width="1.6"/>';
  if(val)out+='<text x="'+(x+s/2)+'" y="'+(y+s/2+7)+'" text-anchor="middle" font-size="19" font-weight="800" fill="#0f172a">'+val+'</text>';
 }
 return '<svg class="raidCueSvg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="위치 격자">'+out+'</svg>';
}
function buildSpatialSvg(cfg){
 if(cfg.kind==='cubes'){
  const drawCube=(x,y,col='#60a5fa')=>'<polygon points="'+x+','+y+' '+(x+16)+','+(y-8)+' '+(x+32)+','+y+' '+(x+16)+','+(y+8)+'" fill="#bfdbfe" stroke="#1e3a8a" stroke-width="1.2"/><polygon points="'+x+','+y+' '+(x+16)+','+(y+8)+' '+(x+16)+','+(y+24)+' '+x+','+(y+16)+'" fill="'+col+'" stroke="#1e3a8a" stroke-width="1.2"/><polygon points="'+(x+16)+','+(y+8)+' '+(x+32)+','+y+' '+(x+32)+','+(y+16)+' '+(x+16)+','+(y+24)+'" fill="#2563eb" stroke="#1e3a8a" stroke-width="1.2"/>';
  const bodies=(cfg.blocks||[]).map(([bx,by,bz])=>drawCube(70+bx*18-by*14,58-bz*16+bx*6+by*7)).join('');
  return '<svg class="raidCueSvg" viewBox="0 0 210 108" role="img" aria-label="쌓기나무">'+bodies+'</svg>';
 }
 if(cfg.kind==='traffic'){
  const active=cfg.light||'red';
  return '<svg class="raidCueSvg" viewBox="0 0 180 68" role="img" aria-label="신호등"><rect x="20" y="8" width="140" height="52" rx="16" fill="#1e293b" stroke="#475569" stroke-width="3"/><circle cx="52" cy="34" r="16" fill="'+(active==='red'?'#ef4444':'#451a1a')+'" stroke="'+(active==='red'?'#fca5a5':'#334155')+'" stroke-width="2"/><circle cx="90" cy="34" r="16" fill="'+(active==='yellow'?'#facc15':'#42380c')+'" stroke="'+(active==='yellow'?'#fef08a':'#334155')+'" stroke-width="2"/><circle cx="128" cy="34" r="16" fill="'+(active==='green'?'#22c55e':'#103b22')+'" stroke="'+(active==='green'?'#86efac':'#334155')+'" stroke-width="2"/></svg>';
 }
 const glyph=(type,cx,cy,rot,col)=>{
  const g=type==='arrow'?'<path d="M-12,5 L-12,-5 L2,-5 L2,-12 L14,0 L2,12 L2,5 Z" fill="'+col+'" stroke="#0f172a" stroke-width="1.5"/>':
   type==='L'?'<path d="M-10,-12 L-2,-12 L-2,4 L10,4 L10,12 L-10,12 Z" fill="'+col+'" stroke="#0f172a" stroke-width="1.5"/>':
   '<path d="M-12,-10 L10,-10 L10,-2 L2,-2 L2,12 L-6,12 L-6,-2 L-12,-2 Z" fill="'+col+'" stroke="#0f172a" stroke-width="1.5"/>';
  return '<g transform="translate('+cx+','+cy+') rotate('+rot+')">'+g+'</g>';
 };
 if(cfg.kind==='single'){
  return '<svg class="raidCueSvg" viewBox="0 0 120 72" role="img" aria-label="도형 회전">'+glyph(cfg.shape||'arrow',60,36,cfg.rot||0,cfg.color||'#38bdf8')+'</svg>';
 }
 const items=cfg.items||[],w=Math.max(210,items.length*56),gap=w/items.length;
 const out=items.map((it,i)=>{const cx=gap*i+gap/2;return '<rect x="'+(cx-22)+'" y="8" width="44" height="44" rx="8" fill="#f8fafc" stroke="#94a3b8" stroke-width="1.5"/>'+glyph(it.shape||'arrow',cx,30,it.rot||0,it.color||'#0ea5e9')+'<text x="'+cx+'" y="70" text-anchor="middle" font-size="13" font-weight="800" fill="#0f172a">'+it.label+'</text>'}).join('');
 return '<svg class="raidCueSvg" viewBox="0 0 '+w+' 78" role="img" aria-label="도형 방향 비교">'+out+'</svg>';
}
// V131 curated unambiguous pools (>=12 entries per new type for skip stability & progression)
const MATH_WORD_PROBLEMS=[
 {min:0,tpl:()=>['🍎',3,2,'+','사과가 3개 있었어요. 2개 더 받으면 모두 몇 개일까요?']},
 {min:0,tpl:()=>['🍓',2,3,'+','딸기 2개와 3개를 합하면 몇 개일까요?']},
 {min:0,tpl:()=>['🍪',5,2,'-','과자 5개 중 2개를 먹었어요. 몇 개 남았을까요?']},
 {min:0,tpl:()=>['🎈',4,1,'-','풍선 4개 중 1개가 날아갔어요. 몇 개 남았을까요?']},
 {min:1,tpl:()=>['🍎',5,4,'+','사과 5개에 4개를 더 놓았어요. 모두 몇 개일까요?']},
 {min:1,tpl:()=>['🚗',6,3,'+','주차장에 차 6대가 있어요. 3대가 더 오면 몇 대일까요?']},
 {min:1,tpl:()=>['🍬',9,4,'-','사탕 9개 중 4개를 동생에게 줬어요. 몇 개 남았을까요?']},
 {min:1,tpl:()=>['🦆',8,3,'-','연못에 오리 8마리 중 3마리가 갔어요. 몇 마리 남았을까요?']},
 {min:1,tpl:()=>['⭐',7,2,'+','별 스티커 7개에 2개를 더 모았어요. 모두 몇 개일까요?']},
 {min:1,tpl:()=>['📚',10,5,'-','책 10권 중 5권을 읽었어요. 남은 책은 몇 권일까요?']},
 {min:1,tpl:()=>['🍌',4,6,'+','바나나 4개와 6개를 바구니에 담았어요. 몇 개일까요?']},
 {min:1,tpl:()=>['🧁',7,4,'-','컵케이크 7개 중 4개를 먹었어요. 몇 개 남았을까요?']},
 {min:2,tpl:()=>['🚌',9,6,'+','버스에 9명이 타고 있었어요. 6명이 더 타면 몇 명일까요?']},
 {min:2,tpl:()=>['🍇',15,7,'-','포도 15알 중 7알을 먹었어요. 몇 알 남았을까요?']},
 {min:2,tpl:()=>['⚽',8,5,'+','공이 상자에 8개, 밖에 5개 있어요. 모두 몇 개일까요?']},
 {min:2,tpl:()=>['🐟',14,6,'-','물고기 14마리 중 6마리가 다른 곳으로 갔어요. 몇 마리 남았을까요?']}
];
const MATH_DAYS=['월요일','화요일','수요일','목요일','금요일','토요일','일요일'];
const HANGUL_COMBINE_BASIC=[
 ['ㄱ','ㅏ','가'],['ㄴ','ㅏ','나'],['ㄷ','ㅏ','다'],['ㄹ','ㅏ','라'],['ㅁ','ㅏ','마'],['ㅂ','ㅏ','바'],['ㅅ','ㅏ','사'],['ㅇ','ㅏ','아'],
 ['ㅈ','ㅏ','자'],['ㅊ','ㅏ','차'],['ㅋ','ㅏ','카'],['ㅌ','ㅏ','타'],['ㅍ','ㅏ','파'],['ㅎ','ㅏ','하'],
 ['ㄱ','ㅗ','고'],['ㄴ','ㅗ','노'],['ㄷ','ㅜ','두'],['ㅁ','ㅗ','모'],['ㅂ','ㅓ','버'],['ㅅ','ㅗ','소'],['ㅇ','ㅜ','우'],['ㅈ','ㅜ','주']
];
const HANGUL_COMBINE_BATCHIM=[
 ['ㄱ','ㅏ','ㅁ','감'],['ㄴ','ㅏ','ㅁ','남'],['ㄷ','ㅏ','ㄹ','달'],['ㅁ','ㅜ','ㄹ','물'],['ㅂ','ㅏ','ㅂ','밥'],['ㅅ','ㅏ','ㄴ','산'],
 ['ㅇ','ㅗ','ㅅ','옷'],['ㅈ','ㅣ','ㅂ','집'],['ㄱ','ㅗ','ㅇ','공'],['ㅂ','ㅕ','ㄹ','별'],['ㅅ','ㅗ','ㄴ','손'],['ㄴ','ㅜ','ㄴ','눈'],
 ['ㅊ','ㅐ','ㄱ','책'],['ㄲ','ㅗ','ㅊ','꽃']
];
const HANGUL_BATCHIM_ITEMS=[
 ['🍉','수박',1,'ㅂ','ㅏ','ㄱ'],['🌙','달',0,'ㄷ','ㅏ','ㄹ'],['🐻','곰',0,'ㄱ','ㅗ','ㅁ'],['⛰️','산',0,'ㅅ','ㅏ','ㄴ'],
 ['🌸','꽃',0,'ㄲ','ㅗ','ㅊ'],['🍚','밥',0,'ㅂ','ㅏ','ㅂ'],['⚽','공',0,'ㄱ','ㅗ','ㅇ'],['☕','컵',0,'ㅋ','ㅓ','ㅂ'],
 ['🏠','집',0,'ㅈ','ㅣ','ㅂ'],['👀','눈',0,'ㄴ','ㅜ','ㄴ'],['✋','손',0,'ㅅ','ㅗ','ㄴ'],['⭐','별',0,'ㅂ','ㅕ','ㄹ'],
 ['🌊','강',0,'ㄱ','ㅏ','ㅇ'],['👕','옷',0,'ㅇ','ㅗ','ㅅ'],['🚪','문',0,'ㅁ','ㅜ','ㄴ'],['📖','책',0,'ㅊ','ㅐ','ㄱ']
];
const HANGUL_SPELLING_ITEMS=[
 ['사과','사꽈','사과아'],['나무','나므','나무우'],['강아지','강아쥐','강아찌'],['바다','바따','바다아'],['토끼','토기','도끼'],
 ['연필','연필ㄹ','연피ㄹ'],['우유','우유ㅜ','오유'],['학교','학꾜','학교오'],['친구','진구','칭구'],['버스','버쓰','퍼스'],
 ['구름','구롬','구름ㅁ'],['자동차','짜동차','자둥차'],['김밥','김빱','기밥'],['수박','수빡','수바ㄱ'],['딸기','달기','따기'],['나비','나삐','라비']
];
const HANGUL_OPPOSITE_ITEMS=[
 ['크다','작다',0],['높다','낮다',0],['길다','짧다',0],['많다','적다',0],['뜨겁다','차갑다',0],['빠르다','느리다',0],
 ['밝다','어둡다',0],['위','아래',0],['앞','뒤',0],['열다','닫다',0],['켜다','끄다',0],['무겁다','가볍다',0],
 ['쉽다','어렵다',1],['가깝다','멀다',1],['시작','끝',1],['기쁘다','슬프다',1],['두껍다','얇다',1],['넓다','좁다',1]
];
const HANGUL_SENTENCE_ITEMS=[
 ['🌧️','하늘에서 비가 와요. 무엇을 써요?','우산',['우산','장갑','칫솔','숟가락']],
 ['🦷','밥을 먹고 이를 닦아요. 무엇을 써요?','칫솔',['칫솔','가위','연필','모자']],
 ['✏️','공책에 글씨를 써요. 무엇이 필요해요?','연필',['연필','국자','수건','양말']],
 ['😴','밤이 되어 잠을 자요. 어디에 누워요?','침대',['침대','욕조','냉장고','신호등']],
 ['🥶','겨울에 손이 시려요. 무엇을 껴요?','장갑',['장갑','부채','수영복','썬글라스']],
 ['🔥','불이 난 것을 보면 어디에 전화해요?','소방서',['소방서','빵집','꽃집','서점']],
 ['🐟','물속에서 헤엄치며 사는 동물은?','물고기',['물고기','토끼','참새','기린']],
 ['🍎','빨갛고 아삭한 과일은 무엇일까요?','사과',['사과','버스','가방','시계']],
 ['✈️','하늘을 날아 먼 나라로 가는 탈것은?','비행기',['비행기','자전거','유모차','배']],
 ['🥛','소에서 얻고 마시는 하얀 음식은?','우유',['우유','돌멩이','종이','모래']],
 ['❄️','하늘에서 하얀 눈이 내려요. 어느 계절일까요?','겨울',['겨울','여름','봄','가을']],
 ['📚','조용히 책을 빌려 읽는 곳은?','도서관',['도서관','놀이터','수영장','식당']],
 ['🩺','몸이 많이 아플 때 가는 곳은?','병원',['병원','문구점','공원','우체국']],
 ['🌿','나무에 꽃이 활짝 피고 따뜻해요. 어느 계절일까요?','봄',['봄','겨울','여름','가을']],
 ['🍉','시원한 수박을 먹고 바다에 가요. 어느 계절일까요?','여름',['여름','겨울','봄','가을']],
 ['🍁','단풍잎이 빨갛게 물들고 시원해요. 어느 계절일까요?','가을',['가을','여름','봄','겨울']]
];
const ENGLISH_COLORS=[
 ['🟥','red'],['🟦','blue'],['🟩','green'],['🟨','yellow'],['🟪','purple'],['⬛','black'],
 ['⬜','white'],['🟧','orange'],['🩷','pink'],['🟫','brown'],['⚪','gray'],['🌟','gold']
];
const ENGLISH_PHONICS_ITEMS=[
 ['🍎','apple','a','첫 소리'],['🐱','cat','c','첫 소리'],['🐶','dog','d','첫 소리'],['🐟','fish','f','첫 소리'],
 ['☀️','sun','s','첫 소리'],['🎩','hat','h','첫 소리'],['🚌','bus','b','첫 소리'],['🥛','milk','m','첫 소리'],
 ['✏️','pen','p','첫 소리'],['🐯','tiger','t','첫 소리'],['🦁','lion','l','첫 소리'],['🦊','fox','f','첫 소리'],
 ['🐻','bear','b','첫 소리'],['🦆','duck','d','첫 소리'],['🍇','grape','g','첫 소리'],['🐼','panda','p','첫 소리'],
 ['🥚','egg','e','첫 소리'],['🎂','cake','c','첫 소리']
];
const ENGLISH_SENTENCE_ITEMS=[
 ['🐱','I see a ____.','cat',['cat','car','cup','bed']],
 ['🐶','This is my ____.','dog',['dog','dig','dot','bus']],
 ['🍎','I like an ____.','apple',['apple','bike','door','fish']],
 ['🚌','Go to school by ____.','bus',['bus','hat','egg','pen']],
 ['🐟','The ____ can swim.','fish',['fish','bell','book','shoe']],
 ['☀️','The ____ is hot.','sun',['sun','rain','sock','milk']],
 ['📖','Open your ____.','book',['book','cake','duck','bear']],
 ['🥛','Drink cold ____.','milk',['milk','star','frog','car']],
 ['🚗','Dad drives a ____.','car',['car','cat','cow','cap']],
 ['🎂','Happy birthday ____!','cake',['cake','rain','shoe','tree']],
 ['🐦','The ____ can fly.','bird',['bird','bear','frog','pig']],
 ['🌧️','It is ____ today.','rain',['rain','milk','bell','door']],
 ['⭐','Look at the bright ____.','star',['star','sock','cake','dog']],
 ['🐸','The green ____ jumps.','frog',['frog','fish','duck','lion']],
 ['🎩','Wear a ____ on your head.','hat',['hat','bag','cup','bed']],
 ['✏️','Write with a ____.','pen',['pen','pig','pan','bus']]
];
const LOGIC_ODD_CATEGORIES=[
 [['🐶','🐱','🐰'],'🚗','탈것'],[['🍎','🍌','🍇'],'🐶','동물'],[['🚗','🚌','✈️'],'🍓','과일'],
 [['🥕','🍅','🥒'],'🦁','동물'],[['✏️','📖','🎒'],'🍉','과일'],[['🦁','🐯','🐘'],'🚌','탈것'],
 [['🍓','🍑','🍊'],'🚂','탈것'],[['👕','👖','🧦'],'🐰','동물'],[['🎹','🎸','🥁'],'🥕','채소'],
 [['🌳','🌹','🌻'],'✈️','탈것'],[['🥛','🧀','🍞'],'🚲','탈것'],[['🐟','🐳','🐙'],'🐦','하늘'],
 [['🦅','🐦','🦋'],'🐠','바다'],[['🍎','🍓','🍒'],'🍋','노랑'],[['⚽','🏀','🎾'],'📚','책'],
 [['🎩','👑','🧢'],'👟','신발']
];
const LOGIC_CLASSIFY_SETS=[
 ['동물',['🐶','🐱','🐰','🦁'],'과일',['🍎','🍌','🍇','🍓'],'탈것',['🚗','🚌','🚂','✈️']],
 ['과일',['🍎','🍉','🍑','🍊'],'채소',['🥕','🍅','🌽','🥔'],'동물',['🐶','🐘','🦒','🐸']],
 ['탈것',['🚗','🚌','✈️','🚲'],'문구',['✏️','📏','✂️','🎒'],'악기',['🎹','🎸','🥁','🎺']],
 ['음식',['🥛','🧀','🍞','🍳'],'자연',['🌳','🌊','☁️','🌈'],'동물',['🐱','🐯','🦊','🐢']]
];
const LOGIC_DEDUCE_ITEMS=[
 {min:0,text:'민호는 지우보다 커요. 누가 더 작을까요?',ans:'지우',opts:['민호','지우','같아요']},
 {min:0,text:'빨간 상자에는 사과, 노란 상자에는 바나나가 있어요. 바나나는 어느 상자에 있을까요?',ans:'노란 상자',opts:['빨간 상자','노란 상자','파란 상자']},
 {min:0,text:'강아지는 고양이보다 앞에 서 있어요. 맨 앞에 있는 동물은?',ans:'강아지',opts:['강아지','고양이','토끼']},
 {min:0,text:'토끼는 당근을, 원숭이는 바나나를 먹어요. 당근을 먹는 동물은?',ans:'토끼',opts:['토끼','원숭이','사자']},
 {min:0,text:'모자는 위, 신발은 아래 칸에 있어요. 신발은 어느 칸에 있을까요?',ans:'아래 칸',opts:['위 칸','아래 칸','옆 칸']},
 {min:0,text:'도후는 1등, 민후는 2등이에요. 먼저 들어온 친구는?',ans:'도후',opts:['도후','민후','지민']},
 {min:0,text:'파란 컵에는 물, 흰 컵에는 우유가 있어요. 우유가 든 컵은?',ans:'흰 컵',opts:['파란 컵','흰 컵','초록 컵']},
 {min:0,text:'새는 하늘, 물고기는 바다에 살아요. 바다에 사는 동물은?',ans:'물고기',opts:['물고기','새','나비']},
 {min:1,text:'가방은 책보다 무겁고, 책은 연필보다 무거워요. 가장 가벼운 것은?',ans:'연필',opts:['가방','책','연필']},
 {min:1,text:'수박은 사과보다 크고, 사과는 딸기보다 커요. 가장 큰 과일은?',ans:'수박',opts:['수박','사과','딸기']},
 {min:1,text:'민수가 영희보다 빠르고, 철수가 민수보다 빨라요. 가장 빠른 친구는?',ans:'철수',opts:['철수','민수','영희']},
 {min:1,text:'곰은 사자 뒤, 토끼는 사자 앞에 있어요. 맨 뒤에 있는 동물은?',ans:'곰',opts:['곰','사자','토끼']},
 {min:1,text:'빨강 → 파랑 → 노랑 순서로 줄 섰어요. 가운데 색깔은?',ans:'파랑',opts:['빨강','파랑','노랑']},
 {min:1,text:'월요일 다음은 화요일, 화요일 다음은 수요일이에요. 오늘이 화요일이면 내일은?',ans:'수요일',opts:['월요일','화요일','수요일']},
 {min:1,text:'기린은 코끼리보다 키가 크고, 코끼리는 강아지보다 커요. 키가 두 번째인 동물은?',ans:'코끼리',opts:['기린','코끼리','강아지']},
 {min:1,text:'사과·딸기·바나나 중 노란색이 아닌데 동그란 과일은?',ans:'사과',opts:['사과','바나나','모두']}
];
const LIFE_NATURE_ITEMS=[
 ['🐳','바다에 사는 동물은?','고래',['고래','토끼','참새','기린']],
 ['🦅','하늘을 나는 동물은?','독수리',['독수리','거북이','상어','사자']],
 ['🦁','육지에서 뛰며 사는 동물은?','사자',['사자','문어','고등어','불가사리']],
 ['🍎','사과는 어디에서 열릴까요?','나무',['나무','바다','하늘','강']],
 ['🌻','해를 따라 피는 노란 꽃은?','해바라기',['해바라기','선인장','버섯','미역']],
 ['🐟','물속에서 숨 쉴 때 쓰는 것은?','아가미',['아가미','날개','부리','코끼리 코']],
 ['🐸','물과 땅에서 모두 살 수 있는 동물은?','개구리',['개구리','참새','고래','나비']],
 ['🥔','땅속에서 자라는 채소는?','감자',['감자','사과','포도','복숭아']],
 ['🦋','애벌레가 자라서 변신하는 곤충은?','나비',['나비','강아지','오리','붕어']],
 ['🐝','꽃에서 꿀을 모으는 곤충은?','꿀벌',['꿀벌','거북이','토끼','펭귄']],
 ['🐧','날개가 있지만 헤엄을 잘 치는 새는?','펭귄',['펭귄','독수리','제비','비둘기']],
 ['🌳','나무가 튼튼히 서 있게 잡아주는 부분은?','뿌리',['뿌리','열매','꽃잎','씨앗']],
 ['🐰','당근을 좋아하고 귀가 긴 동물은?','토끼',['토끼','상어','독수리','악어']],
 ['🦒','목이 가장 긴 육지 동물은?','기린',['기린','햄스터','문어','거미']]
];
const LIFE_SEASON_ITEMS=[
 ['🌸','꽃이 피고 따뜻한 계절은?','봄',['봄','여름','가을','겨울']],
 ['🍉','덥고 시원한 수박을 먹는 계절은?','여름',['여름','봄','가을','겨울']],
 ['🍁','나뭇잎이 빨갛게 단풍 드는 계절은?','가을',['가을','여름','겨울','봄']],
 ['⛄','눈사람을 만들고 두꺼운 옷을 입는 계절은?','겨울',['겨울','여름','봄','가을']],
 ['☂️','하늘에서 비가 올 때 챙기는 것은?','우산',['우산','선글라스','장갑','부채']],
 ['🧣','겨울에 목을 따뜻하게 감싸는 것은?','목도리',['목도리','반바지','민소매','샌들']],
 ['🌻','해가 뜨겁고 매미가 우는 계절은?','여름',['여름','겨울','봄','가을']],
 ['🧤','눈싸움할 때 손이 시리지 않게 끼는 것은?','장갑',['장갑','모자','양말','앞치마']],
 ['🌾','곡식을 수확하고 밤이 시원한 계절은?','가을',['가을','여름','겨울','봄']],
 ['🦋','개나리와 벚꽃이 피는 계절은?','봄',['봄','겨울','여름','가을']],
 ['🏖️','수영복을 입고 물놀이 가기 좋은 계절은?','여름',['여름','겨울','봄','가을']],
 ['🧥','찬바람이 불면 무엇을 더 입을까요?','외투',['외투','수영복','반팔','슬리퍼']],
 ['☀️','햇빛이 매우 강할 때 눈을 보호하는 것은?','선글라스',['선글라스','목도리','우비','털모자']],
 ['🌈','비가 그치고 해가 뜨면 하늘에 보이는 것은?','무지개',['무지개','눈송이','번개','우박']]
];
const LIFE_COMMONSENSE_ITEMS=[
 ['🧼','밖에 다녀오면 먼저 무엇을 씻어요?','손',['손','장난감','가방','신발']],
 ['🦷','밥을 먹은 뒤 꼭 해야 할 일은?','양치질',['양치질','늦잠','tv보기','장난']],
 ['🤝','친구를 만났을 때 반갑게 하는 말은?','안녕하세요',['안녕하세요','그만해','몰라','비켜']],
 ['🙏','도움을 받았을 때 하는 말은?','고맙습니다',['고맙습니다','싫어요','미안해','안돼']],
 ['🧹','놀고 난 장난감은 어떻게 해요?','정리해요',['정리해요','던져요','밟아요','숨겨요']],
 ['🥗','건강하게 자라려면 어떻게 먹어요?','골고루',['골고루','과자만','빠르게만','안 먹기']],
 ['😴','밤에는 일찍 자고 아침에 일찍 무엇을 해요?','일어나요',['일어나요','소리쳐요','뛰어다녀요','늦잠자요']],
 ['🥤','플라스틱 병은 어디에 버려요?','분리수거함',['분리수거함','길바닥','책상 밑','주머니']],
 ['🤧','기침할 때는 어디로 가려요?','팔꿈치',['팔꿈치','아무 데나','친구 얼굴','음식 위']],
 ['🙇','실수로 친구를 밀었을 때 하는 말은?','미안해',['미안해','잘했어','안녕','배고파']],
 ['📚','공공장소(도서관)에서는 어떻게 해요?','조용히',['조용히','소리 지르기','달리기','춤추기']],
 ['🥛','목이 마를 때 가장 좋은 음료는?','물',['물','탄산만','소금물','간장']],
 ['✂️','가위를 친구에게 건넬 때는 어떻게 해요?','손잡이 쪽으로',['손잡이 쪽으로','날 쪽으로','던지기','휘두르기']],
 ['🛁','몸에서 땀이 나면 무엇을 해요?','샤워',['샤워','모래놀이','더 뛰기','과자 먹기']]
];
const LIFE_TRAFFIC_ITEMS=[
 ['red','빨간 불일 때 보행자는 어떻게 해요?','멈춰요',['멈춰요','뛰어요','건너요','자요']],
 ['green','초록 불이 켜지면 어떻게 건너요?','손 들고 건너요',['손 들고 건너요','눈 감고 뛰어요','누워요','장난쳐요']],
 ['yellow','노란 불이 켜지면 어떻게 해요?','기다려요',['기다려요','빨리 뛰어요','뒤로 가요','놀아요']],
 ['🚗','자동차를 탈 때 꼭 매야 하는 것은?','안전벨트',['안전벨트','목도리','리본','가방']],
 ['🚲','자전거를 탈 때 머리를 지키는 것은?','헬멧',['헬멧','선글라스','우산','귀마개']],
 ['🚶','도로를 건널 때는 어디로 건너요?','횡단보도',['횡단보도','차 사이','도로 한가운데','골목 끝']],
 ['👀','길을 건너기 전 꼭 살필 곳은?','왼쪽·오른쪽',['왼쪽·오른쪽','하늘만','신발만','뒤만']],
 ['⚽','공이 차도로 굴러가면 어떻게 해요?','어른께 도움 요청',['어른께 도움 요청','바로 뛰어들기','친구를 밀기','눈 감고 잡기']],
 ['🚌','버스에서 내릴 때는 어떻게 해요?','멈춘 뒤 차례로',['멈춘 뒤 차례로','달릴 때 뛰어내리기','밀치며 내리기','창문으로']],
 ['🚸','골목길 모퉁이에서는 어떻게 걸어요?','잠깐 멈추고 살피기',['잠깐 멈추고 살피기','전력 질주','뒤로 걷기','폰 보며 걷기']],
 ['🚦','어두운 밤에 길을 걸을 때 좋은 옷 색은?','밝은 색',['밝은 색','어두운 검정만','보이지 않는 색','모두 같음']],
 ['✋','신호가 바뀔 때까지 어디서 기다려요?','인도 안쪽',['인도 안쪽','차도 위','줄 사이','연석 바깥']]
];
const LIFE_TOOL_ITEMS=[
 ['✂️','종이를 오릴 때 쓰는 물건은?','가위',['가위','칫솔','숟가락','베개']],
 ['🦷','이를 닦을 때 쓰는 물건은?','칫솔',['칫솔','연필','가위','지우개']],
 ['🌧️','비 맞지 않게 쓰는 물건은?','우산',['우산','젓가락','안경','컵']],
 ['✏️','글씨나 그림을 그릴 때 쓰는 물건은?','연필',['연필','비누','빗','망치']],
 ['🧹','바닥 먼지를 쓸 때 쓰는 물건은?','빗자루',['빗자루','숟가락','모자','책']],
 ['🥄','국을 떠먹을 때 쓰는 물건은?','숟가락',['숟가락','연필','지우개','가위']],
 ['🧼','손을 깨끗이 씻을 때 쓰는 것은?','비누',['비누','크레파스','종이','풀']],
 ['🧽','틀린 연필 글씨를 지울 때 쓰는 것은?','지우개',['지우개','칫솔','포크','장갑']],
 ['⌚','지금 몇 시인지 알려주는 물건은?','시계',['시계','베개','우산','빗']],
 ['🥤','물을 담아 마시는 물건은?','컵',['컵','신발','가위','책상']],
 ['🔑','잠긴 문을 열 때 쓰는 물건은?','열쇠',['열쇠','수건','모자','숟가락']],
 ['🧴','머리카락을 빗을 때 쓰는 물건은?','빗',['빗','가위','젓가락','컵']],
 ['🔦','어두운 곳을 밝힐 때 쓰는 물건은?','손전등',['손전등','지우개','접시','수건']],
 ['📏','길이를 곧게 잴 때 쓰는 물건은?','자',['자','비누','컵','양말']]
];
const LIFE_ROUTINE_ITEMS=[
 ['🌅','아침에 일어나 → □ → 아침밥 먹기','세수하기',['세수하기','잠옷 입기','불 끄고 자기','밤 인사하기']],
 ['🍚','손 씻기 → □ → 양치하기','밥 먹기',['밥 먹기','다시 눕기','신발 벗기','잠들기']],
 ['🌙','저녁 먹기 → 목욕·양치 → □','잠자기',['잠자기','등원하기','점심 먹기','아침 체조']],
 ['🌱','씨앗 심기 → □ → 꽃 피기','싹 트기',['싹 트기','열매 따기','낙엽 떨어지기','겨울 잠']],
 ['🐛','알 → 애벌레 → 번데기 → □','나비',['나비','강아지','병아리','개구리']],
 ['🍳','달걀 꺼내기 → □ → 맛있게 먹기','익히기',['익히기','껍질 버리고 안 굽기','책 읽기','잠자기']],
 ['🏫','등원 준비 → 신발 신기 → □','차 타고 가기',['차 타고 가기','이불 덮고 자기','저녁 먹기','목욕하기']],
 ['🎨','스케치북 펴기 → 그림 그리기 → □','정리하기',['정리하기','종이 찢기','물감 쏟기','도망가기']],
 ['🧼','비누 칠하기 → 거품 문지르기 → □','물로 헹구기',['물로 헹구기','흙 만지기','그대로 먹기','침대에 눕기']],
 ['📖','책 고르기 → 책 읽기 → □','제자리에 꽂기',['제자리에 꽂기','바닥에 던지기','찢어 놓기','감추기']],
 ['🦷','칫솔에 치약 짜기 → □ → 물로 헹구기','이 닦기',['이 닦기','과자 먹기','잠자기','신발 신기']],
 ['🌧️','비 구름 모임 → 비가 내림 → □','무지개·맑음',['무지개·맑음','달걀 낳기','씨앗 먹기','눈사람 녹기']]
];
// V134 inline SVG helpers & curated unambiguous pools (>=14 items each for skip stability).
function buildMathShapeSvg(cfg){
 const col=cfg.color||'#38bdf8',st='#0f172a';
 const draw={
  circle:'<circle cx="70" cy="48" r="32" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  triangle:'<polygon points="70,14 34,80 106,80" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  square:'<rect x="40" y="18" width="60" height="60" rx="2" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  rect:'<rect x="24" y="26" width="92" height="44" rx="2" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  pentagon:'<polygon points="70,14 106,40 92,82 48,82 34,40" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  hexagon:'<polygon points="70,12 104,30 104,66 70,84 36,66 36,30" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  diamond:'<polygon points="70,14 106,48 70,82 34,48" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>',
  star:'<polygon points="70,12 80,36 106,38 86,56 92,82 70,68 48,82 54,56 34,38 60,36" fill="'+col+'" stroke="'+st+'" stroke-width="2.5"/>',
  heart:'<path d="M70 80 C28 56 26 24 50 22 C62 21 68 30 70 35 C72 30 78 21 90 22 C114 24 112 56 70 80 Z" fill="'+col+'" stroke="'+st+'" stroke-width="2.5"/>',
  oval:'<ellipse cx="70" cy="48" rx="44" ry="26" fill="'+col+'" stroke="'+st+'" stroke-width="3"/>'
 };
 return '<svg class="raidCueSvg" viewBox="0 0 140 96" role="img" aria-label="도형">'+(draw[cfg.shape]||draw.circle)+'</svg>';
}
function buildArtSvg(cfg){
 if(cfg.kind==='swatch'){
  return '<svg class="raidCueSvg" viewBox="0 0 160 76" role="img" aria-label="색깔 보기"><rect x="20" y="10" width="120" height="56" rx="18" fill="'+cfg.hex+'" stroke="#1e293b" stroke-width="3"/></svg>';
 }
 if(cfg.kind==='palette'){
  const sw=(cfg.colors||[]).map((hex,i)=>'<circle cx="'+(36+i*42)+'" cy="38" r="18" fill="'+hex+'" stroke="#1e293b" stroke-width="2.5"/>').join('');
  return '<svg class="raidCueSvg" viewBox="0 0 '+(30+(cfg.colors||[]).length*42)+' 76" role="img" aria-label="색깔 팔레트">'+sw+'</svg>';
 }
 if(cfg.kind==='mix'){
  return '<svg class="raidCueSvg" viewBox="0 0 210 76" role="img" aria-label="물감 섞기"><circle cx="42" cy="38" r="22" fill="'+cfg.c1+'" stroke="#1e293b" stroke-width="2.5"/><text x="82" y="45" text-anchor="middle" font-size="24" font-weight="900" fill="#0f172a">+</text><circle cx="122" cy="38" r="22" fill="'+cfg.c2+'" stroke="#1e293b" stroke-width="2.5"/><text x="160" y="45" text-anchor="middle" font-size="24" font-weight="900" fill="#0f172a">=</text><rect x="176" y="18" width="28" height="40" rx="8" fill="#f1f5f9" stroke="#64748b" stroke-width="2" stroke-dasharray="4 3"/><text x="190" y="46" text-anchor="middle" font-size="20" font-weight="900" fill="#334155">?</text></svg>';
 }
 if(cfg.kind==='house'){
  return '<svg class="raidCueSvg" viewBox="0 0 140 96" role="img" aria-label="도형으로 만든 집"><polygon points="70,12 28,48 112,48" fill="#f87171" stroke="#1e293b" stroke-width="2.5"/><rect x="38" y="48" width="64" height="40" fill="#fde68a" stroke="#1e293b" stroke-width="2.5"/><rect x="60" y="62" width="20" height="26" fill="#92400e" stroke="#1e293b" stroke-width="2"/></svg>';
 }
 if(cfg.kind==='rocket'){
  return '<svg class="raidCueSvg" viewBox="0 0 140 100" role="img" aria-label="도형 로켓"><polygon points="70,8 50,36 90,36" fill="#ef4444" stroke="#1e293b" stroke-width="2"/><rect x="50" y="36" width="40" height="44" fill="#e2e8f0" stroke="#1e293b" stroke-width="2"/><circle cx="70" cy="54" r="10" fill="#38bdf8" stroke="#1e293b" stroke-width="2"/><polygon points="50,62 36,80 50,80" fill="#f97316" stroke="#1e293b" stroke-width="1.5"/><polygon points="90,62 104,80 90,80" fill="#f97316" stroke="#1e293b" stroke-width="1.5"/></svg>';
 }
 if(cfg.kind==='tree'){
  return '<svg class="raidCueSvg" viewBox="0 0 140 100" role="img" aria-label="도형 나무"><rect x="60" y="54" width="20" height="36" fill="#92400e" stroke="#1e293b" stroke-width="2"/><circle cx="70" cy="38" r="26" fill="#4ade80" stroke="#1e293b" stroke-width="2.5"/></svg>';
 }
 if(cfg.kind==='sym'){
  const items=(cfg.bars||[]).map((b,i)=>'<rect x="'+(24+i*32)+'" y="'+b.y+'" width="22" height="'+b.h+'" rx="4" fill="'+b.c+'" stroke="#1e293b" stroke-width="1.5"/>').join('');
  return '<svg class="raidCueSvg" viewBox="0 0 176 80" role="img" aria-label="무늬 대칭">'+items+'<line x1="88" y1="8" x2="88" y2="72" stroke="#ef4444" stroke-width="2" stroke-dasharray="4 3"/></svg>';
 }
 return '<svg class="raidCueSvg" viewBox="0 0 140 76" role="img" aria-label="모양"><circle cx="70" cy="38" r="24" fill="#60a5fa" stroke="#1e293b" stroke-width="2.5"/></svg>';
}
const MATH_SHAPE_BASIC=[
 ['circle','동그라미','원','#38bdf8',0],['triangle','세모','삼각형','#f87171',3],['square','네모','사각형','#facc15',4],
 ['rect','긴 네모','직사각형','#34d399',4],['star','별 모양','별','#fbbf24',5],['heart','하트 모양','하트','#fb7185',0],
 ['oval','길쭉한 동그라미','타원','#a78bfa',0],['diamond','마름모','마름모','#60a5fa',4]
];
const MATH_SHAPE_POLY=[
 ['triangle','삼각형',3,3,'#f87171'],['square','사각형',4,4,'#facc15'],['rect','직사각형',4,4,'#34d399'],
 ['pentagon','오각형',5,5,'#a78bfa'],['hexagon','육각형',6,6,'#38bdf8'],['diamond','마름모',4,4,'#60a5fa']
];
const NATURE_PLANT_ITEMS=[
 ['🍎','사과는 어디에서 열릴까요?','나무',['나무','바다','구름','동굴']],
 ['🌻','해를 따라 피는 노란 꽃은?','해바라기',['해바라기','미역','선인장','버섯']],
 ['🥔','땅속에서 자라는 채소는?','감자',['감자','사과','포도','복숭아']],
 ['🌱','식물이 잘 자라기 위해 꼭 필요한 것은?','물과 햇빛',['물과 햇빛','사탕','장난감','비닐']],
 ['🌳','나무가 쓰러지지 않게 땅을 붙잡는 부분은?','뿌리',['뿌리','열매','꽃잎','가지 끝']],
 ['🍃','식물이 햇빛을 받아 숨 쉬고 양분을 만드는 곳은?','잎',['잎','뿌리','돌','모래']],
 ['🥕','주황색이고 땅속에서 자라는 뿌리 채소는?','당근',['당근','딸기','바나나','귤']],
 ['🍓','씨앗이 열매 바깥에 콕콕 붙은 과일은?','딸기',['딸기','복숭아','자두','수박']],
 ['🌵','물이 적은 사막에서도 잘 자라는 식물은?','선인장',['선인장','연꽃','벼','상추']],
 ['🌸','봄에 분홍빛으로 피는 나무의 꽃은?','벚꽃',['벚꽃','단풍잎','솔방울','눈송이']],
 ['🌾','쌀밥이 만들어지는 식물은?','벼',['벼','사과나무','장미','대나무']],
 ['🍉','여름에 자라는 둥글고 줄무늬 있는 과일은?','수박',['수박','귤','감','밤']],
 ['🌰','가을에 따는 단단한 껍질의 열매는?','밤',['밤','수박','참외','오이']],
 ['🌺','물 위에서 자라는 아름다운 꽃은?','연꽃',['연꽃','선인장','강아지풀','버드나무']]
];
const NATURE_PHENOMENA_ITEMS=[
 ['🌈','비가 그치고 해가 뜨면 하늘에 보이는 일곱 색은?','무지개',['무지개','눈사람','모래바람','구름']],
 ['🧊','물을 아주 차갑게 얼리면 무엇이 될까요?','얼음',['얼음','수증기','안개','비']],
 ['💨','물을 끓일 때 위로 올라오는 하얀 김은?','수증기',['수증기','돌','모래','얼음']],
 ['☀️','햇빛이 물건을 비추면 뒤쪽에 생기는 어두운 모양은?','그림자',['그림자','무지개','바람','불빛']],
 ['🧲','자석에 잘 달라붙는 물건은?','철 클립',['철 클립','지우개','나무 조각','종이']],
 ['🌧️','하늘의 구름에서 물방울이 떨어지는 날씨는?','비',['비','가뭄','바람만','햇살']],
 ['⚡','천둥이 치기 전에 하늘에서 번쩍이는 빛은?','번개',['번개','무지개','달빛','안개']],
 ['🌙','밤하늘에 모양이 조금씩 변하며 뜨는 것은?','달',['달','해바라기','무지개','태풍']],
 ['🍃','나뭇잎을 흔들고 시원하게 부는 것은?','바람',['바람','모래','바위','유리']],
 ['❄️','겨울에 하늘에서 하얗게 내려 쌓이는 것은?','눈',['눈','소낙비','열매','단풍']],
 ['🔥','햇빛이 비치면 아이스크림이 어떻게 변해요?','녹아요',['녹아요','단단해져요','커져요','노래해요']],
 ['🌊','달과 지구 사이에서 바닷물이 밀려오는 것은?','파도',['파도','불꽃','눈송이','단풍']],
 ['🔊','북을 세게 두드리면 어떤 소리가 나요?','큰 소리',['큰 소리','아무 소리 없음','아주 작은 숨소리','색깔']],
 ['🌋','따뜻한 물이 차가운 공기에서 식으면?','김이 줄어듦',['김이 줄어듦','불이 남','돌이 됨','모래가 됨']]
];
const SAFETY_HAZARD_ITEMS=[
 ['🔥','불이 난 것을 보았을 때 먼저 할 일은?','어른·119에 알리기',['어른·119에 알리기','숨어 있기','장난치기','만져 보기']],
 ['🔌','젖은 손으로 콘센트를 만지면 어떻게 돼요?','위험해요(감전)',['위험해요(감전)','시원해요','재미있어요','좋아요']],
 ['☕','김이 나는 뜨거운 국을 볼 때는?','조심하고 식혀 먹기',['조심하고 식혀 먹기','바로 마시기','손 넣기','던지기']],
 ['🚪','집에 혼자 있을 때 낯선 사람이 문을 두드리면?','열지 않고 어른 확인',['열지 않고 어른 확인','바로 열어 주기','따라 나가기','비밀번호 말하기']],
 ['💊','병원 약이나 알약은 누구와 먹어요?','부모님·어른 확인',['부모님·어른 확인','혼자 많이 먹기','친구랑 나눠 먹기','사탕처럼 먹기']],
 ['🌋','지진이 나면 머리를 어떻게 지켜요?','튼튼한 책상 아래로',['튼튼한 책상 아래로','창문 옆에 서기','엘리베이터 타기','뛰어다니기']],
 ['🪟','높은 창문이나 베란다 난간에서는?','기대지 않고 떨어지기',['기대지 않고 떨어지기','올라가 보기','몸 내밀기','점프하기']],
 ['🔪','부엌의 칼이나 뜨거운 냄비는?','만지지 않기',['만지지 않기','가지고 놀기','휘두르기','올려놓기']],
 ['⚡','천둥·번개가 칠 때는 어디가 안전해요?','실내(집 안)',['실내(집 안)','큰 나무 아래','높은 언덕','물속']],
 ['🐕','모르는 강아지를 만났을 때는?','주인 허락 전 만지지 않기',['주인 허락 전 만지지 않기','꼬리 잡아당기기','소리 지르기','쫓아가기']],
 ['🏊','물놀이를 할 때 꼭 지켜야 할 일은?','준비운동·구명조끼',['준비운동·구명조끼','혼자 깊은 물 가기','뛰어들기','장난치며 누르기']],
 ['🚧','공사장 표지판이 있는 곳에서는?','가까이 가지 않기',['가까이 가지 않기','들어가서 놀기','돌 던지기','울타리 넘기']],
 ['🛗','엘리베이터 문이 닫힐 때는?','무리하게 손 넣지 않기',['무리하게 손 넣지 않기','몸으로 막기','발 끼우기','뛰어들기']],
 ['🧴','세제나 소독약을 발견했을 때는?','입에 대지 않기',['입에 대지 않기','맛보기','얼굴에 바르기','마시기']]
];
const SOCIAL_EMOTION_ITEMS=[
 ['😊','선물을 받고 활짝 웃을 때의 마음은?','기쁨',['기쁨','슬픔','화남','무서움']],
 ['😢','소중한 장난감을 잃어버려 눈물이 날 때는?','슬픔',['슬픔','기쁨','신남','뿌듯함']],
 ['😡','친구가 내 블록을 부숴서 얼굴이 빨개졌을 때는?','화남',['화남','기쁨','편안함','졸림']],
 ['😨','캄캄한 방에서 큰 소리가 났을 때의 마음은?','무서움',['무서움','신남','기쁨','뿌듯함']],
 ['😲','예상하지 못한 깜짝 파티를 보았을 때는?','놀람',['놀람','졸림','지루함','슬픔']],
 ['🥹','넘어진 친구가 괜찮다고 웃을 때 드는 마음은?','안심',['안심','화남','질투','짜증']],
 ['😌','어려운 문제를 스스로 다 풀었을 때는?','뿌듯함',['뿌듯함','무서움','슬픔','화남']],
 ['😔','발표할 때 실수할까 봐 두근거릴 때는?','걱정',['걱정','신남','웃김','시원함']],
 ['🥰','부모님이 꼭 안아 줄 때 느끼는 마음은?','따뜻함·행복',['따뜻함·행복','화남','무서움','슬픔']],
 ['😤','줄을 서는데 누군가 새치기를 하면?','속상함·불편함',['속상함·불편함','기쁨','편안함','졸림']],
 ['🥱','늦은 밤이 되어 하품이 자꾸 나올 때는?','졸림',['졸림','화남','놀람','뿌듯함']],
 ['🥳','생일 축하 노래를 친구들이 불러 줄 때는?','신남·감사',['신남·감사','무서움','슬픔','걱정']],
 ['🤗','친구가 내 그림을 칭찬해 주면?','기분이 좋아요',['기분이 좋아요','화가 나요','무서워요','울고 싶어요']],
 ['😅','칭찬을 받고 살짝 부끄러울 때의 마음은?','쑥스러움',['쑥스러움','분노','무서움','지루함']]
];
const SOCIAL_MANNERS_ITEMS=[
 ['🙇','아침에 선생님을 만났을 때 바른 인사는?','안녕하세요',['안녕하세요','몰라요','가세요','싫어요']],
 ['🍽️','밥을 먹기 전에 하는 고마운 인사는?','잘 먹겠습니다',['잘 먹겠습니다','배고파','안 먹어','빨리 줘']],
 ['🙏','밥을 다 먹은 뒤에 하는 인사는?','잘 먹었습니다',['잘 먹었습니다','다 버려','싫어','그만']],
 ['🚶','미끄럼틀이나 놀이기구를 탈 때는?','차례대로 줄 서기',['차례대로 줄 서기','밀치기','새치기하기','끼어들기']],
 ['📚','도서관이나 병원에서는 어떻게 말해요?','작은 목소리로',['작은 목소리로','소리 지르며','뛰면서','노래 크게']],
 ['🚌','버스·지하철에서는 어르신께 어떻게 해요?','자리를 양보해요',['자리를 양보해요','발로 차요','밀어요','눈을 감아요']],
 ['🤝','친구에게 부탁할 때 함께 쓰는 고운 말은?','부탁해·고마워',['부탁해·고마워','내놔','빨리 해','싫으면 마']],
 ['📞','전화를 받을 때 바른 첫 인사는?','여보세요',['여보세요','누구야','끊어','싫어']],
 ['🚪','닫힌 방문에 들어가기 전에는?','똑똑 노크하기',['똑똑 노크하기','발로 열기','소리치며 들어가기','몰래 엿보기']],
 ['🎭','공연이나 영화가 시작되면 어떻게 해요?','조용히 앉아 보기',['조용히 앉아 보기','계속 떠들기','일어서서 뛰기','앞 의자 차기']],
 ['🧹','교실에서 쓴 물건은 놀고 난 뒤?','제자리에 정리',['제자리에 정리','바닥에 두기','숨기기','던지기']],
 ['🗣️','다른 사람이 이야기하고 있을 때는?','끝까지 들어 주기',['끝까지 들어 주기','말 끊기','귀 막기','소리 지르기']],
 ['🍚','식사할 때 입 안에 음식이 있으면?','삼킨 뒤 말하기',['삼킨 뒤 말하기','소리 내며 뱉기','뛰어다니기','크게 소리지르기']],
 ['🎁','친구가 선물을 건네줄 때는?','두 손으로 고맙습니다',['두 손으로 고맙습니다','한 손으로 밀기','던지기','싫다고 하기']]
];
const SOCIAL_EMPATHY_ITEMS=[
 ['🩹','친구가 넘어져서 무릎이 아프다고 하면?','괜찮니? 돕기',['괜찮니? 돕기','웃으며 놀리기','그냥 지나치기','밀기']],
 ['🍪','쿠키가 2개 있고 친구도 먹고 싶어 하면?','하나 나눠 주기',['하나 나눠 주기','혼자 숨겨 먹기','바닥에 버리기','놀리기']],
 ['😭','친구가 울고 있을 때는 먼저 어떻게 해요?','마음을 물어봐 주기',['마음을 물어봐 주기','시끄럽다고 하기','밀치기','흉내 내기']],
 ['🙇','실수로 친구의 그림을 찢었을 때는?','미안해, 같이 고칠까?',['미안해, 같이 고칠까?','네 잘못이야','도망가기','몰래 숨기기']],
 ['🎨','색연필이 하나뿐인데 둘 다 쓰고 싶으면?','차례로 번갈아 쓰기',['차례로 번갈아 쓰기','부러뜨리기','숨기기','계속 싸우기']],
 ['🤝','혼자 서 있는 새 친구를 보았을 때는?','같이 놀자고 말하기',['같이 놀자고 말하기','따돌리기','못 본 척하기','밀어내기']],
 ['🧩','무거운 블록 상자를 친구가 혼자 들면?','같이 들어 주기',['같이 들어 주기','발로 밀기','비웃기','그냥 보기']],
 ['🎉','친구가 달리기를 잘해 1등을 했을 때는?','박수 치며 축하하기',['박수 치며 축하하기','화내기','반칙이라고 하기','삐치기']],
 ['🗣️','친구가 내 마음을 몰라줘서 속상할 때는?','차분히 말로 표현하기',['차분히 말로 표현하기','때리기','소리만 지르기','부수기']],
 ['🏫','모둠 놀이를 할 때 가장 좋은 태도는?','서로 도와 협동하기',['서로 도와 협동하기','혼자만 다 하기','규칙 어기기','친구 방해하기']],
 ['☔','비가 오는데 우산 없는 친구를 보면?','같이 쓰고 가기',['같이 쓰고 가기','혼자만 뛰어가기','놀리기','우산 빼앗기']],
 ['🎵','친구가 발표를 떨고 있을 때는?','응원해 주기',['응원해 주기','야유하기','비웃기','떠들기']],
 ['🧸','동생이 내 장난감을 궁금해하면?','친절하게 설명해 주기',['친절하게 설명해 주기','소리쳐 쫓기','밀치기','던지기']],
 ['⚽','놀이 규칙을 모르는 친구에게는?','쉽게 알려 주기',['쉽게 알려 주기','못 한다고 빼기','화내기','웃기']]
];
const SOCIAL_SITUATION_ITEMS=[
 ['🛍️','마트에서 가족을 놓쳐 길을 잃으면?','제자리에 멈춰 직원 도움',['제자리에 멈춰 직원 도움','주차장으로 뛰기','혼자 집 찾아 걷기','울며 밖으로 나가기']],
 ['👛','길에서 주인 없는 지갑을 주웠을 때는?','어른·경찰서에 맡기기',['어른·경찰서에 맡기기','몰래 가지기','길에 던지기','열어 숨기기']],
 ['🚒','불이 났을 때 신고하는 전화번호는?','119',['119','123','111','999']],
 ['🚓','위험할 때 경찰에 도움 요청하는 번호는?','112',['112','100','119','222']],
 ['🏥','아픈 사람을 치료해 주시는 분은?','의사·간호사',['의사·간호사','요리사','소방관','화가']],
 ['🚒','불을 끄고 위험에서 구해 주시는 분은?','소방관',['소방관','운전기사','작곡가','미용사']],
 ['📮','편지와 택배를 전해 주시는 분은?','우체부·집배원',['우체부·집배원','의사','수영 선수','건축가']],
 ['🍞','빵을 맛있게 구워 주시는 분은?','제빵사',['제빵사','경찰관','치과의사','비행사']],
 ['🌱','밭에서 채소와 곡식을 길러 주시는 분은?','농부',['농부','배우','소방관','미용사']],
 ['⚖️','과자를 공평하게 둘이 나누려면?','똑같은 양으로 나누기',['똑같은 양으로 나누기','큰 쪽 혼자 갖기','친구는 안 주기','다 버리기']],
 ['🗑️','공원에 쓰레기가 떨어져 있을 때는?','쓰레기통에 버리기',['쓰레기통에 버리기','더 버리기','발로 차기','숨기기']],
 ['🚌','버스를 놓쳤을 때 바른 행동은?','다음 버스 안전하게 기다리기',['다음 버스 안전하게 기다리기','달리는 버스 쫓아가기','차도에 서기','소리치며 울기']],
 ['⏰','친구와 약속한 시간을 지키려면?','조금 일찍 준비하기',['조금 일찍 준비하기','아무 때나 가기','잊어버리기','연락 안 하기']],
 ['🛒','물건을 산 뒤에는 꼭 무엇을 해요?','계산하고 받기',['계산하고 받기','그냥 들고 나오기','포장 뜯고 놓기','숨기기']]
];
const ART_COLOR_ITEMS=[
 ['#ef4444','이 색의 이름은?','빨강',['빨강','파랑','초록','노랑'],0],
 ['#3b82f6','이 색의 이름은?','파랑',['파랑','빨강','노랑','주황'],0],
 ['#facc15','이 색의 이름은?','노랑',['노랑','보라','파랑','초록'],0],
 ['#22c55e','이 색의 이름은?','초록',['초록','빨강','분홍','파랑'],0],
 ['#f97316','이 색의 이름은?','주황',['주황','파랑','검정','흰색'],0],
 ['#a855f7','이 색의 이름은?','보라',['보라','초록','노랑','하양'],0],
 ['#f472b6','이 색의 이름은?','분홍',['분홍','검정','초록','갈색'],0],
 ['#0ea5e9','이 색의 이름은?','하늘색',['하늘색','빨강','갈색','검정'],0],
 ['#1e293b','이 색의 이름은?','검정',['검정','흰색','노랑','분홍'],0],
 ['#92400e','이 색의 이름은?','갈색',['갈색','하늘색','분홍','보라'],0],
 ['#ef4444','태양·불처럼 따뜻한 느낌의 색은?','빨강·주황',['빨강·주황','파랑·하늘','검정·회색','남색·청록'],1],
 ['#3b82f6','바다·얼음처럼 시원한 느낌의 색은?','파랑·하늘',['파랑·하늘','빨강·주황','노랑·주황','분홍·빨강'],1],
 ['#fef08a','어두운 밤에도 밝게 보이는 색은?','밝은 노랑',['밝은 노랑','진한 검정','어두운 갈색','진한 남색'],1],
 ['#94a3b8','흰색과 검정 사이의 색은?','회색',['회색','노랑','빨강','초록'],1]
];
const ART_SHAPE_ITEMS=[
 [{kind:'house'},'집의 지붕은 어떤 모양?','세모',['세모','동그라미','별','하트']],
 [{kind:'house'},'집의 벽과 문은 어떤 모양?','네모',['네모','세모','동그라미','마름모']],
 [{kind:'rocket'},'로켓의 창문은 어떤 모양?','동그라미',['동그라미','세모','네모','오각형']],
 [{kind:'rocket'},'로켓의 꼭대기 부분은?','세모',['세모','동그라미','네모','별']],
 [{kind:'tree'},'나무의 잎 부분 모양은?','동그라미',['동그라미','네모','세모','긴 네모']],
 [{kind:'tree'},'나무의 기둥 모양은?','네모',['네모','세모','동그라미','별']],
 [{kind:'sym',bars:[{y:20,h:40,c:'#38bdf8'},{y:36,h:24,c:'#facc15'},{y:36,h:24,c:'#facc15'},{y:20,h:40,c:'#38bdf8'}]},'빨간 점선 양쪽 모양이 같아요. 무엇이라 할까요?','대칭',['대칭','엉킴','기울기','그림자']],
 [{kind:'sym',bars:[{y:18,h:46,c:'#ef4444'},{y:28,h:36,c:'#22c55e'},{y:28,h:36,c:'#22c55e'},{y:18,h:46,c:'#ef4444'}]},'양쪽이 똑같은 무늬의 이름은?','대칭 무늬',['대칭 무늬','다른 무늬','깨진 무늬','없는 무늬']],
 [{kind:'palette',colors:['#ef4444','#facc15','#ef4444','#facc15']},'같은 순서로 반복되는 것은?','무늬(패턴)',['무늬(패턴)','지우개','얼음','그림자']],
 [{kind:'palette',colors:['#38bdf8','#38bdf8','#34d399']},'동그란 구슬로 이어 만든 것은?','동그라미 무늬',['동그라미 무늬','네모 탑','세모 지붕','긴 자']],
 [{kind:'house'},'세모와 네모를 합쳐 그린 것은?','집',['집','자동차 바퀴','축구공','달']],
 [{kind:'rocket'},'세모·네모·동그라미로 만든 것은?','로켓',['로켓','수박','시계','책상']],
 [{kind:'tree'},'갈색 네모와 초록 동그라미로 그린 것은?','나무',['나무','자동차','연필','신호등']],
 [{kind:'palette',colors:['#f87171','#fbbf24','#34d399','#60a5fa']},'여러 색을 나란히 놓은 것은?','무지개 색 배열',['무지개 색 배열','흑백 그림','단색 종이','그림자']]
];
const ART_MIX_ITEMS=[
 ['#ef4444','#facc15','빨강 + 노랑 = ?','주황',['주황','초록','보라','파랑']],
 ['#3b82f6','#facc15','파랑 + 노랑 = ?','초록',['초록','주황','보라','분홍']],
 ['#ef4444','#3b82f6','빨강 + 파랑 = ?','보라',['보라','초록','주황','노랑']],
 ['#ef4444','#ffffff','빨강 + 흰색 = ?','분홍',['분홍','초록','검정','갈색']],
 ['#3b82f6','#ffffff','파랑 + 흰색 = ?','하늘색',['하늘색','주황','빨강','갈색']],
 ['#1e293b','#ffffff','검정 + 흰색 = ?','회색',['회색','노랑','초록','보라']],
 ['#ef4444','#22c55e','빨강 + 초록(물감) = ?','갈색',['갈색','하늘색','흰색','분홍']],
 ['#f97316','#ffffff','주황 + 흰색 = ?','연한 살구색',['연한 살구색','파랑','검정','초록']],
 ['#a855f7','#ffffff','보라 + 흰색 = ?','연보라',['연보라','주황','초록','검정']],
 ['#22c55e','#ffffff','초록 + 흰색 = ?','연두',['연두','빨강','보라','검정']],
 ['#facc15','#22c55e','노랑 + 초록 = ?','연두빛 초록',['연두빛 초록','분홍','검정','파랑']],
 ['#ef4444','#f97316','빨강 + 주황 = ?','다홍(진한 주황)',['다홍(진한 주황)','초록','하늘색','회색']],
 ['#3b82f6','#a855f7','파랑 + 보라 = ?','남보라',['남보라','노랑','주황','빨강']],
 ['#facc15','#ffffff','노랑 + 흰색 = ?','연노랑',['연노랑','검정','파랑','갈색']]
];
const ART_EXPRESS_ITEMS=[
 ['🖌️','물감으로 그림을 그릴 때 쓰는 도구는?','붓',['붓','망치','칫솔','숟가락']],
 ['🖍️','기름기가 있고 진하게 칠해지는 도구는?','크레파스',['크레파스','지우개','자','물통']],
 ['🎹','건반을 눌러 여러 음을 내는 악기는?','피아노',['피아노','북','탬버린','마라카스']],
 ['🥁','채로 두드려 리듬을 만드는 악기는?','북',['북','피아노','리코더','바이올린']],
 ['🎶','입으로 불어 연주하는 관악기는?','리코더',['리코더','북','캐스터네츠','트라이앵글']],
 ['🎻','활로 줄을 켜서 소리 내는 악기는?','바이올린',['바이올린','북','피아노','심벌즈']],
 ['🔔','철 막대로 가볍게 쳐 맑은 소리가 나는 악기는?','트라이앵글',['트라이앵글','북','기타','하모니카']],
 ['🎵','기쁘고 신나는 노래는 보통 빠르기가?','빠르고 경쾌해요',['빠르고 경쾌해요','아주 느리고 어두워요','아무 소리 없어요','무거워요']],
 ['🌙','아기를 재우는 자장가는 어떤 분위기?','조용하고 부드러워요',['조용하고 부드러워요','크고 시끄러워요','매우 빨라요','무서워요']],
 ['🎨','색칠할 때 선 밖으로 나가지 않으려면?','천천히 꼼꼼하게',['천천히 꼼꼼하게','아무렇게나 휘두르기','눈 감고 칠하기','찢기']],
 ['✂️','색종이를 반으로 접어 오리면?','똑같은 모양 두 개',['똑같은 모양 두 개','다른 모양 다섯 개','공기가 됨','물이 됨']],
 ['🏺','부드러운 점토로 그릇이나 인형을 만드는 활동은?','찰흙 빚기',['찰흙 빚기','줄넘기','달리기','노래 부르기']],
 ['🌈','맑고 화창한 낮 그림에 어울리는 하늘 색은?','하늘색·파랑',['하늘색·파랑','까만색만','진한 고동색만','어두운 회색만']],
 ['👏','박자에 맞춰 손뼉을 치며 놀이하는 것은?','리듬 놀이',['리듬 놀이','받아쓰기','무게 재기','숨바꼭질']]
];
function traceTarget(q){
 if(!q)return null;
 if(q.task?.expected)return [q.task.expected];
 if(q.jamoPool==='initial'&&typeof q.answer==='string'&&q.answer.length===1)return [q.answer];
 if(q.typeKey==='math:clock'&&q.clockHour&&!q.clockMinute)return [...String(q.clockHour)];
 if(q.subject==='math'&&/^\d{1,2}$/.test(String(q.answer||'')))return [...String(q.answer)];
 if((q.typeKey==='english:easyWord'||q.typeKey==='hangul:easyWord')&&q.word)return q.sizes?[...q.word]:[...String(q.word).toUpperCase()].slice(0,3);
 if(q.subject==='english'&&/^[A-Za-z]$/.test(String(q.answer||'')))return [String(q.answer).toUpperCase()];
 if(q.typeKey==='english:link'&&q.word)return [q.word[0].toUpperCase()];
 return null;
}
function displaySyllables(input,sizes){let offset=0;return sizes.map(n=>{const part=input.slice(offset,offset+n);offset+=n;return composeJamo(part)})}
function choiceQuestion(type,title,visual,answer,options,extra={}){
 const ans=String(answer),uniq=[...new Set(options.map(String))];
 if(!uniq.includes(ans))uniq.unshift(ans);
 return {typeKey:type,title,visual,answer:ans,keys:shuffled(uniq),choiceOnly:true,prompt:title.endsWith('찾아요')||title.endsWith('일까요?')||title.endsWith('까요?')?title:title+'. 알맞은 답을 골라요.',...extra};
}
function stageBand(stage){const a=stageAge(stage),s=stageStep(stage);return {stage,age:a,step:s,idx:stageIndex(stage),easy:a<=4,young:a<=3,mid:a===5,elem:a>=6}}
function generateQuestionForType(type,stage,role='dohu',avoidWords=[]){
 const spec=QUESTION_CATALOG[type];if(!spec)return null;
 const st=clampStage(isValidStage(stage)?stage:recommendedAgeStage(role),spec.minStage,spec.maxStage);
 const b=stageBand(st),subject=spec.subject;
 const q=(title,visual,answer,keys,extra={})=>choiceQuestion(type,title,visual,answer,keys,{stage:st,...extra});
 // --- MATH ---
 if(type==='math:count'){
  if(b.age>=6){const g=range(2,3),sz=range(3,b.step>=2?5:4),n=g*sz;return {typeKey:type,stage:st,title:'묶음 개수 세기',visual:Array(g).fill('●'.repeat(sz)).join('   '),answer:String(n),keys:NKEY,example:sz+'개씩 '+g+'묶음 = 모두 몇 개?',prompt:'묶음을 보고 모두 몇 개인지 세어 보세요.'}}
  const max=b.age<=3?(b.step===1?5:6):b.age===4?8:12,n=range(b.age<=3?1:2,max);
  const vis=b.age>=5&&n>5?('●'.repeat(5)+'  '+'●'.repeat(n-5)):Array(n).fill('●').join(' ');
  return {typeKey:type,stage:st,title:'개수 세기',visual:vis,answer:String(n),keys:NKEY,example:'동그라미를 하나씩 세어 봐요',prompt:'동그라미가 몇 개인지 세어 보세요.'}
 }
 if(type==='math:compare'){
  if(b.age>=8){const pool=shuffled(Array.from({length:30},(_,i)=>i+10)).slice(0,3),sorted=[...pool].sort((x,y)=>x-y),mode=pick([0,1,2]),ans=String(sorted[mode]),lbl=mode===0?'가장 작은 수':mode===1?'가운데 수':'가장 큰 수';return q(lbl+' 찾기',pool.join('   '),ans,pool,{example:'세 수의 크기를 차례로 비교해요',prompt:'세 수 중에서 '+lbl+'를 골라요.'})}
  const hi=b.age<=3?6:b.age===4?10:b.age===5?20:b.age===6?50:99,lo=b.age>=7?11:1,a=range(lo,hi);let c=range(lo,hi);while(c===a)c=range(lo,hi);
  const bigger=random(2)===0,ans=String(bigger?Math.max(a,c):Math.min(a,c));
  return {typeKey:type,stage:st,title:bigger?'더 큰 수 찾기':'더 작은 수 찾기',visual:a+'  🆚  '+c,answer:ans,keys:shuffled([String(a),String(c)]),example:bigger?'더 많은 수를 골라요':'더 적은 수를 골라요',prompt:bigger?'두 수 중에서 더 큰 수를 골라요.':'두 수 중에서 더 작은 수를 골라요.'}
 }
 if(type==='math:order'){
  if(b.age>=6){const base=shuffled(Array.from({length:b.age>=7?50:20},(_,i)=>i+1)).slice(0,b.age>=8?4:3),asc=random(2)===0,ansArr=[...base].sort((x,y)=>asc?x-y:y-x),ans=ansArr.join('→'),alts=[ansArr.slice().reverse().join('→'),[base[0],...base.slice(1).reverse()].join('→'),[...base].join('→')].filter(x=>x!==ans);while(alts.length<2){const s=shuffled(base).join('→');if(s!==ans&&!alts.includes(s))alts.push(s)}return q((asc?'작은':'큰')+' 수부터 순서대로',base.join(' , '),ans,[ans,...alts.slice(0,2)],{example:(asc?'1→2→3':'3→2→1')+' 순서로 골라요'})}
  if(b.age<=4){const start=range(1,b.age===3?7:10);return {typeKey:type,stage:st,title:'바로 다음 수',visual:start+' → □',answer:String(start+1),keys:NKEY,example:'예: 2 → 3',prompt:'바로 다음에 오는 숫자를 찾아요.'}}
  const mode=random(2),start=range(2,b.step>=2?18:11);
  return mode===0?{typeKey:type,stage:st,title:'사이 수 찾기',visual:(start-1)+' → □ → '+(start+1),answer:String(start),keys:NKEY,example:'예: 4 → 5 → 6',prompt:'두 수 사이의 숫자를 찾아요.'}:{typeKey:type,stage:st,title:'바로 앞 수',visual:'□ → '+start,answer:String(start-1),keys:NKEY,example:'예: □ → 5 (답 4)',prompt:'바로 앞에 오는 숫자를 찾아요.'}
 }
 if(type==='math:picture'){
  const maxSum=b.age<=3?5:b.age===4?8:b.age===5?12:18,a=range(1,Math.max(2,maxSum-1)),bVal=range(1,Math.max(1,maxSum-a));
  const sub=b.age>=4&&a>=bVal&&random(2)===0,ans=sub?a-bVal:a+bVal;
  return {typeKey:type,stage:st,title:sub?'그림 빼기':'그림 더하기',visual:'●'.repeat(a)+(sub?' − ':' + ')+'●'.repeat(bVal)+' = □',answer:String(ans),keys:NKEY,example:'예: ●● + ● = 3',prompt:sub?'그림을 빼면 몇 개가 남나요?':'두 그림을 합하면 모두 몇 개인가요?'}
 }
 if(type==='math:calc'){
  if(b.age>=8){const a=range(5,19),c=range(3,12),d=range(2,Math.min(10,a+c-1));return {typeKey:type,stage:st,title:'세 수 계산',visual:a+' + '+c+' − '+d+' = □',answer:String(a+c-d),keys:NKEY,example:'앞에서부터 차례로 계산해요',prompt:'계산해서 알맞은 숫자를 찾아요.'}}
  if(b.age>=7){const a=range(10,49),c=range(2,9),sub=random(2)===0;return {typeKey:type,stage:st,title:sub?'두 자리 뺄셈':'두 자리 덧셈',visual:sub?((a+c)+' − '+c+' = □'):(a+' + '+c+' = □'),answer:String(sub?a:a+c),keys:NKEY,example:'일의 자리부터 천천히!',prompt:'빈칸에 알맞은 숫자를 찾아 보세요.'}}
  const max=b.age<=4?7:b.age===5?15:20,a=range(1,Math.max(2,max-2)),c=range(1,max-a),sub=random(2)===0;
  return {typeKey:type,stage:st,title:'계산하기',visual:sub?((a+c)+' − '+c+' = □'):(a+' + '+c+' = □'),answer:String(sub?a:a+c),keys:NKEY,example:'예: 2 + 1 = □',prompt:'빈칸에 알맞은 숫자를 찾아 보세요.'}
 }
 if(type==='math:blank'){
  const max=b.age<=4?8:b.age===5?15:b.age===6?20:30,a=range(1,Math.max(2,max-2)),c=range(1,max-a),sub=b.age>=6&&random(2)===0;
  return {typeKey:type,stage:st,title:'빈칸 채우기',visual:sub?((a+c)+' − □ = '+a):((a+c)+' = '+a+' + □'),answer:String(c),keys:NKEY,example:'예: 5 = 2 + □',prompt:'빈칸에 알맞은 숫자를 찾아 보세요.'}
 }
 if(type==='math:mul'){
  if(b.age<=5){const a=range(2,b.step>=2?4:3),c=range(2,a===2?5:3);return {typeKey:type,stage:st,title:'묶어 세기',visual:Array(c).fill('●'.repeat(a)).join('  '),answer:String(a*c),keys:NKEY,example:a+'개씩 '+c+'묶음 = 모두 몇 개?',prompt:a+'개씩 '+c+'묶음이에요. 모두 몇 개인지 찾아요.'}}
  const factors=b.age===6?[2,5,3,4]:b.age===7?[2,3,4,5,6]:[2,3,4,5,6,7,8,9],a=pick(factors),c=range(2,b.age===6?6:9);
  return {typeKey:type,stage:st,title:'곱셈하기',visual:a+' × '+c+' = □',answer:String(a*c),keys:NKEY,example:'예: 2 × 3 = 6',prompt:'곱셈을 계산해서 알맞은 수를 찾아요.'}
 }
 if(type==='math:clock'){
  const h=range(1,12);
  if(b.age<=5){return q('시계 읽기','몇 시일까요?',h+'시',smallKeys(h+'시',Array.from({length:12},(_,i)=>(i+1)+'시'),4),{clockHour:h,clockMinute:0,clockMode:'choice',svgSig:'clk:'+h+':0',example:'긴 바늘 12 고정 · 짧은 바늘 숫자를 읽어요',prompt:'시계가 몇 시인지 골라요.'})}
  const min=b.age===6?pick([0,30]):pick([0,5,10,15,20,25,30,35,40,45,50,55]);
  const fmt=(hh,mm)=>mm===0?hh+'시':hh+'시 '+mm+'분',ans=fmt(h,min);
  const pool=[];for(let d of [-2,-1,1,2]){const mh=((h-1+d+12)%12)+1;pool.push(fmt(mh,min));if(b.age>=7)pool.push(fmt(h,(min+15)%60))}
  return q('시계 읽기','몇 시 몇 분일까요?',ans,smallKeys(ans,pool,4),{clockHour:h,clockMinute:min,clockMode:'choice',noHand:min!==0,svgSig:'clk:'+h+':'+min,example:min===0?'긴 바늘이 12면 정각!':'짧은 바늘=시, 긴 바늘=분',prompt:'시계가 몇 시인지 골라요.'})
 }
 if(type==='math:seq'){
  if(b.age<=3){const s=range(1,5),seq=[s,s+1,s+2,s+3];return {typeKey:type,stage:st,title:'규칙 찾기',visual:seq.slice(0,3).join(' → ')+' → □',answer:String(seq[3]),keys:NKEY,example:'예: 1 → 2 → 3 → □',prompt:'숫자 규칙을 보고 빈칸에 알맞은 수를 찾아요.'}}
  if(b.age===4){const step=pick([1,2]),s=range(1,step===1?7:5),seq=[s,s+step,s+step*2,s+step*3];return {typeKey:type,stage:st,title:'규칙 찾기',visual:seq.slice(0,3).join(' → ')+' → □',answer:String(seq[3]),keys:NKEY,example:'예: 1 → 2 → 3 → □',prompt:'숫자 규칙을 보고 빈칸에 알맞은 수를 찾아요.'}}
  if(b.age===5){const step=pick([2,3,-1]),start=step>0?range(1,8):range(6,12),len=step===2?5:4,seq=Array.from({length:len},(_,i)=>start+i*step),slot=b.step>=2?pick([2,len-1]):len-1,ans=seq[slot];return {typeKey:type,stage:st,title:'규칙 찾기',visual:seq.map((v,i)=>i===slot?'□':String(v)).join(' → '),answer:String(ans),keys:NKEY,example:'예: 2 → 4 → 6 → □',prompt:'숫자 규칙을 보고 빈칸에 알맞은 수를 찾아요.'}}
  if(b.age>=7&&random(2)===0){const start=range(1,5),diffs=[1,2,3,4],seq=[start];for(const d of diffs)seq.push(seq[seq.length-1]+d);const ans=seq[4];return {typeKey:type,stage:st,title:'규칙 찾기',visual:seq.slice(0,4).join(' → ')+' → □',answer:String(ans),keys:NKEY,example:'늘어나는 수(+1, +2, +3…)를 찾아요',prompt:'커지는 규칙을 보고 빈칸에 알맞은 수를 찾아요.'}}
  const step=pick(b.age===6?[2,3,4,5,-2,-3]:[4,5,6,-3,-4]),maxV=b.age===6?30:60,minStart=step>0?1:1-step*3,maxStart=step>0?maxV-step*3:maxV,start=range(minStart,Math.max(minStart,maxStart)),seq=[0,1,2,3].map(i=>start+i*step),slot=pick([1,2,3]),ans=seq[slot];
  return {typeKey:type,stage:st,title:'규칙 찾기',visual:seq.map((v,i)=>i===slot?'□':String(v)).join(' → '),answer:String(ans),keys:NKEY,example:'일정하게 변하는 수를 찾아요',prompt:'숫자 규칙을 보고 빈칸에 알맞은 수를 찾아요.'}
 }
 if(type==='math:measure'){
  if(b.age<=4){
   if(random(2)===0){const pair=pick([['🐘','🐭',true],['🍉','🍓',true],['🚗','🚲',true],['📚','🪶',true],['🪨','🎈',true],['🐻','🐰',true]]),askHeavy=random(2)===0,ans=askHeavy?pair[0]:pair[1];return q(askHeavy?'더 무거운 쪽':'더 가벼운 쪽','저울을 보고 골라요',ans,[pair[0],pair[1]],{svgVisual:buildMeasureSvg({kind:'balance',left:pair[0],right:pair[1],leftHeavy:pair[2]}),svgSig:'bal:'+pair[0]+pair[1]+askHeavy,example:'아래로 내려간 쪽이 더 무거워요'})}
   const vals=shuffled([3,7]),askLong=random(2)===0,ans=askLong?(vals[0]>vals[1]?'A':'B'):(vals[0]<vals[1]?'A':'B');
   return q(askLong?'더 긴 막대':'더 짧은 막대','A와 B를 비교해요',ans,['A','B'],{svgVisual:buildMeasureSvg({kind:'bars',bars:[{label:'A',v:vals[0],color:'#38bdf8'},{label:'B',v:vals[1],color:'#fbbf24'}]}),svgSig:'bar:'+vals.join(',')+askLong,example:'눈으로 길이를 비교해요'})
  }
  if(b.age===5){
   const vals=shuffled([3,6,9]),askLong=random(2)===0,target=askLong?9:3,ans=['A','B','C'][vals.indexOf(target)];
   return q(askLong?'가장 긴 막대':'가장 짧은 막대','A·B·C 중 골라요',ans,['A','B','C'],{svgVisual:buildMeasureSvg({kind:'bars',bars:vals.map((v,i)=>({label:['A','B','C'][i],v,color:['#38bdf8','#34d399','#f59e0b'][i]}))}),svgSig:'bar3:'+vals.join(',')+askLong,example:'세 막대의 길이를 비교해요'})
  }
  const max=10,len=range(2,9),col=pick(['#0ea5e9','#10b981','#f59e0b','#8b5cf6']);
  return q('막대 길이 재기','몇 cm일까요?',len+'cm',smallKeys(len+'cm',Array.from({length:9},(_,i)=>(i+1)+'cm'),4),{svgVisual:buildMeasureSvg({kind:'ruler',len,max,color:col}),svgSig:'rul:'+len+col,example:'0에서 끝나는 숫자를 읽어요'})
 }
 if(type==='math:wordProblem'){
  const minLv=b.age<=4?0:b.age===5?1:2,pool=MATH_WORD_PROBLEMS.filter(x=>x.min<=minLv);
  const [emo,a,c,op,text]=pick(pool).tpl(),ans=op==='+'?a+c:a-c;
  return {typeKey:type,stage:st,title:'수학 이야기 문제',emoji:emo,visual:text,answer:String(ans),keys:NKEY,example:op==='+'?'더해지는 수(+)를 구해요':'남은 수(−)를 구해요',prompt:text}
 }
 if(type==='math:money'){
  const coins=[[100,2],[100,3],[100,5],[50,2],[500,1],[100,1]];
  if(b.age<=5){const [c,cnt]=pick(coins),total=c*cnt;return q('동전 모두 얼마?','🪙 '+c+'원 × '+cnt+'개',total+'원',smallKeys(total+'원',['50원','100원','150원','200원','300원','400원','500원','600원'],4),{svgSig:'mon:'+c+'x'+cnt,example:'동전을 차례로 더해 봐요'})}
  if(b.age===6){const a=pick([100,200,300,400,500]),c=pick([100,200,300]);return q('물건 값 합계','🍎 '+a+'원 + 🥛 '+c+'원',(a+c)+'원',smallKeys((a+c)+'원',['200원','300원','400원','500원','600원','700원','800원','900원'],4),{svgSig:'sum:'+a+'+'+c,example:'두 가격을 더해요'})}
  const paid=pick([500,1000]),price=paid===500?pick([100,200,300,400]):pick([200,300,400,500,600,700,800]),ans=paid-price;
  return q('거스름돈 구하기',paid+'원을 내고 '+price+'원짜리를 샀어요',ans+'원',smallKeys(ans+'원',['100원','200원','300원','400원','500원','600원','700원','800원'],4),{svgSig:'chg:'+paid+'-'+price,example:'낸 돈 − 물건 값 = 거스름돈'})
 }
 if(type==='math:calendar'){
  if(b.age<=5){const idx=range(0,6),isNext=random(2)===0,ans=MATH_DAYS[(idx+(isNext?1:6))%7];return q(isNext?'내일 요일은?':'어제 요일은?','오늘: '+MATH_DAYS[idx],ans,smallKeys(ans,MATH_DAYS,4),{svgSig:'cal:'+idx+isNext,example:'월→화→수→목→금→토→일'})}
  const idx=range(0,6),add=range(2,b.age===6?3:6),ans=MATH_DAYS[(idx+add)%7];
  return q(add+'일 뒤 요일은?','오늘: '+MATH_DAYS[idx],ans,smallKeys(ans,MATH_DAYS,4),{svgSig:'cal:'+idx+'+'+add,example:'요일 순서대로 '+add+'칸 세어 봐요'})
 }
 if(type==='math:shape'){
  if(b.age<=4){
   const item=pick(MATH_SHAPE_BASIC),col=pick(['#38bdf8','#f87171','#facc15','#34d399','#a78bfa','#fb7185']);
   const pool=MATH_SHAPE_BASIC.map(x=>x[1]);
   return q('어떤 모양일까요?','도형을 보고 이름 찾기',item[1],smallKeys(item[1],pool,4),{svgVisual:buildMathShapeSvg({shape:item[0],color:col}),svgSig:'shpB:'+item[0]+col,example:'둥근지 뾰족한지 잘 살펴봐요',prompt:'그림의 도형이 어떤 모양인지 골라요.'});
  }
  const pool=MATH_SHAPE_POLY,item=pick(pool),col=item[4];
  if(random(2)===0){
   const askSide=random(2)===0,ans=String(askSide?item[2]:item[3])+'개';
   return q(askSide?'변은 모두 몇 개?':'꼭짓점은 모두 몇 개?',item[1]+'을 세어 봐요',ans,smallKeys(ans,['3개','4개','5개','6개'],4),{svgVisual:buildMathShapeSvg({shape:item[0],color:col}),svgSig:'shpC:'+item[0]+(askSide?'s':'v'),example:askSide?'곧은 선(변)을 하나씩 세어요':'뾰족한 점(꼭짓점)을 세어요',prompt:(askSide?'도형의 변이 몇 개인지':'도형의 꼭짓점이 몇 개인지')+' 골라요.'});
  }
  return q('도형의 이름은?','변 '+item[2]+'개 · 꼭짓점 '+item[3]+'개',item[1],smallKeys(item[1],MATH_SHAPE_POLY.map(x=>x[1]),4),{svgVisual:buildMathShapeSvg({shape:item[0],color:col}),svgSig:'shpN:'+item[0]+col,example:'변의 수를 세어 도형 이름을 찾아요',prompt:'그림의 도형 이름을 골라요.'});
 }
 // --- HANGUL ---
 if(type==='hangul:same'){const pool=[...new Set(KOREAN_WORDS.join(''))],c=pick(pool);return q('같은 글자를 찾아요',c,c,smallKeys(c,pool,4),{example:'위에 보이는 글자와 똑같은 글자!'})}
 if(type==='hangul:opposite'){
  const pool=HANGUL_OPPOSITE_ITEMS.filter(x=>x[2]<=(b.age>=6?1:0)),[a,ans]=pick(pool);
  return q('반대말을 찾아요',a+' ↔ □',ans,smallKeys(ans,HANGUL_OPPOSITE_ITEMS.map(x=>x[1]).filter(x=>x!==a),4),{example:'예: 위 ↔ 아래'})
 }
 if(type==='hangul:spelling'){
  const avail=HANGUL_SPELLING_ITEMS.filter(x=>!avoidWords.includes(x[0])),[good,bad1,bad2]=pick(avail.length?avail:HANGUL_SPELLING_ITEMS);
  return q('바른 글자를 찾아요','맞는 표기를 골라요',good,b.age>=6?[good,bad1,bad2]:[good,bad1],{word:good,example:'소리 나는 대로 쓰지 않은 바른 글자!'})
 }
 if(type==='hangul:combine'){
  if(b.age>=6){const [c,v,t,ans]=pick(HANGUL_COMBINE_BATCHIM);return q('자음·모음·받침 조합',c+' + '+v+' + '+t+' = □',ans,smallKeys(ans,HANGUL_COMBINE_BATCHIM.map(x=>x[3]),4),{word:ans,example:'초성+모음+받침을 합쳐요'})}
  const [c,v,ans]=pick(HANGUL_COMBINE_BASIC);return q('자음·모음 조합',c+' + '+v+' = □',ans,smallKeys(ans,HANGUL_COMBINE_BASIC.map(x=>x[2]),4),{word:ans,example:'예: ㄱ + ㅏ = 가'})
 }
 if(type==='hangul:readWord'){
  const list=HANGUL_PICTURES.filter(x=>x[1].length<=(b.age<=5?2:4)&&!avoidWords.includes(x[1])),item=pick(list.length?list:HANGUL_PICTURES);
  const others=HANGUL_PICTURES.filter(x=>x[1]!==item[1]).map(x=>x[0]);
  return q('단어를 읽고 그림 찾기',item[1],item[0],smallKeys(item[0],others,4),{word:item[1],example:'글자를 소리 내어 읽고 알맞은 그림!'})
 }
 if(type==='hangul:batchim'){
  const avail=HANGUL_BATCHIM_ITEMS.filter(x=>!avoidWords.includes(x[1])),[emo,w,tIdx,ci,vi,tf]=pick(avail.length?avail:HANGUL_BATCHIM_ITEMS);
  const task=catchJamoTask(w[tIdx],2);
  return {typeKey:type,stage:st,title:'받침을 찾아요',emoji:emo,word:w,target:tIdx,task,visual:'',answer:tf,keys:smallKeys(tf,['ㄱ','ㄴ','ㄹ','ㅁ','ㅂ','ㅅ','ㅇ','ㅊ'],4),choiceOnly:true,example:'맨 아래 받침 □ 자리에 들어갈 글자!',prompt:w+'. 아래 받침에 알맞은 글자를 골라요.'}
 }
 if(type==='hangul:sentence'){
  const avail=HANGUL_SENTENCE_ITEMS.filter(x=>!avoidWords.includes(x[2])),[emo,sent,ans,opts]=pick(avail.length?avail:HANGUL_SENTENCE_ITEMS);
  return q('짧은 문장 이해',sent,ans,opts,{emoji:emo,word:ans,example:'문장을 읽고 알맞은 낱말을 골라요',prompt:sent})
 }
 if(type==='hangul:easyWord'){
  const pool=EASY_HANGUL_WORDS.filter(x=>x[1].length<=(b.age<=5?2:3)&&!avoidWords.includes(x[1])),item=pick(pool.length?pool:EASY_HANGUL_WORDS),w=item[1];
  return {typeKey:type,stage:st,title:'쉬운 한글 단어 쓰기',emoji:item[0],word:w,visual:item[2],answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],listen:item[2]+'. '+w+'.',example:'그림을 보고 글자를 끝까지 입력해요',prompt:'그림을 보고 쉬운 한글 단어를 완성해요.'}
 }
 if(type==='hangul:emoji'){
  const list=HANGUL_PICTURES.filter(x=>x[1].length<=(b.age<=5?2:4)&&!avoidWords.includes(x[1])),item=pick(list.length?list:HANGUL_PICTURES),w=item[1];
  if(b.age<=4){const task=catchJamoTask(w[0],0),missing=task.parts.find(p=>p.missing),jpool=missing.area==='vowel'?CATCH_JAMO_VOWEL:missing.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;return {typeKey:type,stage:st,title:'그림 보고 빈칸',emoji:item[0],visual:w,word:w,target:0,task,answer:task.expected,keys:smallKeys(task.expected,jpool),example:'강조된 □ 자리에 맞는 자음·모음!',listen:w+'. 그림을 보고 빈칸에 맞는 글자를 골라요.'}}
  return {typeKey:type,stage:st,title:'그림 보고 쓰기',emoji:item[0],word:w,visual:item[2],answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),noHand:w.length>2||!EASY_HANGUL_SET.has(w),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],example:'그림을 보고 단어를 입력해요',listen:item[2]+'. '+w+'.'}
 }
 if(type==='hangul:initial'){
  const list=HANGUL_PICTURES.filter(x=>x[1].length<=(b.age<=5?2:4)&&!avoidWords.includes(x[1])),item=pick(list.length?list:HANGUL_PICTURES),w=item[1];
  if(b.age<=4){const task=catchJamoTask(w[0],0);return {typeKey:type,stage:st,title:'첫 자음 찾기',emoji:item[0],word:w,target:0,task,visual:'',answer:task.expected,jamoPool:'initial',keys:smallKeys(task.expected,CATCH_JAMO_INITIAL),example:'첫 글자의 □ 자음 자리를 채워요',listen:w+'. 첫 번째 자음을 골라요. '+w+'.'}}
  return {typeKey:type,stage:st,title:'초성 퀴즈',emoji:item[0],word:w,visual:item[2]+' · '+[...w].map(leadConsonant).join(' '),answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),noHand:w.length>2||!EASY_HANGUL_SET.has(w),keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],example:'초성 힌트를 보고 단어를 맞춰요',listen:item[2]+'. 초성 힌트를 보고 단어를 맞혀요.'}
 }
 if(type==='hangul:jamo'){
  const pictured=HANGUL_PICTURES.filter(x=>!avoidWords.includes(x[1])),pic=b.age<=4?pick(pictured.length?pictured:HANGUL_PICTURES):null,pool=KOREAN_WORDS.filter(x=>x.length<=(b.age<=5?2:4)&&!avoidWords.includes(x)),w=pic?pic[1]:pick(pool.length?pool:KOREAN_WORDS);
  const target=b.age<=3?0:random(w.length),ch=w[target],task=catchJamoTask(ch,b.age<=3?0:random(3)),missing=task.parts.find(p=>p.missing),jpool=missing.area==='vowel'?CATCH_JAMO_VOWEL:missing.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;
  return {typeKey:type,stage:st,title:'빈칸 채우기',emoji:pic?.[0],visual:w,word:w,target,task,answer:task.expected,keys:smallKeys(task.expected,jpool),example:'강조된 □ 자리에 맞는 자음·모음!',listen:w+'. 빈칸에 맞는 글자를 골라요. '+w+'.'}
 }
 if(type==='hangul:word'){
  const pool=KOREAN_WORDS.filter(x=>x.length<=(b.age<=5?2:4)&&!avoidWords.includes(x)),w=pick(pool.length?pool:KOREAN_WORDS);
  return {typeKey:type,stage:st,title:'보고 쓰기',word:w,visual:w,answer:jamo(w),sizes:[...w].map(ch=>jamo(ch).length),noHand:true,keys:JKEY,groups:[{name:'자음',keys:CATCH_JAMO_INITIAL},{name:'모음',keys:CATCH_JAMO_VOWEL},{name:'받침',keys:CATCH_JAMO_FINAL.filter(Boolean)}],example:'보이는 단어를 그대로 입력해요',listen:'보고 써 봐요. '+w+'. '+w+'.'}
 }
 // --- ENGLISH ---
 if(type==='english:case'){const wantUpper=random(2)===0,c=pick(EKEY),ch=wantUpper?c.toUpperCase():c,ex=c==='a'?'B':'A';return q('대문자·소문자 구별',ch,wantUpper?'대문자':'소문자',['대문자','소문자'],{caseCue:ch,example:ex+'=대문자 · '+ex.toLowerCase()+'=소문자',prompt:'보이는 글자가 대문자인지 소문자인지 골라요.'})}
 if(type==='english:recognize'){const c=pick(EKEY),upper=b.age<=4?true:random(2)===0,pool=upper?EKEY.map(x=>x.toUpperCase()):EKEY,ans=upper?c.toUpperCase():c;return q('같은 알파벳을 찾아요',ans,ans,smallKeys(ans,pool,4),{caseSensitive:true,example:'똑같은 알파벳을 눌러요'})}
 if(type==='english:match'){const i=range(0,25),c=EKEY[i];return {typeKey:type,stage:st,title:'같은 글자',visual:c.toUpperCase()+' → □',answer:c,keys:smallKeys(c,EKEY),example:'대문자와 같은 소문자!',prompt:'대문자와 같은 소문자를 찾아요.'}}
 if(type==='english:next'){
  if(b.age<=4){const i=range(1,24),prev=EKEY[i-1].toUpperCase(),c=EKEY[i].toUpperCase(),answer=EKEY[i+1].toUpperCase();return q('다음 알파벳을 찾아요',prev+' → '+c+' → □',answer,smallKeys(answer,EKEY.map(x=>x.toUpperCase()),4),{caseSensitive:true,example:'예: A → B → □',prompt:'다음 알파벳을 찾아요.'})}
  if(b.age>=6&&random(2)===0){const i=range(0,23),a=EKEY[i+1].toUpperCase(),c=EKEY[i+2].toUpperCase(),answer=EKEY[i];return {typeKey:type,stage:st,title:'앞 알파벳 찾기',visual:'□ → '+a+' → '+c,answer,keys:smallKeys(answer,EKEY),example:'순서상 바로 앞 알파벳!',prompt:'빈칸에 들어갈 앞 알파벳을 찾아요.'}}
  const i=range(1,24),prev=EKEY[i-1],c=EKEY[i],answer=EKEY[i+1];
  return {typeKey:type,stage:st,title:'다음 글자',visual:prev.toUpperCase()+' → '+c.toUpperCase()+' → □',answer,keys:smallKeys(answer,EKEY),example:'예: A → B → □',prompt:'다음 알파벳을 찾아요.'}
 }
 if(type==='english:color'){const [icon,w]=pick(ENGLISH_COLORS);return q('무슨 색일까요?',icon,w,smallKeys(w,ENGLISH_COLORS.map(x=>x[1]),b.age<=4?3:4),{example:'보이는 색의 영어 이름을 골라요'})}
 if(type==='english:link'){const avail=ENGLISH_PICTURES.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:ENGLISH_PICTURES);return q('그림에 맞는 영어 단어',item[0],item[1],smallKeys(item[1],ENGLISH_PICTURES.map(x=>x[1]),3),{word:item[1],link:{emoji:item[0],word:item[1]},example:'1단계 단어 → 2단계 첫 글자 (+25%!)',prompt:'그림에 알맞은 영어 단어를 골라요.'})}
 if(type==='english:picture'){const pool=ENGLISH_PICTURES.filter(x=>x[1].length<=(b.age<=5?4:6)&&!avoidWords.includes(x[1])),item=pick(pool.length?pool:ENGLISH_PICTURES),rest=[...item[1].slice(1).toUpperCase()].join(' ');return {typeKey:type,stage:st,title:'첫 알파벳',emoji:item[0],word:item[1],visual:'□ '+rest,answer:item[1][0],keys:b.age<=4?smallKeys(item[1][0],EKEY):EKEY,listen:item[1],lang:'en-US',example:'그림의 맨 앞 알파벳 □ 채우기',prompt:'그림의 영어 단어에서 첫 번째 알파벳을 찾아요.'}}
 if(type==='english:phonics'){const avail=ENGLISH_PHONICS_ITEMS.filter(x=>!avoidWords.includes(x[1])),[emo,w,ans,lbl]=pick(avail.length?avail:ENGLISH_PHONICS_ITEMS);return q('파닉스 '+lbl+' 찾기',w.replace(ans,'□'),ans,smallKeys(ans,EKEY,4),{emoji:emo,word:w,listen:w,lang:'en-US',example:'소리 내어 읽고 첫 소리를 골라요',prompt:w+'. 첫 소리에 맞는 알파벳을 골라요.'})}
 if(type==='english:wordChoice'){const avail=WORD_CHOICE_SETS.filter(x=>!avoidWords.includes(x[1])),item=pick(avail.length?avail:WORD_CHOICE_SETS);return q('그림 보고 영어 단어 고르기',item[3],item[1],[item[1],...item[2]],{emoji:item[0],word:item[1],listen:item[1],lang:'en-US',example:'그림과 비슷한 글자 중 맞는 단어!',prompt:'그림에 알맞은 영어 단어를 골라요.'})}
 if(type==='english:word'){
  // Keep NO Korean prompt so TTS speaks English word (en-US) directly (V127 invariant)
  const pictured=ENGLISH_PICTURES.filter(x=>x[1].length<=(b.age<=5?4:6)&&!avoidWords.includes(x[1])),item=pick(pictured.length?pictured:ENGLISH_PICTURES),w=item[1],i=range(0,w.length-1);
  return {typeKey:type,stage:st,title:'단어 완성',emoji:item[0],word:w,visual:item[2]+' · '+[...w].map((ch,idx)=>idx===i?'□':ch.toUpperCase()).join(' '),answer:w[i],keys:EKEY,listen:w,lang:'en-US',example:'□ 자리에 들어갈 알파벳!'}
 }
 if(type==='english:easyWord'){const avail=EASY_ENGLISH_WORDS.filter(x=>x[1].length<=(b.age<=5?3:5)&&!avoidWords.includes(x[1])),item=pick(avail.length?avail:EASY_ENGLISH_WORDS),w=item[1];return {typeKey:type,stage:st,title:'쉬운 영어 단어 쓰기',emoji:item[0],word:w,visual:item[2],answer:w,fullWord:true,keys:EKEY,keyboard:'en',listen:w,lang:'en-US',example:'□'.repeat(w.length).split('').join(' ')+' · 뜻 보고 전체 입력',prompt:'그림과 뜻을 보고 영어 단어를 모두 입력해요.'}}
 if(type==='english:order'){const pool=ENGLISH_PICTURES.filter(x=>x[1].length<=(b.age<=5?4:6)),[emoji,w]=pick(pool.length?pool:ENGLISH_PICTURES),j=range(0,w.length-2),a=[...w];[a[j],a[j+1]]=[a[j+1],a[j]];const sc=shuffled([...w]).join('');const mixed=sc===w?[...w].reverse().join(''):sc;return q('올바른 글자 순서',emoji+' '+[...mixed].join(' '),w,smallKeys(w,[a.join(''),[...w].reverse().join(''),...ENGLISH_WORDS.filter(x=>x.length===w.length)],4),{word:w,example:'섞인 글자를 바른 순서로!'})}
 if(type==='english:sentence'){const avail=ENGLISH_SENTENCE_ITEMS.filter(x=>!avoidWords.includes(x[2])),[emo,sent,ans,opts]=pick(avail.length?avail:ENGLISH_SENTENCE_ITEMS);return q('영어 짧은 문장 이해',sent,ans,opts,{emoji:emo,word:ans,listen:sent.replace('____',ans),lang:'en-US',example:'그림과 문장을 보고 알맞은 단어!',prompt:'그림을 보고 빈칸에 들어갈 영어 단어를 골라요.'})}
 // --- LOGIC ---
 const shapes=['🔴','🟡','🔵','🟩','🔺','⭐','🔷','🟣'],[sa,sb,sc]=shuffled(shapes);
 if(type==='logic:match')return q('같은 그림을 찾아요',sa,sa,smallKeys(sa,shapes,4),{example:'위 그림과 똑같은 그림!'});
 if(type==='logic:odd'){
  if(b.age<=3){return q('다른 그림을 찾아요',shuffled([sa,sa,sa,sb]).join(' '),sb,[sa,sb,sc],{example:'혼자만 다른 그림을 눌러요'})}
  if(b.age===4&&random(2)===0){return q('다른 그림을 찾아요',shuffled([sa,sa,sa,sb]).join(' '),sb,[sa,sb,sc],{example:'혼자만 다른 그림을 눌러요'})}
  const [group,odd,why]=pick(LOGIC_ODD_CATEGORIES),shown=shuffled([...group,odd]);
  return q('종류가 다른 것 찾기',shown.join(' '),odd,shown,{svgSig:'odd:'+odd+group.join(''),example:'같은 종류끼리 묶어 보세요! ('+why+')',prompt:'종류가 다른 그림 하나를 골라요.'})
 }
 if(type==='logic:pattern'){
  if(b.age<=3){const pat=[sa,sb],seq=[sa,sb,sa,sb,sa];return q('다음 그림을 찾아요',seq.slice(0,4).join(' ')+' □',seq[4],smallKeys(seq[4],shapes,4),{example:'예: 🔴 🔵 🔴 🔵 □'})}
  if(b.age===4){const pat=random(2)?[sa,sb,sc]:[sa,sa,sb],seq=Array.from({length:6},(_,i)=>pat[i%pat.length]),ans=seq.pop();return q('다음 그림을 찾아요',seq.join(' ')+' □',ans,smallKeys(ans,shapes,4),{example:'반복되는 묶음을 찾아 봐요'})}
  if(b.age===5){const pat=pick([[sa,sa,sb],[sa,sb,sb],[sa,sb,sc]]),seq=Array.from({length:7},(_,i)=>pat[i%pat.length]),ans=seq.pop();return q('규칙을 찾고 다음 그림!',seq.join(' ')+' □',ans,smallKeys(ans,shapes,4),{example:'같은 묶음이 반복돼요!',prompt:'반복되는 규칙을 보고 빈칸에 들어갈 그림을 골라요.'})}
  const pat=[sa,sb,sc],seq=Array.from({length:6},(_,i)=>pat[i%pat.length]),slot=pick([2,4,5]),ans=seq[slot];
  return q('규칙 빈칸 채우기',seq.map((x,i)=>i===slot?'□':x).join(' '),ans,smallKeys(ans,shapes,4),{example:'세 개씩 묶어 규칙을 찾아요'})
 }
 if(type==='logic:memory'){
  const len=b.age<=3?2:b.age===4?3:st==='5-1'?3:b.age<=6?4:5,sequence=shuffled(shapes).slice(0,len),ans=sequence.join(' ');
  const opts=[ans,sequence.slice().reverse().join(' '),[...sequence.slice(1),sequence[0]].join(' '),[sequence[1],sequence[0],...sequence.slice(2)].join(' ')].filter((x,i,arr)=>arr.indexOf(x)===i);
  return q('그림 순서 기억하기',ans,ans,opts,{memory:true,example:len+'개 순서를 기억한 뒤 골라요',prompt:'그림 순서를 잘 보고 기억해요.'})
 }
 if(type==='logic:size'){
  if(b.age<=3){const askBig=random(2)===0;return q('더 '+(askBig?'큰':'작은')+' 원을 찾아요','●　⬤',askBig?'큰 원':'작은 원',['작은 원','큰 원'],{sizeChoice:true,example:'두 원의 크기를 비교해요'})}
  if(b.age===4){const rs=shuffled([10,18,26]),labels=['A','B','C'],mode=pick([0,2]),sorted=[...rs].sort((x,y)=>x-y),ans=labels[rs.indexOf(sorted[mode])];return q(mode===0?'가장 작은 원':'가장 큰 원','A·B·C 중 골라요',ans,labels,{svgVisual:buildSizeOrderSvg(rs.map((r,i)=>({label:labels[i],r,color:['#38bdf8','#34d399','#f59e0b'][i]}))),svgSig:'sz3:'+rs.join(',')+mode,example:'세 원의 크기를 비교해요'})}
  const rs=shuffled([8,14,20,26]),labels=['A','B','C','D'],sorted=[...rs].sort((x,y)=>x-y),mode=pick([0,1,2,3]),names=['가장 작은','두 번째로 작은','두 번째로 큰','가장 큰'];
  const ans=labels[rs.indexOf(sorted[mode])];
  return q(names[mode]+' 원 찾기','A·B·C·D 중 골라요',ans,labels,{svgVisual:buildSizeOrderSvg(rs.map((r,i)=>({label:labels[i],r,color:['#60a5fa','#34d399','#fbbf24','#f472b6'][i]}))),svgSig:'sz4:'+rs.join(',')+mode,example:'크기 순서대로 줄 세워 생각해요'})
 }
 if(type==='logic:classify'){
  const set=pick(LOGIC_CLASSIFY_SETS),ti=range(0,2)*2,o1=(ti+2)%6,o2=(ti+4)%6,ans=pick(set[ti+1]),alts=shuffled([...set[o1+1],...set[o2+1]]).slice(0,3);
  return q(set[ti]+' 골라내기',set[ti]+'에 속하는 그림은?',ans,[ans,...alts],{svgSig:'cls:'+set[ti]+ans+alts.join(''),example:'같은 종류의 그림을 찾아요'})
 }
 if(type==='logic:direction'){
  const dirs=[['위',-1,0],['아래',1,0],['왼쪽',0,-1],['오른쪽',0,1]],items=shuffled(['🍎','⭐','⚽','🚗','🐱','🌸']),[dName,dr,dc]=pick(dirs);
  const cells={'1,1':'★'};let ans='';
  for(const [nm,rr,cc] of dirs){const emo=items.shift();cells[(1+rr)+','+(1+cc)]=emo;if(nm===dName)ans=emo}
  return q('★의 '+dName+'에 있는 그림은?','위치를 보고 골라요',ans,[ans,...['위','아래','왼쪽','오른쪽'].filter(x=>x!==dName).map(nm=>{const f=dirs.find(x=>x[0]===nm);return cells[(1+f[1])+','+(1+f[2])]})],{svgVisual:buildGridSvg(3,3,cells),svgSig:'dir:'+dName+ans+cells['0,1'],example:'가운데 ★을 기준으로 찾아봐요'})
 }
 if(type==='logic:spatial'){
  if(b.age>=7&&random(2)===0){
   const presets=[[[0,0,0],[1,0,0]],[[0,0,0],[1,0,0],[0,1,0]],[[0,0,0],[0,0,1],[1,0,0]],[[0,0,0],[1,0,0],[0,1,0],[0,0,1]],[[0,0,0],[1,0,0],[2,0,0],[0,0,1]],[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1]]];
   const blocks=pick(presets),ans=String(blocks.length);
   return q('쌓기나무 개수 세기','숨은 나무까지 모두 몇 개?',ans,smallKeys(ans,['1','2','3','4','5','6'],4),{svgVisual:buildSpatialSvg({kind:'cubes',blocks}),svgSig:'cub:'+blocks.length+JSON.stringify(blocks),example:'아래 숨어 있는 나무도 세어요'})
  }
  const shape=pick(['arrow','L','T']),col=pick(['#0ea5e9','#10b981','#f59e0b','#8b5cf6']);
  if(b.age>=6){const startRot=pick([0,90,180,270]),ansRot=(startRot+90)%360,labels=['A','B','C','D'],rots=shuffled([0,90,180,270]),ans=labels[rots.indexOf(ansRot)];return q('시계 방향 90° 회전','위 도형을 오른쪽으로 돌리면?',ans,labels,{svgVisual:buildSpatialSvg({kind:'single',shape,rot:startRot,color:col})+buildSpatialSvg({kind:'grid',items:rots.map((rot,i)=>({shape,rot,color:col,label:labels[i]}))}),svgSig:'rot90:'+shape+startRot+rots.join(','),example:'오른쪽으로 한 번 돌려 상상해요'})}
  const baseRot=pick([0,90,180,270]),oddRot=(baseRot+pick([90,180,270]))%360,labels=['A','B','C','D'],oddIdx=range(0,3),items=labels.map((label,i)=>({shape,rot:i===oddIdx?oddRot:baseRot,color:col,label}));
  return q('방향이 다른 도형 찾기','A·B·C·D 중 골라요',labels[oddIdx],labels,{svgVisual:buildSpatialSvg({kind:'grid',items}),svgSig:'rot:'+shape+baseRot+oddRot+oddIdx,example:'세 도형과 다른 방향을 찾아요'})
 }
 if(type==='logic:deduce'){
  const pool=LOGIC_DEDUCE_ITEMS.filter(x=>x.min<=(b.age>=6?1:0)),item=pick(pool);
  return q('힌트로 맞히기',item.text,item.ans,item.opts,{svgSig:'ded:'+item.text.slice(0,12),example:'힌트를 차례로 읽어 봐요',prompt:item.text})
 }
 // --- NATURE, SAFETY, SOCIAL, ART (V134 8-domain expansion) ---
 type=normalizeTypeKey(type);
 if(type==='nature:animal'){const [emo,t,ans,opts]=pick(LIFE_NATURE_ITEMS);return q('동물 탐구·분류',t,ans,opts,{emoji:emo,svgSig:'nat:'+ans+t.slice(0,8),prompt:t})}
 if(type==='nature:season'){const [emo,t,ans,opts]=pick(LIFE_SEASON_ITEMS);return q('계절과 날씨',t,ans,opts,{emoji:emo,svgSig:'sea:'+ans+t.slice(0,8),prompt:t})}
 if(type==='nature:plant'){const [emo,t,ans,opts]=pick(NATURE_PLANT_ITEMS);return q('식물과 자람',t,ans,opts,{emoji:emo,svgSig:'plt:'+ans+t.slice(0,8),prompt:t})}
 if(type==='nature:phenomena'){const [emo,t,ans,opts]=pick(NATURE_PHENOMENA_ITEMS);return q('자연현상·과학',t,ans,opts,{emoji:emo,svgSig:'phn:'+ans+t.slice(0,8),prompt:t})}
 if(type==='safety:traffic'){
  const [emoOrLight,t,ans,opts]=pick(LIFE_TRAFFIC_ITEMS),isLight=['red','yellow','green'].includes(emoOrLight);
  return q('교통안전',t,ans,opts,{...(isLight?{svgVisual:buildSpatialSvg({kind:'traffic',light:emoOrLight})}:{emoji:emoOrLight}),svgSig:'trf:'+emoOrLight+ans,prompt:t})
 }
 if(type==='safety:hygiene'){const [emo,t,ans,opts]=pick(LIFE_COMMONSENSE_ITEMS);return q('위생·건강·생활 습관',t,ans,opts,{emoji:emo,svgSig:'com:'+ans+t.slice(0,8),prompt:t})}
 if(type==='safety:tool'){const [emo,t,ans,opts]=pick(LIFE_TOOL_ITEMS);return q('물건의 용도',t,ans,opts,{emoji:emo,svgSig:'tol:'+ans+t.slice(0,8),prompt:t})}
 if(type==='safety:routine'){const [emo,t,ans,opts]=pick(LIFE_ROUTINE_ITEMS);return q('일상생활 순서',t,ans,opts,{emoji:emo,svgSig:'rou:'+ans+t.slice(0,8),prompt:t})}
 if(type==='safety:hazard'){const [emo,t,ans,opts]=pick(SAFETY_HAZARD_ITEMS);return q('위험 상황 판단',t,ans,opts,{emoji:emo,svgSig:'haz:'+ans+t.slice(0,8),prompt:t})}
 if(type==='social:emotion'){const [emo,t,ans,opts]=pick(SOCIAL_EMOTION_ITEMS);return q('감정 이해',t,ans,opts,{emoji:emo,svgSig:'emo:'+ans+t.slice(0,8),prompt:t})}
 if(type==='social:manners'){const [emo,t,ans,opts]=pick(SOCIAL_MANNERS_ITEMS);return q('예절과 질서',t,ans,opts,{emoji:emo,svgSig:'man:'+ans+t.slice(0,8),prompt:t})}
 if(type==='social:empathy'){const [emo,t,ans,opts]=pick(SOCIAL_EMPATHY_ITEMS);return q('배려와 친구 관계',t,ans,opts,{emoji:emo,svgSig:'emp:'+ans+t.slice(0,8),prompt:t})}
 if(type==='social:situation'){const [emo,t,ans,opts]=pick(SOCIAL_SITUATION_ITEMS);return q('상황 판단·사회 역할',t,ans,opts,{emoji:emo,svgSig:'sit:'+ans+t.slice(0,8),prompt:t})}
 if(type==='art:color'){
  const pool=ART_COLOR_ITEMS.filter(x=>x[4]<=(b.age>=5?1:0)),[hex,t,ans,opts]=pick(pool.length?pool:ART_COLOR_ITEMS);
  return q('색깔과 느낌',t,ans,opts,{svgVisual:buildArtSvg({kind:'swatch',hex}),svgSig:'acol:'+ans+hex,prompt:t});
 }
 if(type==='art:shape'){const [cfg,t,ans,opts]=pick(ART_SHAPE_ITEMS);return q('모양과 무늬',t,ans,opts,{svgVisual:buildArtSvg(cfg),svgSig:'ashp:'+ans+t.slice(0,8),prompt:t})}
 if(type==='art:mix'){const [c1,c2,t,ans,opts]=pick(ART_MIX_ITEMS);return q('색 조합(물감 섞기)',t,ans,opts,{svgVisual:buildArtSvg({kind:'mix',c1,c2}),svgSig:'amix:'+ans+c1+c2,example:'두 물감을 섞으면 어떤 색이 될까요?',prompt:t})}
 if(type==='art:express'){const [emo,t,ans,opts]=pick(ART_EXPRESS_ITEMS);return q('그림·음악·창의 표현',t,ans,opts,{emoji:emo,svgSig:'aexp:'+ans+t.slice(0,8),prompt:t})}
 return null;
}
function previewQuestion(typeKey,stage,role='dohu'){
 const nk=normalizeTypeKey(typeKey),spec=QUESTION_CATALOG[nk];if(!spec)return null;
 const st=clampStage(isValidStage(stage)?stage:recommendedAgeStage(role),spec.minStage,spec.maxStage);
 const q=generateQuestionForType(nk,st,role,[]);
 if(!q)return null;
 q.subject=spec.subject;q.level=stageToLegacyLevel(st);q.stage=st;
 return q;
}
function question(role,config={},avoidWords=[],forcedType=null){
 const st=isValidStage(config.stage)?config.stage:(Number(config.level)===2?'5-1':Number(config.level)===1?'3-1':roleStage(role));
 const ft=forcedType?normalizeTypeKey(forcedType):null;
 const type=STUDY_TYPE_KEYS.has(ft)?ft:pick(enabledQuestionTypes(role,{...roleConfig(role),...config,stage:st}));
 return generateQuestionForType(type,st,role,avoidWords);
}
function weightedPickType(role,allowed,cfg){
 if(!allowed.length)return null;
 const weights=allowed.map(k=>effectiveTypeConfig(role,k,cfg)?.weight||100);
 const total=weights.reduce((s,w)=>s+w,0);
 if(total<=0)return pick(allowed);
 let r=Math.random()*total;
 for(let i=0;i<allowed.length;i++){r-=weights[i];if(r<=0)return allowed[i]}
 return allowed[allowed.length-1];
}
const Q_HISTORY='familyRaidQuestionHistoryV2';
function freshQuestion(role,previous,mode=battle?(battle.mode||(battleRoles().length===1?'solo':'cooperative')):'cooperative',repeatType=false){
 const cfg=roleConfig(role),all=read(Q_HISTORY,{}),history=Array.isArray(all[role])?all[role]:[];
 const forcedType=repeatType?inferTypeKey(previous):null,enabled=enabledQuestionTypes(role,cfg),subjects=[...new Set(enabled.map(k=>STUDY_TYPES[k][0]))],previousSubjects=history.slice(-2).map(q=>q.subject);
 const subject=forcedType?STUDY_TYPES[forcedType][0]:pick(subjects.filter(s=>!previousSubjects.includes(s)).length?subjects.filter(s=>!previousSubjects.includes(s)):subjects);
 const allowed=enabled.filter(k=>STUDY_TYPES[k][0]===subject);
 const effForced=forcedType?effectiveTypeConfig(role,forcedType,cfg):null;
 const baseStage=forcedType&&isValidStage(previous?.stage)?previous.stage:(effForced?effForced.stage:cfg.stage);
 const level=forcedType&&[1,2].includes(previous?.level)?previous.level:stageToLegacyLevel(baseStage);
 const limit=subject==='math'?7:24,recent=history.filter(q=>q.subject===subject).slice(-limit);
 const avoid=[...recent.map(q=>q.word).filter(Boolean),...(previous?.word?[previous.word]:[])];
 const signature=q=>q.svgSig?q.typeKey+':'+q.svgSig:q.word?'word:'+q.word:q.clockHour?'clock:'+q.clockHour+':'+(q.clockMinute||0):q.title+':'+q.visual+':'+String(q.answer).toLowerCase();
 const basicSig=q=>q.word?'word:'+q.word:q.title+':'+q.visual+':'+String(q.answer).toLowerCase();
 const prior=previous?signature(previous):null,priorBasic=previous?basicSig(previous):null,prevType=!forcedType?inferTypeKey(previous):null;
 const isSecret=!!(battle?.secretRoom&&mode==='cooperative');
 let q,alternate=null;
 const wantHand=forcedType&&previous?.hand===true&&mode!=='solo';
 for(let i=0;i<80;i++){
  const chosenType=forcedType||weightedPickType(role,allowed,cfg);
  const eff=effectiveTypeConfig(role,chosenType,cfg);
  const rawStage=forcedType&&isValidStage(previous?.stage)?previous.stage:(eff?eff.stage:baseStage);
  let qStage=rawStage,secretBoost=0;
  if(isSecret){
   if(forcedType&&isValidStage(previous?.stage)){qStage=previous.stage;secretBoost=Number(previous.secretBoost||0)}
   else{
    const meta=QUESTION_CATALOG[chosenType],minIdx=meta?stageIndex(meta.minStage):0,maxIdx=meta?stageIndex(meta.maxStage):CURRICULUM_STAGES.length-1;
    const rawIdx=Math.max(minIdx,Math.min(maxIdx,stageIndex(rawStage)));
    const step=random(2)?2:1,boostedIdx=Math.min(maxIdx,rawIdx+step);
    qStage=stageByIndex(boostedIdx)||rawStage;
    secretBoost=Math.max(0,boostedIdx-rawIdx);
   }
  }
  q=question(role,{...cfg,subject,level:stageToLegacyLevel(qStage),stage:qStage},avoid,chosenType);
  if(!q)continue;
  q.stage=qStage;if(secretBoost>0)q.secretBoost=secretBoost;
  if(prior===signature(q)||(priorBasic&&basicSig(q)===priorBasic))continue;
  if(wantHand&&q.noHand&&i<60){alternate=alternate||q;continue}
  if(prevType&&q.typeKey===prevType&&i<20){alternate=alternate||q;continue}
  alternate=q;if(!recent.some(r=>r.key===signature(q)))break
 }
 if((!q||prior===signature(q)||(priorBasic&&basicSig(q)===priorBasic))&&alternate)q=alternate;
 q.subject=subject;q.level=forcedType&&[1,2].includes(previous?.level)?previous.level:stageToLegacyLevel(q.stage||baseStage);if(!isValidStage(q.stage))q.stage=baseStage;
 const def=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu;
 const tEff=effectiveTypeConfig(role,q.typeKey,cfg);
 const inputModeOverride=tEff?.inputMode||null;
 const isLadderType=HANGUL_LADDER_TYPES.has(q.typeKey)||ENGLISH_LADDER_TYPES.has(q.typeKey);
 const ladderAge=stageAge(q.stage);
 const inMinhuLadder=(role==='minhu'||inputModeOverride==='guided')&&isLadderType&&ladderAge<=4;
 const handRatio=mode==='solo'||inputModeOverride==='choice'||inputModeOverride==='guided'?0:(inputModeOverride==='hand'?100:clampRatio(tEff?.handRatio??cfg.handRatio,def.handRatio));
 const traceRatio=inputModeOverride==='choice'||inputModeOverride==='hand'?0:(inputModeOverride==='guided'?100:clampRatio(tEff?.traceRatio??cfg.traceRatio,def.traceRatio));
 const handEligible=mode!=='solo'&&((!q.choiceOnly&&!q.noHand)||(q.typeKey==='math:clock'&&!q.clockMinute)||(inMinhuLadder&&['3-3','4-1','4-2','4-3'].includes(q.stage)&&!q.noHand));
 const canHand=handRatio>0&&handEligible;
 if(forcedType&&typeof previous?.hand==='boolean'){
  q.hand=handEligible&&previous.hand;
 }else if(canHand){
  const recentWin=history.slice(-10);
  const recentElig=recentWin.filter(h=>h.handElig);
  const recentHand=recentWin.filter(h=>h.hand).length;
  if(handRatio>=100)q.hand=true;
  else if(recentWin.length>=5&&recentHand===0&&handRatio>=20)q.hand=true;
  else if(recentElig.length>=2&&(recentHand/recentWin.length)<(handRatio/100)-0.12)q.hand=true;
  else q.hand=random(100)<handRatio;
 }else q.hand=false;
 if(q.hand&&q.typeKey==='math:clock'&&!q.clockMinute){q.choiceOnly=false;q.answer=String(q.clockHour);q.keys=NKEY;q.clockMode='hand';q.prompt='시계를 보고 몇 시인지 숫자로 써 보세요.'}
 const traceEligible=!q.hand&&(!!traceTarget(q)||q.typeKey==='english:link');
 const canTrace=traceRatio>0&&traceEligible;
 if(forcedType&&typeof previous?.trace==='boolean'){
  q.trace=traceEligible&&previous.trace;
 }else if(canTrace){
  const recentWin=history.slice(-12);
  const recentElig=recentWin.filter(h=>h.traceElig);
  const recentTrace=recentWin.filter(h=>h.trace).length;
  if(traceRatio>=100)q.trace=true;
  else if(recentWin.length>=8&&recentTrace===0&&traceRatio>=10)q.trace=true;
  else if(recentElig.length>=2&&(recentTrace/recentWin.length)<(traceRatio/100)-0.08)q.trace=true;
  else q.trace=random(100)<traceRatio;
 }else q.trace=false;
 // V134 Minhu 6-stage Hangul/English writing ladder (3-1 directTrace .. 4-3 wordWrite).
 // Guarantees NO unguided blank writing on Minhu 3-1 and uppercase-only English writing.
 if(role==='minhu'&&q.subject==='english'&&isLadderType&&/^[a-z]$/.test(String(q.answer||''))&&(q.hand||q.trace||inputModeOverride==='guided')){
  q.answer=String(q.answer).toUpperCase();q.caseSensitive=false;q.upperTrace=true;
 }
 if(inMinhuLadder){
  const forceGuidedWrite=inputModeOverride==='guided';
  const stageKey=q.stage;
  const allowLadderHand=mode!=='solo'&&!q.noHand&&q.typeKey!=='english:link';
  if(stageKey==='3-1'&&role==='minhu'&&(q.hand||q.trace||forceGuidedWrite)){
   q.hand=false;q.trace=true;q.directTrace=true;q.writeMode='directTrace';
  }else if(stageKey==='3-1'&&(q.trace||forceGuidedWrite)){
   q.hand=false;q.trace=true;q.directTrace=true;q.writeMode='directTrace';
  }else if(stageKey==='3-2'&&(q.trace||forceGuidedWrite)){
   q.hand=false;q.trace=true;q.directTrace=false;q.writeMode='choiceTrace';
  }else if(stageKey==='3-3'&&(q.trace||q.hand||forceGuidedWrite)){
   const tgt=traceTarget(q);
   if(tgt&&q.typeKey!=='english:link'){q.copyModel=tgt.join('');q.writeMode='copyModel';if(mode!=='solo'){q.hand=true;q.trace=false;q.directTrace=false}else{q.hand=false;q.trace=false;q.directTrace=false}}
  }else if(stageKey==='4-1'&&(q.trace||q.hand||forceGuidedWrite)){
   q.writeMode='hintWrite';
   q.writeHint=q.subject==='english'?(q.emoji?q.emoji+' 영어 첫 소리를 떠올려 대문자로 써 봐요':'알파벳 순서와 소리를 떠올려 써 봐요'):(q.emoji?q.emoji+' 소리를 천천히 말하며 빈칸 글자를 써 봐요':'빈칸의 자음·모음 모양을 떠올려 써 봐요');
   if(allowLadderHand){q.hand=true;q.trace=false;q.directTrace=false}
  }else if(stageKey==='4-2'&&(q.trace||q.hand||forceGuidedWrite)){
   q.writeMode='freeWrite';
   if(allowLadderHand){q.hand=true;q.trace=false;q.directTrace=false}
  }else if(stageKey==='4-3'&&(q.trace||q.hand||forceGuidedWrite)){
   q.writeMode='wordWrite';
   if(allowLadderHand){q.hand=true;q.trace=false;q.directTrace=false}
  }
  if(forcedType&&previous?.directTrace&&q.trace)q.directTrace=true;
 }
 if(role==='minhu'&&q.stage==='3-1'&&isLadderType&&q.hand){
  q.hand=false;q.trace=true;q.directTrace=true;q.writeMode='directTrace';
 }
 // Keep english:link stage 1 as choice first before stage 2 tracing
 if(q.typeKey==='english:link'){q.hand=false;if(q.directTrace){q.directTrace=false;q.writeMode='choiceTrace'}}
 // Ensure uppercase English answers still match lowercase handwriting recognizer output.
 if(q.hand&&q.subject==='english'&&q.typeKey!=='english:match'){q.caseSensitive=false;if(role==='minhu')q.upperTrace=true}
 if(role==='dohu'&&subject==='hangul'&&!q.choiceOnly){q.keyboard='ko';if(q.sizes){q.answer=expandKeys(jamo(q.word));q.sizes=[...q.word].map(c=>expandKeys(jamo(c)).length)}else if(q.task)q.answer=expandKeys(q.task.expected);else if(q.jamoPool)q.answer=expandKeys(q.answer)}
 if(role==='dohu'&&subject==='english'&&!q.choiceOnly)q.keyboard='en';
 all[role]=[...history,{subject,key:signature(q),word:q.word||'',hand:q.hand,handElig:canHand,trace:q.trace,traceElig:canTrace}].slice(-96);try{localStorage.setItem(Q_HISTORY,JSON.stringify(all))}catch{}return q
}
function inferTypeKey(q){if(q?.typeKey){const nk=normalizeTypeKey(q.typeKey);if(STUDY_TYPE_KEYS.has(nk))return nk}if(!q?.subject)return null;if(q.subject==='math')return q.title==='개수 세기'?'math:count':q.title==='빈칸 채우기'?'math:blank':'math:calc';if(q.subject==='hangul')return q.sizes?'hangul:word':'hangul:jamo';if(q.subject==='english')return q.title==='같은 글자'?'english:match':q.title==='다음 글자'?'english:next':'english:word';return null}
function readStudyLog(role){const all=read(STUDY_LOG,{});return Array.isArray(all[role])?all[role]:[]}
function appendStudyLog(role,entry){try{const all=read(STUDY_LOG,{});const list=Array.isArray(all[role])?all[role]:[];list.push(entry);all[role]=list.slice(-600);localStorage.setItem(STUDY_LOG,JSON.stringify(all))}catch{}}
function recordStudyAttempt(cur,role,p,{solved=false,skipped=false,autoSkip=false}={}){
 if(!cur||!p?.q||!ROLES.includes(role))return;
 const k=inferTypeKey(p.q);if(!k)return;
 const s=STUDY_TYPES[k][0],st=isValidStage(p.q.stage)?p.q.stage:roleStage(role),l=p.q.level===2?2:stageToLegacyLevel(st),h=(p.traceUsed||p.tracePhase||!!p.q.directTrace)?2:(!!p.q.hand&&cur.mode!=='solo'&&(cur.roles||[]).length>1?1:0);
 const now=Date.now(),ms=Math.max(0,Math.min(180000,Math.round(now-(p.qAt||now)))),w=Math.max(0,Math.min(20,Number(p.wrong||0)));
 const re=Math.max(0,Math.min(20,Number(p.recogFail||0))),eu=Math.max(0,Math.min(20,Number(p.recogUncertain||0)));
 cur.study||={};cur.study[role]||={};
 const bk=k+'|'+st+'|'+h;
 const b=cur.study[role][bk]||(cur.study[role][bk]={s,k,l,st,h,n:0,ok:0,sk:0,w:0,re:0,eu:0,ms:0,maxMs:0});
 b.n++;if(solved)b.ok++;else if(skipped)b.sk++;b.w+=w;b.re+=re;b.eu+=eu;b.ms+=ms;b.maxMs=Math.max(b.maxMs,ms);
 appendStudyLog(role,{at:now,v:APP_VERSION,battleId:cur.id||'',mode:cur.mode||((cur.roles||[]).length===1?'solo':'cooperative'),s,k,label:STUDY_TYPES[k][1],l,st,h,solved:!!solved,skipped:!!skipped,autoSkip:!!autoSkip,w,re,eu,ms});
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
  try{addEvent(r,'study',{mode,v:APP_VERSION,stats},cur.id+'-study')}catch(e){console.warn('Study not saved',e)}
 }
}
function studyInputLabel(h){return h===2?'따라 쓰기':h===1?'손글씨':'선택·키패드'}
function studyStatus(b){const valid=Math.max(0,b.n-(b.sk||0)),acc=valid?b.ok/valid:0,avgSec=valid?b.ms/valid/1000:0,avgW=valid?b.w/valid:0;if(!valid)return ['ok','넘김 위주'];if(acc<0.65||avgW>=0.9||avgSec>=16)return ['hard','어려움'];if(acc>=0.88&&avgW<=0.2&&avgSec<=7.5)return ['easy','쉬움'];return ['ok','적정']}
function recommendTypeStage(role,typeKey,stage,studyObj=profile(role).study){
 const nk=normalizeTypeKey(typeKey),spec=QUESTION_CATALOG[nk];if(!spec||!isValidStage(stage))return {ready:false,status:'hold',action:'hold',currentStage:stage,targetStage:stage,valid:0,ok:0,sk:0,w:0,re:0,eu:0,acc:0,avgSec:0,reason:'유형 정보를 확인하지 못했어요.'};
 let valid=0,ok=0,sk=0,w=0,re=0,eu=0,ms=0,budgetMsSum=0;
 if(studyObj?.byTypeStage instanceof Map){
  const hit=studyObj.byTypeStage.get(nk+'|'+stage);
  if(hit){valid=hit.valid;ok=hit.ok;sk=hit.sk;w=hit.w;re=hit.re;eu=hit.eu;ms=hit.ms;budgetMsSum=hit.budgetMsSum}
 }else{
  const eventsList=(studyObj?.allEvents||[]).filter(ev=>Number(ev.v)>=131).slice().reverse();
  const budgets=spec.speedBudgetSec||{choice:10,hand:16,trace:18};
  for(const ev of eventsList){
   for(const x of ev.stats||[]){
    if(normalizeTypeKey(x.k)!==nk||x.st!==stage)continue;
    const v=Math.max(0,x.n-(x.sk||0)),mk=x.h===2?'trace':x.h===1?'hand':'choice';
    valid+=v;ok+=x.ok;sk+=(x.sk||0);w+=x.w;re+=(x.re||0);eu+=(x.eu||0);ms+=x.ms;budgetMsSum+=v*((budgets[mk]||12)*1000);
   }
   if(valid>=20)break;
  }
 }
 if(valid<20)return {ready:false,status:'hold',action:'hold',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc:valid?ok/valid:0,avgSec:valid?ms/valid/1000:0,reason:'유효 표본 부족 ('+valid+'/20문제, V131+ 동일 난이도·건너뛰기 제외)'};
 const acc=ok/valid,avgMs=ms/valid,avgSec=avgMs/1000,budgetSec=(budgetMsSum/valid)/1000,recogTotal=re+eu;
 if(acc>=0.90&&avgMs<=budgetMsSum/valid){
  const next=clampStage(stepStage(stage,1),spec.minStage,spec.maxStage);
  if(next===stage)return {ready:false,status:'keep',action:'keep',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'% · 평균 '+avgSec.toFixed(1)+'초(기준 '+budgetSec.toFixed(0)+'초) — 이미 최고 단계('+stage+')예요.'};
  return {ready:true,status:'up',action:'up',currentStage:stage,targetStage:next,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'% · 평균 '+avgSec.toFixed(1)+'초(기준 '+budgetSec.toFixed(0)+'초)로 안정적 → '+next+' 한 단계 상향 추천'};
 }
 if(acc>=0.90)return {ready:false,status:'keep',action:'keep',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'%지만 평균 '+avgSec.toFixed(1)+'초(기준 '+budgetSec.toFixed(0)+'초)로 풀이 속도가 느려 현재 단계 유지를 추천해요.'};
 if(acc>=0.70)return {ready:false,status:'keep',action:'keep',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'% · 적정 범위(70~89%) — 현재 단계('+stage+') 유지'};
 if(recogTotal>0&&(recogTotal/Math.max(1,w)>=0.45||((ok+re)/valid)>=0.70)){
  return {ready:false,status:'keep',action:'keep',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'%지만 손글씨 인식 오류/구분불가('+recogTotal+'회) 비중이 높아 하향을 보류하고 유지를 추천해요.'};
 }
 const prev=clampStage(stepStage(stage,-1),spec.minStage,spec.maxStage);
 if(prev===stage)return {ready:false,status:'keep',action:'keep',currentStage:stage,targetStage:stage,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'% · 이미 기초 단계('+stage+')라 유지하며 연습을 권장해요.'};
 return {ready:true,status:'down',action:'down',currentStage:stage,targetStage:prev,valid,ok,sk,w,re,eu,acc,avgSec,reason:'정답률 '+Math.round(acc*100)+'% · 오답 부담(70% 미만) — '+prev+' 한 단계 하향 검토 추천'};
}
function computeTuningRecommendation(study){
 const src=study?.currentVersion?.totals?.n>=5?{data:study.currentVersion,label:'현재 버전(V'+APP_VERSION+') 기준'}:study?.recent20?.totals?.n>=5?{data:study.recent20,label:'최근 20회 기준'}:{data:study,label:'전체 누적 기준'};
 const t=src.data?.totals||{n:0,ok:0,sk:0,w:0,ms:0,maxMs:0};
 const weak=(src.data?.buckets||[]).filter(b=>b.n>=2).map(b=>({...b,acc:b.ok/b.n,avgSec:b.ms/b.n/1000,avgW:b.w/b.n,score:(1-b.ok/b.n)*100+(b.w/b.n)*35+Math.min(30,b.ms/b.n/1000)})).sort((a,b)=>b.score-a.score).slice(0,2);
 if(t.n<5)return {ready:false,sourceLabel:src.label,counterScale:1.4,attackScale:1.2,accuracy:t.n?t.ok/t.n:0,avgSec:t.n?t.ms/t.n/1000:0,avgWrong:t.n?t.w/t.n:0,weak,reason:'정확한 추천을 위해 최소 5문제 이상 풀어야 해요. (현재 '+t.n+'문제)'+(study?.unrecordedCount?' · V128 이전 미기록 '+study.unrecordedCount+'문제는 과도한 하향 방지를 위해 우선 반영하지 않아요.':'')};
 const accuracy=t.ok/t.n,avgSec=t.ms/t.n/1000,avgWrong=t.w/t.n;
 let counterScale=1,attackScale=1;const notes=[src.label+'으로 분석했어요.'];
 if(src.label==='전체 누적 기준'&&study?.unrecordedCount)notes.push('(이전 미기록 '+study.unrecordedCount+'문제 포함 — V'+APP_VERSION+'에서 5문제 이상 풀면 최신 결과로 전환해요.)');
 if(avgSec>=18||accuracy<0.55){counterScale=1.4;notes.push('풀이 시간이 길거나 오답이 많아 반격 간격을 +40% 늘리면 여유로워요.')}
 else if(avgSec>=14||accuracy<0.68){counterScale=1.2;notes.push('풀이 시간을 고려해 반격 간격을 +20% 늘리는 걸 추천해요.')}
 else if(avgSec>=11||accuracy<0.78){counterScale=1.1;notes.push('반격 간격을 +10% 늘리면 안정적으로 풀 수 있어요.')}
 else if(avgSec<=5.5&&accuracy>=0.92&&avgWrong<=0.15){counterScale=0.8;notes.push('매우 빠르고 정확해 반격 간격을 -20% 줄여도 좋아요.')}
 else if(avgSec<=7.5&&accuracy>=0.86&&avgWrong<=0.25){counterScale=0.9;notes.push('풀이 속도가 빨라 반격 간격을 -10% 줄여 긴장감을 높일 수 있어요.')}
 else notes.push('현재 반격 간격이 적정해요.');
 if(accuracy<0.62||avgWrong>=0.9){attackScale=1.2;notes.push('오답 부담이 커서 공격력을 +20% 높이거나 난이도를 낮춰 보세요.')}
 else if(accuracy<0.76||avgWrong>=0.5){attackScale=1.1;notes.push('공격력을 +10% 높이면 보스 처치가 더 즐거워져요.')}
 else if(accuracy>=0.92&&avgSec<=7){attackScale=0.85;notes.push('정답률과 속도가 높아 공격력을 -15% 낮추거나 단계를 올려 보세요.')}
 else if(accuracy>=0.86&&avgSec<=9){attackScale=0.9;notes.push('조금 더 도전감을 주려면 공격력을 -10% 낮출 수 있어요.')}
 else notes.push('현재 공격력이 균형 잡혀 있어요.');
 return {ready:true,sourceLabel:src.label,counterScale,attackScale,accuracy,avgSec,avgWrong,weak,reason:notes.join(' ')};
}
function studyExportData(role){
 const p=profile(role),cfg=roleConfig(role),rec=computeTuningRecommendation(p.study);
 const typeRecommendations={};
 for(const k of STUDY_TYPE_KEYS){const eff=effectiveTypeConfig(role,k,cfg);typeRecommendations[k]=recommendTypeStage(role,k,eff.stage,p.study)}
 return {exportedAt:new Date().toISOString(),appVersion:APP_VERSION,role,name:NAMES[role],level:p.level,wins:p.wins,stage:cfg.stage,recommendedAgeStage:recommendedAgeStage(role),difficulty:roleDifficulty(role),handRatio:cfg.handRatio,traceRatio:cfg.traceRatio,questionTypes:cfg.questionTypes,typeOverrides:cfg.typeOverrides,raidBalance:{solo:effectiveRaidBalance('solo',[role]),cooperative:effectiveRaidBalance('cooperative')},raidStarBalance:{solo:Object.fromEntries(RAID_STAR_IDS.map(n=>[n,effectiveRaidStarBalance('solo',n,[role])])),cooperative:Object.fromEntries(RAID_STAR_IDS.map(n=>[n,effectiveRaidStarBalance('cooperative',n)]))},tuning:roleTuning(role),recommendation:rec,typeRecommendations,syncedSummary:p.study,localRecentLog:readStudyLog(role)};
}
function studyCsv(role){
 const data=studyExportData(role),esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const lines=[['구분','과목','문제유형','세부난이도','기존난이도','입력방식','시도수','정답수','정답률(%)','오답수','인식실패','구분불가','평균오답','넘기기','평균시간(초)','최대시간(초)'].map(esc).join(',')];
 for(const b of data.syncedSummary.buckets){
  lines.push(['유형별통계',SUBJECT_NAMES[b.s]||b.s,b.label,b.st||'미기록',b.l===1?'쉬움':'기본',studyInputLabel(b.h),b.n,b.ok,b.n?Math.round(b.ok*100/b.n):0,b.w,b.re||0,b.eu||0,b.n?(b.w/b.n).toFixed(2):'0.00',b.sk,b.n?(b.ms/b.n/1000).toFixed(2):'0.00',(b.maxMs/1000).toFixed(2)].map(esc).join(','));
 }
 if(data.localRecentLog.length){
  lines.push('');
  lines.push(['개별기록시각','앱버전','모드','과목','문제유형','세부난이도','입력방식','결과','오답수','인식실패','구분불가','풀이시간(초)'].map(esc).join(','));
  for(const row of data.localRecentLog){
   lines.push([new Date(row.at).toISOString(),row.v?'V'+row.v:'미기록',row.mode==='solo'?'1인':'협동',SUBJECT_NAMES[row.s]||row.s,row.label,row.st||(row.l===1?'쉬움':'기본'),studyInputLabel(row.h),row.solved?'정답':row.autoSkip?'3회오답스킵':row.skipped?'넘기기':'미완료',row.w,row.re||0,row.eu||0,(row.ms/1000).toFixed(2)].map(esc).join(','));
  }
 }
 return '\uFEFF'+lines.join('\n');
}
function raidQuestionSpeech(q,useHand,useTrace=false){
 if(useTrace||q.directTrace)return {text:q.typeKey==='english:next'?(q.title?.includes('앞')?'앞 알파벳을 회색 글자 위로 따라 써 보세요.':'다음 알파벳을 회색 글자 위로 따라 써 보세요.'):'회색 글자를 천천히 따라 써 보세요.',lang:'ko-KR'};
 if(useHand&&q.copyModel)return {text:'위에 있는 예시 글자를 보고 똑같이 써 보세요.',lang:'ko-KR'};
 let text=q.prompt||q.listen,lang=q.prompt?'ko-KR':q.lang||'ko-KR';
 if(q.typeKey==='english:next'){if(q.title.includes('앞'))text=useHand?(q.upperTrace?'앞 알파벳을 대문자로 써 보세요.':'앞 알파벳을 소문자로 써 보세요.'):'빈칸에 들어갈 앞 알파벳을 찾아요.';else text=useHand?(q.upperTrace?'다음 알파벳을 대문자로 써 보세요.':'다음 알파벳을 소문자로 써 보세요.'):'다음 알파벳을 찾아요.';lang='ko-KR'}
 if(q.typeKey==='english:recognize'&&useHand)return {text:'보이는 알파벳 대문자를 빈칸에 써 보세요.',lang:'ko-KR'};
 if(q.typeKey==='english:match'){text=useHand?'대문자와 같은 소문자를 써 보세요.':'대문자와 같은 소문자를 찾아요.';lang='ko-KR'}
 if(q.typeKey==='english:case'){text='보이는 글자가 대문자인지 소문자인지 골라요.';lang='ko-KR'}
 if(q.typeKey==='english:wordChoice'){text='그림에 알맞은 영어 단어를 골라요.';lang='ko-KR'}
 if(q.typeKey==='math:clock'){text=useHand&&!q.clockMinute?'시계를 보고 몇 시인지 숫자로 써 보세요.':'시계가 몇 시인지 골라요.';lang='ko-KR'}
 if(q.typeKey==='english:word'&&!q.prompt){return {text:q.listen||q.word||'',lang:'en-US'}}
 if(q.choiceOnly&&!useHand)return {text:text||q.title||'알맞은 답을 골라요.',lang};
 if(useHand)switch(inferTypeKey(q)){
  case 'math:count':text='동그라미가 몇 개인지 세고 숫자를 써 보세요.';break;
  case 'math:compare':text=q.title.includes('작은')?'두 수 중에서 더 작은 숫자를 써 보세요.':'두 수 중에서 더 큰 숫자를 써 보세요.';break;
  case 'math:order':text='빈칸에 알맞은 숫자를 써 보세요.';break;
  case 'math:seq':text='숫자 규칙을 보고 빈칸에 알맞은 숫자를 써 보세요.';break;
  case 'math:mul':text=q.title==='묶어 세기'?'묶음을 보고 모두 몇 개인지 숫자를 써 보세요.':'곱셈을 계산해서 알맞은 숫자를 써 보세요.';break;
  case 'math:picture':text=q.title.includes('빼기')?'그림을 빼고 남은 수를 써 보세요.':'그림을 더하고 모두 몇 개인지 써 보세요.';break;
  case 'math:wordProblem':text=(q.visual||'')+' 알맞은 숫자를 써 보세요.';break;
  case 'math:calc':case 'math:blank':text='빈칸에 알맞은 숫자를 써 보세요.';break;
  case 'english:match':text='대문자와 같은 소문자를 써 보세요.';break;
  case 'english:next':text=q.title.includes('앞')?(q.upperTrace?'앞 알파벳을 대문자로 써 보세요.':'앞 알파벳을 소문자로 써 보세요.'):(q.upperTrace?'다음 알파벳을 대문자로 써 보세요.':'다음 알파벳을 소문자로 써 보세요.');break;
  case 'english:picture':text=q.upperTrace?'그림의 첫 알파벳을 대문자로 써 보세요.':'그림의 첫 알파벳을 써 보세요.';break;
  case 'english:easyWord':text='그림과 뜻을 보고 영어 단어를 한 글자씩 써 보세요.';break;
  case 'hangul:jamo':text=q.word+'. 빈칸에 맞는 글자를 써 보세요. '+q.word+'.';break;
  case 'hangul:emoji':text=q.task?(q.word+'. 그림을 보고 빈칸에 맞는 글자를 써 보세요.'):'그림을 보고 알맞은 단어를 써 보세요.';break;
  case 'hangul:easyWord':text='그림을 보고 쉬운 한글 단어를 한 글자씩 써 보세요.';break;
  case 'hangul:initial':text=q.sizes?'초성 힌트를 보고 알맞은 단어를 써 보세요.':(q.word+'. 첫 번째 자음을 써 보세요.');break;
 }
 return {text:text||q.title||'문제를 풀어 보세요.',lang}
}
function maybeAutoSpeak(role){
 if(!battle||battle.phase!=='battle')return;
 const p=battle.players?.[role];if(!p?.q)return;
 const useHand=!!p.q.hand&&battleRoles().length>1&&battle.mode!=='solo',useTrace=!!p.tracePhase||(!!p.q.directTrace&&!!traceTarget(p.q));
 const modeTag=useTrace?'T':useHand?'H':'C',key=role+':'+(inferTypeKey(p.q)||p.q.title)+':'+modeTag;
 battle.spokenTypes||=new Set();
 if(battle.spokenTypes.has(key))return;
 const synth=window.speechSynthesis;
 if(!synth||raidSpeech||synth.speaking||synth.pending)return;
 const spoken=raidQuestionSpeech(p.q,useHand,useTrace);
 if(spoken.text&&say(spoken.text,spoken.lang,role,p.q))battle.spokenTypes.add(key);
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
function sound(kind){try{ac||=new (window.AudioContext||window.webkitAudioContext)();ac.resume();const t=ac.currentTime;if(kind==='vault'){const notes=[392,523.25,659.25,783.99,1046.5,1318.5];notes.forEach((f,i)=>{const o=ac.createOscillator(),g=ac.createGain();o.connect(g);g.connect(ac.destination);o.type=i>=4?'triangle':'sine';const at=t+i*0.13;o.frequency.setValueAtTime(f,at);o.frequency.exponentialRampToValueAtTime(f*1.03,at+0.28);g.gain.setValueAtTime(.07,at);g.gain.exponentialRampToValueAtTime(.001,at+0.36);o.start(at);o.stop(at+0.38)});return}const o=ac.createOscillator(),g=ac.createGain();o.connect(g);g.connect(ac.destination);o.type=kind==='special'?'triangle':'sine';o.frequency.setValueAtTime(kind==='special'?240:420,t);o.frequency.exponentialRampToValueAtTime(kind==='special'?880:180,t+.18);g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.001,t+.28);o.start(t);o.stop(t+.3)}catch{}}
function tap(text,fn,cls=''){const b=$r('button',cls,text);b.type='button';const pointers=new Map();b.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,[e.clientX,e.clientY])});b.addEventListener('pointercancel',e=>pointers.delete(e.pointerId));b.addEventListener('lostpointercapture',e=>pointers.delete(e.pointerId));b.addEventListener('pointerup',e=>{const start=pointers.get(e.pointerId);pointers.delete(e.pointerId);if(b.disabled||start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>14)return;e.preventDefault();fn()});b.addEventListener('click',e=>{if(e.detail===0&&!b.disabled)fn()});return b}
let root=null,session=0,battle=null,selected={},busy=false,previewBoss=null,bossOptions=[],previewBusy=false,previewError='',raidSelecting=false,ready={},rosterScroll={},paneState={dohu:{view:'trainer'},minhu:{view:'trainer'}},paneScroll={},attackTimer=0,traitObserver=null,oldViewport=null,settingsBack=null;
function resetPaneState(){paneState={dohu:{view:'trainer'},minhu:{view:'trainer'}};paneScroll={}}
function fullscreenActive(){return !!(document.fullscreenElement||document.webkitFullscreenElement)}
function updateFullscreenButtons(){for(const b of document.querySelectorAll?.('[data-family-fullscreen]')||[]){const active=fullscreenActive();b.textContent=b.id==='familyFullscreen'?(active?'⤢':'⛶'):(active?'⤢ 전체화면 해제':'⛶ 전체화면');b.setAttribute('aria-label',active?'전체화면 해제':'전체화면');b.setAttribute('aria-pressed',String(active))}}
async function toggleFullscreen(){try{if(fullscreenActive()){const exit=document.exitFullscreen||document.webkitExitFullscreen;if(!exit)throw Error();await exit.call(document)}else{const el=document.documentElement,request=el.requestFullscreen||el.webkitRequestFullscreen;if(!request)throw Error();await request.call(el)}updateFullscreenButtons()}catch{alert('현재 브라우저에서는 전체화면을 지원하지 않아요. 브라우저의 전체화면 또는 홈 화면에 추가 기능을 이용해 주세요.')}}
document.addEventListener?.('fullscreenchange',updateFullscreenButtons);document.addEventListener?.('webkitfullscreenchange',updateFullscreenButtons);const fullMain=document.querySelector?.('#familyFullscreen');if(fullMain){fullMain.onclick=toggleFullscreen;updateFullscreenButtons()}
function shell(title,onSettings=null){if(title!=='협동 전투')stopRaidSpeech();if(title!=='기기 연결 · 부모 설정'&&title!=='부모 확인'&&!title.endsWith('학습 통계 · 백데이터'))parentUnlocked=false;root.classList.toggle('raidSolo',battle?battleRoles().length===1:raidMode()==='solo');traitObserver?.disconnect();traitObserver=null;root.classList.toggle('raidBattleScreen',title==='협동 전투');root.classList.toggle('raidSelectionScreen',title==='출전 포켓몬 선택');root.classList.toggle('raidBossBoardMode',title==='레이드 보스 선택');root.classList.toggle('raidCaptureMode',title==='레이드 승리 · 각자 포획');root.classList.toggle('raidEntryMode',title==='협동 레이드');root.classList.toggle('raidFailureMode',title==='레이드 실패');root.classList.toggle('raidSettingsScreen',title==='기기 연결 · 부모 설정'||title.endsWith('학습 통계 · 백데이터'));root.classList.toggle('raidEvolutionMode',title.endsWith('의 진화'));root.classList.toggle('raidAvatarEditorMode',title.endsWith('캐릭터 꾸미기'));root.replaceChildren();const top=$r('div','raidTop');const actions=$r('div','raidTopActions');if(onSettings){const acc=button(settingsButtonLabel(),onSettings,'raidAccountButton');acc.dataset.familyAccount='';acc.title='부모 설정 · 기기·계정';acc.setAttribute('aria-label',acc.title);actions.append(acc)}const full=button(fullscreenActive()?'⤢ 전체화면 해제':'⛶ 전체화면',toggleFullscreen,'raidFullscreen');full.dataset.familyFullscreen='';full.setAttribute('aria-pressed',String(fullscreenActive()));const exit=button('✕',close,'raidExit');exit.setAttribute('aria-label','도감으로 나가기');exit.title='도감으로 나가기';actions.append(full,exit);const shown=root.classList.contains('raidSolo')?({'협동 전투':'1인 레이드 전투','협동 레이드':'1인 레이드','레이드 승리 · 각자 포획':'레이드 승리 · 포획'}[title]||title):title;top.append($r('strong','',shown),actions);root.append(top);return $r('div','raidContent'+(title==='협동 전투'?' raidBattleContent':''))}
function lockZoom(){const meta=document.querySelector('meta[name="viewport"]');if(meta){oldViewport=meta.content;meta.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover'}root.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false});root.addEventListener('gesturechange',e=>e.preventDefault(),{passive:false});// Per-control pointer handling; do not cancel another child's scrolling or writing.
}
function independentScroll(host){
 const touches=new Map(),suppress=new Map();
 const cooperative=()=>!host.classList.contains('raidSolo')&&(host.classList.contains('raidBattleScreen')||host.classList.contains('raidSelectionScreen')||host.classList.contains('raidEntryMode'));
 const sel='.raidPlayerWork,.raidKeys,.raidRosterList,.raidPlayer,.raidSplitPaneBody,.raidWardrobePanel,.raidUnifiedList';
 host.addEventListener('pointerdown',e=>{if(!cooperative()||e.pointerType!=='touch'||e.target.closest?.('.raidInkCell,.raidCaptureOrb'))return;let el=e.target.closest?.(sel);while(el&&el.scrollHeight<=el.clientHeight+1)el=el.parentElement?.closest?.(sel);if(el){suppress.delete(el);touches.set(e.pointerId,{el,y:e.clientY,x:e.clientX,top:el.scrollTop,drag:false})}},true);
 host.addEventListener('pointermove',e=>{const t=touches.get(e.pointerId);if(!t)return;const dy=e.clientY-t.y;if(!t.drag&&Math.abs(dy)>8&&Math.abs(dy)>=Math.abs(e.clientX-t.x)){t.drag=true;t.el.dataset.dragging='1';try{t.el.setPointerCapture(e.pointerId)}catch{}}if(t.drag){e.preventDefault();t.el.scrollTop=t.top-dy}},true);
 const done=e=>{const t=touches.get(e.pointerId);if(!t)return;touches.delete(e.pointerId);if(t.drag){delete t.el.dataset.dragging;suppress.set(t.el,Date.now()+350);e.preventDefault();e.stopImmediatePropagation();setTimeout(()=>sortRoster(t.el),360)}};
 host.addEventListener('pointerup',done,true);host.addEventListener('pointercancel',done,true);
 host.addEventListener('click',e=>{if(e.detail!==0&&[...suppress].some(([el,until])=>Date.now()<until&&el.contains?.(e.target))){e.preventDefault();e.stopImmediatePropagation()}for(const [el,until] of suppress)if(Date.now()>=until||!el.isConnected)suppress.delete(el)},true)
}
function openRoot(){if(root)return false;root=$r('div','familyRaid');root.setAttribute('role','dialog');document.body.append(root);lockZoom();independentScroll(root);session++;return true}
function open(){if(parentMode()){openSettings();return}if(!openRoot())return;root.setAttribute('aria-label',raidTitle());settingsBack=null;resetRaidSelection();if(!raidRoles().length){requestSettings(renderLobby);return}renderLobby();raidRoles().forEach(scheduleSync)}
function openCollection(role){if(!role&&activeRole())role=activeRole();if(!root&&!openRoot())return;root.setAttribute('aria-label','아이별 통합 포획 목록');renderCollection(ROLES.includes(role)?role:null);autoSyncRoles().forEach(scheduleSync)}
function close(){if(battle&&battle.phase==='battle')flushStudy(battle);stopRaidAiChecks();parentUnlocked=false;session++;traitObserver?.disconnect();traitObserver=null;ready={};rosterScroll={};resetPaneState();stopAttacks();clearFxArtifacts();battle=null;root?.remove();root=null;busy=false;previewBusy=false;const meta=document.querySelector('meta[name="viewport"]');if(meta&&oldViewport!==null)meta.content=oldViewport;oldViewport=null;if(!stopRaidSpeech())window.speechSynthesis?.cancel()}
function monXpBar(m){const part=(Number(m.monXp)||0)%80,bar=$r('div','raidMonXpBar'),fill=$r('div','raidMonXpFill'),label=$r('span','raidMonXpText',part+'/80');fill.style.width=(100*part/80)+'%';bar.append(fill,label);return bar}
function applyMonVisualClasses(el,m){const tier=monVisualTier(m.monLevel||1);if(tier>=5)el.classList.add('monTier5');if(tier>=10)el.classList.add('monTier10');if(tier>=15)el.classList.add('monTier15');if(tier>=20)el.classList.add('monTier20');if(tier>=30)el.classList.add('monTier30');if(m.hasSpecial||m.specialCount>0)el.classList.add('raidSpecialMon')}
function buildCollectionBody(role,onBack,onEvolve,onRefresh){
 const p=profile(role),wrap=$r('div','raidCollectionWrap');
 const topBar=$r('div','raidStickyBackBar');
 if(onBack)topBar.append(button('↩ 뒤로가기',onBack,'raidStickyBack'));
 topBar.append($r('strong','',NAMES[role]+' 포켓몬 · '+p.roster.length+'종'));
 wrap.append(topBar);
 const summary=$r('div','raidCollectionSummary');
 summary.append($r('small','','Lv.'+p.level+' · '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리 · ✨ 행운 결정 '+p.items+'개'));
 const syncLabel=$r('small','',syncState[role]);syncLabel.dataset.raidSync=role;
 summary.append(syncLabel,button('동기화',async()=>{await sync(role);onRefresh()}));
 wrap.append(summary);
 const list=$r('div','raidUnifiedList raidRosterList');list.dataset.collectionRole=role;
 if(!p.roster.length)list.append($r('p','','잡은 포켓몬이 없어요. 기존 포획 기록을 가져오거나 게임을 시작해 보세요.'));
 const makeOwnedCard=m=>{
  const card=$r('div','raidOwnedCard');applyMonVisualClasses(card,m);
  const tier=monVisualTier(m.monLevel);
  if(tier>=30)card.append($r('span','raidCrownBadge','👑'));
  const badgeRow=$r('div','raidCardTopRow');
  badgeRow.append($r('span','raidCountBadge',String(m.count)));
  if(m.specialCount>0)badgeRow.append($r('span','raidSpecialBadge','✦ 특별 '+m.specialCount));
  card.append(badgeRow,art(m,{thumb:true}),$r('strong','',m.name),$r('small','','Lv.'+m.monLevel+(m.power?' · 강화 +'+m.power:'')),monXpBar(m));
  if(m.specialCount>0)card.append($r('small','raidSpecialCounts','일반 '+m.normalCount+' · ✨ 특별 '+m.specialCount));
  if(tier>=20&&!m.awakened&&m.normalCount>=1){
   const awk=button('✨ 특별 외형 각성',()=>{if(!confirm(m.name+' 한 마리를 특별 외형으로 각성할까요? (공격력은 동일해요)'))return;try{addEvent(role,'awaken',{monId:m.id},'awaken-'+role+'-'+m.id);sound('special');onRefresh()}catch(e){alert(e.message)}},'raidAwakenBtn');
   card.append(awk);
  }else if(m.awakened)card.append($r('small','raidAwakenedTag','✦ 각성 완료'));
  const dex=button('도감 보기',()=>{close();document.getElementById('quizPanel')?.dismissQuiz?.();if(m.mega)load(m.baseId,'pokemon/'+m.id);else load(m.id)});
  card.append(dex);
  if(m.count>=3&&m.normalCount>=2&&m.id<=1025)card.append(button('진화 확인',()=>onEvolve(m)));
  if(m.count>1&&m.normalCount>=1)card.append(button('강화',()=>{if(confirm('일반 중복 1마리를 사용해 강화할까요? (특별 외형은 보호돼요)')){try{addEvent(role,'upgrade',{monId:m.id});onRefresh()}catch(e){alert(e.message)}}}));
  else if(m.count>1&&m.normalCount===0)card.append($r('small','raidSpecialProtect','특별 외형 보호됨'));
  return card;
 };
 const appendChunk=(start,end)=>{
  const frag=typeof document.createDocumentFragment==='function'?document.createDocumentFragment():null;
  for(let i=start;i<end;i++){const c=makeOwnedCard(p.roster[i]);if(frag)frag.append(c);else list.append(c)}
  if(frag)list.append(frag);
 };
 if(p.roster.length<=48){
  appendChunk(0,p.roster.length);
 }else{
  const ticket=session,BATCH=36;
  appendChunk(0,Math.min(BATCH,p.roster.length));
  let idx=BATCH;
  const pump=()=>{
   if(session!==ticket||!list.isConnected)return;
   const next=Math.min(idx+BATCH,p.roster.length);
   appendChunk(idx,next);idx=next;
   if(idx<p.roster.length){
    if(typeof requestAnimationFrame==='function')requestAnimationFrame(pump);
    else setTimeout(pump,0);
   }
  };
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(pump);
  else setTimeout(pump,0);
 }
 wrap.append(list);return wrap;
}
function renderCollection(role,back=null){if(!root)return;if(activeRole()&&deviceMode()==='personal')role=activeRole();const body=shell(role?NAMES[role]+'의 통합 포획 목록':'통합 포획 목록');const controls=$r('div','raidLobbyControls');if(back)controls.append(button('↩ 뒤로가기',back,'raidStickyBack'));controls.append(...ROLES.filter(r=>deviceMode()==='shared'||!activeRole()||r===activeRole()).map(r=>button(NAMES[r],()=>renderCollection(r,back))),button('부모 설정',()=>requestSettings(()=>renderCollection(role,back))));body.append(controls);
 if(!role){const grid=$r('div','raidRosterGrid');for(const r of ROLES){const p=profile(r);const c=button(NAMES[r]+' · '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리',()=>{offerLegacy(r);renderCollection(r,back)},'raidPrimary');grid.append(c)}body.append(grid);root.append(body);return}
 body.append(buildCollectionBody(role,back,m=>renderRaidEvolution(role,m,()=>renderCollection(role,back)),()=>{if(root)renderCollection(role,back)}));root.append(body)}
function beginRaidSelection(){if(!root||busy)return;if(!raidRoles().length){requestSettings(renderLobby);return}raidSelecting=true;previewBoss=null;selected={};ready={};rosterScroll={};previewError='';renderLobby()}
function buildTrainerSvg(role,raw){
 const a=cleanAvatar(role,raw),hc=(AVATAR_OPTS.hairColor.find(x=>x[0]===a.hairColor)||AVATAR_OPTS.hairColor[0])[2],oc=(AVATAR_OPTS.outfit.find(x=>x[0]===a.outfit)||AVATAR_OPTS.outfit[0])[2],bgRow=AVATAR_OPTS.bg.find(x=>x[0]===a.bg)||AVATAR_OPTS.bg[0];
 const backEffect=a.effect==='rainbow'?'<path d="M16 96 A54 54 0 0 1 124 96" fill="none" stroke="#ff6b6b" stroke-width="5" opacity=".75"/><path d="M22 96 A48 48 0 0 1 118 96" fill="none" stroke="#ffd93d" stroke-width="5" opacity=".75"/><path d="M28 96 A42 42 0 0 1 112 96" fill="none" stroke="#6bcb77" stroke-width="5" opacity=".75"/><path d="M34 96 A36 36 0 0 1 106 96" fill="none" stroke="#4d96ff" stroke-width="5" opacity=".75"/>'
  :a.effect==='aurora'?'<path d="M8 58 Q48 28 74 52 T132 42" fill="none" stroke="#4fffe0" stroke-width="10" opacity=".45"/><path d="M10 80 Q50 50 80 74 T132 62" fill="none" stroke="#a855f7" stroke-width="8" opacity=".4"/>':'';
 const backItem=a.item==='cape'?'<path d="M44 96 L20 144 L120 144 L96 96 Z" fill="#c93640" stroke="#ffd265" stroke-width="2.5"/>'
  :a.item==='wings'?'<path d="M46 102 C22 78 12 94 20 112 C14 118 22 132 42 122 Z M94 102 C118 78 128 94 120 112 C126 118 118 132 98 122 Z" fill="#f2fbff" stroke="#8fd8ff" stroke-width="2"/>'
  :a.item==='phoenix_wing'?'<path d="M46 102 C14 68 8 92 22 114 C10 120 20 138 44 124 Z M94 102 C126 68 132 92 118 114 C130 120 120 138 96 124 Z" fill="#ff7b29" stroke="#ffe066" stroke-width="2.5"/>'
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
  :a.face==='hero_mask'?'<path d="M44 58 L96 58 L92 70 L76 66 L70 71 L64 66 L48 70 Z" fill="#2563eb" stroke="#ffe066" stroke-width="1.8"/><circle cx="58" cy="64" r="5" fill="#fff"/><circle cx="82" cy="64" r="5" fill="#fff"/>'
  :a.face==='glasses'?'<circle cx="58" cy="64" r="8.5" fill="rgba(255,255,255,.18)" stroke="#1d2f45" stroke-width="2.4"/><circle cx="82" cy="64" r="8.5" fill="rgba(255,255,255,.18)" stroke="#1d2f45" stroke-width="2.4"/><line x1="66.5" y1="64" x2="73.5" y2="64" stroke="#1d2f45" stroke-width="2.4"/>'
  :a.face==='shades'?'<rect x="47" y="57" width="21" height="13" rx="5" fill="#13253a" stroke="#62d8e8" stroke-width="1.8"/><rect x="72" y="57" width="21" height="13" rx="5" fill="#13253a" stroke="#62d8e8" stroke-width="1.8"/><line x1="68" y1="62" x2="72" y2="62" stroke="#62d8e8" stroke-width="2"/><path d="M51 66 L59 59 M76 66 L84 59" stroke="#ffffffaa" stroke-width="1.8" stroke-linecap="round"/>'
  :a.face==='goggles'?'<rect x="42" y="42" width="56" height="11" rx="5" fill="#2b4257"/><circle cx="57" cy="48" r="8" fill="#ffb84d" stroke="#e8f3ff" stroke-width="2.2"/><circle cx="83" cy="48" r="8" fill="#ffb84d" stroke="#e8f3ff" stroke-width="2.2"/><circle cx="55" cy="46" r="2.2" fill="#fff"/><circle cx="81" cy="46" r="2.2" fill="#fff"/>':'';
 const hat=a.hat==='cap'?'<path d="M39 45 C41 24 55 19 70 19 C85 19 99 24 101 45 Z" fill="#df3e3e"/><path d="M55 21 C63 19 77 19 85 21 L88 43 L52 43 Z" fill="#f7fbff"/><path d="M62 34 A8 8 0 0 1 78 34" fill="none" stroke="#18968a" stroke-width="3"/><circle cx="70" cy="36" r="2.4" fill="#df3e3e"/><path d="M37 44 Q70 36 108 46 Q90 50 37 44 Z" fill="#b72828"/>'
  :a.hat==='pikachu'?'<path d="M44 43 Q70 30 96 43" fill="none" stroke="#f7cf36" stroke-width="5" stroke-linecap="round"/><path d="M48 40 L37 10 L60 32 Z" fill="#ffe042" stroke="#c99316" stroke-width="1.5"/><path d="M37 10 L46 21 L41 23 Z" fill="#222530"/><path d="M92 40 L103 10 L80 32 Z" fill="#ffe042" stroke="#c99316" stroke-width="1.5"/><path d="M103 10 L94 21 L99 23 Z" fill="#222530"/>'
  :a.hat==='crown'?'<path d="M48 39 L44 17 L59 28 L70 12 L81 28 L96 17 L92 39 Z" fill="#ffd447" stroke="#c78316" stroke-width="2" stroke-linejoin="round"/><circle cx="70" cy="31" r="3.4" fill="#e5485b"/><circle cx="56" cy="33" r="2.5" fill="#35c4b5"/><circle cx="84" cy="33" r="2.5" fill="#35c4b5"/>'
  :a.hat==='star_crown'?'<path d="M46 40 L42 15 L58 27 L70 8 L82 27 L98 15 L94 40 Z" fill="#7dd3fc" stroke="#facc15" stroke-width="2.2" stroke-linejoin="round"/><circle cx="70" cy="24" r="4" fill="#fef08a"/><circle cx="54" cy="32" r="2.8" fill="#f472b6"/><circle cx="86" cy="32" r="2.8" fill="#34d399"/>'
  :a.hat==='dragon_hood'?'<path d="M38 46 C38 22 52 14 70 14 C88 14 102 22 102 46 Z" fill="#15803d" stroke="#86efac" stroke-width="2"/><path d="M48 22 L38 6 L56 18 Z M92 22 L102 6 L84 18 Z" fill="#facc15"/><circle cx="54" cy="31" r="3.5" fill="#fef08a"/><circle cx="86" cy="31" r="3.5" fill="#fef08a"/>'
  :a.hat==='beanie'?'<circle cx="70" cy="17" r="7" fill="#fff5e0"/><path d="M41 46 C42 25 54 19 70 19 C86 19 98 25 99 46 Z" fill="#e86f4c"/><rect x="39" y="39" width="62" height="9" rx="4.5" fill="#ffbe6b"/>'
  :a.hat==='wizard'?'<ellipse cx="70" cy="41" rx="37" ry="7" fill="#3b3680" stroke="#ffd859" stroke-width="2"/><path d="M46 40 L74 6 L94 40 Z" fill="#4f48a6"/><polygon points="70,21 72,26 77,26.5 73,29.5 74.5,34.5 70,31.5 65.5,34.5 67,29.5 63,26.5 68,26" fill="#ffe066"/>'
  :a.hat==='ribbon'?'<ellipse cx="55" cy="31" rx="14" ry="9" transform="rotate(-14 55 31)" fill="#ff6b8b" stroke="#c9385d" stroke-width="1.8"/><ellipse cx="85" cy="31" rx="14" ry="9" transform="rotate(14 85 31)" fill="#ff6b8b" stroke="#c9385d" stroke-width="1.8"/><circle cx="70" cy="33" r="6" fill="#ff9eb5" stroke="#c9385d" stroke-width="1.8"/>'
  :a.hat==='helmet'?'<path d="M39 45 C40 23 53 18 70 18 C87 18 100 23 101 45 Z" fill="#d9c082" stroke="#7d6435" stroke-width="2"/><rect x="36" y="40" width="68" height="7" rx="3.5" fill="#8f6c38"/><circle cx="70" cy="31" r="6.5" fill="#fff7c2" stroke="#42586b" stroke-width="2"/>':'';
 const scarf=a.item==='scarf'?'<rect x="46" y="90" width="48" height="13" rx="6" fill="#e04646" stroke="#fff3c4" stroke-width="1.6"/><path d="M51 100 L43 130 L57 127 L61 101 Z" fill="#e04646"/><path d="M46 118 L58 116" stroke="#ffd859" stroke-width="3"/>':'';
 const frontItem=a.item==='ball'?'<circle cx="107" cy="117" r="12" fill="#fff" stroke="#1b2a38" stroke-width="2.2"/><path d="M95 117 A12 12 0 0 1 119 117 Z" fill="#e84545" stroke="#1b2a38" stroke-width="2"/><line x1="95" y1="117" x2="119" y2="117" stroke="#1b2a38" stroke-width="2.6"/><circle cx="107" cy="117" r="3.6" fill="#fff" stroke="#1b2a38" stroke-width="2"/>'
  :a.item==='trophy'?'<path d="M96 102 L120 102 L117 119 Q108 126 99 119 Z" fill="#facc15" stroke="#b45309" stroke-width="2"/><rect x="104" y="122" width="8" height="8" fill="#ca8a04"/><rect x="99" y="129" width="18" height="6" rx="2" fill="#78350f"/>'
  :a.item==='wand'?'<line x1="103" y1="126" x2="122" y2="85" stroke="#9c6230" stroke-width="4" stroke-linecap="round"/><polygon points="122,74 125,81 133,82 127,87 128.5,95 122,91 115.5,95 117,87 111,82 119,81" fill="#ffe055" stroke="#e08f1b" stroke-width="1.4"/>'
  :a.item==='shield'?'<path d="M95 103 L119 103 L119 119 C119 129 107 136 107 136 C107 136 95 129 95 119 Z" fill="#2d74c4" stroke="#ffd452" stroke-width="2.5"/><polygon points="107,111 109,116 114,116.5 110,119.5 111,124.5 107,122 103,124.5 104,119.5 100,116.5 105,116" fill="#fff6c7"/>':'';
 const frontEffect=a.effect==='sparkles'?'<g fill="#ffe97a"><path d="M22 34 L24.5 40 L31 42.5 L24.5 45 L22 51 L19.5 45 L13 42.5 L19.5 40 Z"/><path d="M118 28 L120 33 L125 35 L120 37 L118 42 L116 37 L111 35 L116 33 Z"/><circle cx="24" cy="108" r="3.2"/><circle cx="118" cy="96" r="2.8"/></g>'
  :a.effect==='confetti'?'<g><rect x="18" y="28" width="7" height="4" rx="1" fill="#ff5d8f" transform="rotate(20 18 28)"/><rect x="114" y="34" width="7" height="4" rx="1" fill="#38bdf8" transform="rotate(-25 114 34)"/><circle cx="26" cy="96" r="3.5" fill="#facc15"/><circle cx="118" cy="88" r="3.5" fill="#4ade80"/><rect x="108" y="18" width="6" height="4" rx="1" fill="#c084fc"/></g>'
  :a.effect==='bolts'?'<path d="M23 32 L15 47 L22 47 L17 61 L29 44 L22 44 Z M119 30 L111 45 L118 45 L113 59 L125 42 L118 42 Z" fill="#ffe44d" stroke="#d98916" stroke-width="1"/>'
  :a.effect==='flame'?'<path d="M20 124 C10 112 16 97 23 90 C22 99 28 102 27 112 C32 107 34 117 26 125 Z M120 120 C110 108 116 93 123 86 C122 95 128 98 127 108 C132 103 134 113 126 121 Z" fill="#ff7b3b"/><circle cx="22" cy="116" r="3.5" fill="#ffe066"/><circle cx="122" cy="112" r="3.5" fill="#ffe066"/>'
  :a.effect==='bubbles'?'<g fill="rgba(165,232,255,.45)" stroke="#b8f1ff" stroke-width="1.6"><circle cx="21" cy="42" r="7"/><circle cx="118" cy="38" r="6"/><circle cx="25" cy="96" r="5"/><circle cx="119" cy="88" r="4.5"/></g>'
  :a.effect==='hearts'?'<g fill="#ff7ca3"><path d="M21 44 C15 38 11 43 15 48 L21 54 L27 48 C31 43 27 38 21 44 Z"/><path d="M118 36 C113 31 109 35 113 40 L118 45 L123 40 C127 35 123 31 118 36 Z"/></g>':'';
 return '<svg class="raidAvatarSvg" viewBox="0 0 140 150" aria-hidden="true"><rect x="4" y="4" width="132" height="142" rx="26" fill="'+bgRow[3]+'" stroke="'+bgRow[2]+'" stroke-width="3"/><circle cx="70" cy="76" r="56" fill="'+bgRow[2]+'" opacity=".72"/>'+backEffect+backItem+backHair+'<path d="M36 144 C37 106 49 95 70 95 C91 95 103 106 104 144 Z" fill="'+oc+'"/><path d="M58 96 L70 112 L82 96 Z" fill="#f5fbff"/><line x1="70" y1="112" x2="70" y2="144" stroke="#ffffffaa" stroke-width="2.5"/><circle cx="85" cy="116" r="4.2" fill="#ffe166" stroke="#1b3042" stroke-width="1.4"/><circle cx="38" cy="121" r="8" fill="#ffdcc2"/><circle cx="102" cy="121" r="8" fill="#ffdcc2"/>'+scarf+'<rect x="62" y="84" width="16" height="15" rx="6" fill="#f2c4a0"/><circle cx="42" cy="66" r="6.5" fill="#ffdcc2"/><circle cx="98" cy="66" r="6.5" fill="#ffdcc2"/><circle cx="70" cy="64" r="28" fill="#ffdcc2"/>'+eyes+frontHair+faceAcc+hat+frontItem+frontEffect+'</svg>';
}
function trainerCard(role,inSplitPane=false){
 const p=profile(role),total=p.roster.reduce((n,m)=>n+m.count,0),xpPart=p.xpPart;
 const go=(view,extra={})=>{if(inSplitPane){paneState[role]={view,...extra};renderSplitPane(role)}else{if(view==='avatar')renderAvatarEditor(role);else if(view==='collection')renderCollection(role,renderRaidMenu);else if(view==='medals')renderMedals(role);else if(view==='chests')renderChests(role)}};
 const card=$r('div','raidTrainerCard');card.dataset.trainerRole=role;
 const top=$r('div','raidTrainerTop');
 const avatarBtn=button('',()=>go('avatar'),'raidAvatarBtn');
 avatarBtn.setAttribute('aria-label',NAMES[role]+' 캐릭터 꾸미기');
 avatarBtn.innerHTML=buildTrainerSvg(role,p.avatar);
 const meta=$r('div','raidTrainerMeta');
 const nameRow=$r('div','raidTrainerNameRow');
 nameRow.append($r('strong','raidTrainerName',NAMES[role]),$r('span','raidLevelPill','Lv.'+p.level));
 const xpBar=$r('div','raidMeter raidTrainerXpBar'),xpFill=$r('div');xpFill.style.width=(100*xpPart/p.xpNeeded)+'%';xpBar.append(xpFill);
 const stats=$r('div','raidTrainerStats');
 stats.append($r('span','raidStatChip','🐾 '+p.roster.length+'종 · '+total+'마리'),$r('span','raidStatChip raidStatItem','✨ 행운 결정 '+p.items+'개'),$r('span','raidStatChip raidStatKey','🗝️ 열쇠 '+(p.keys||0)+'개'));
 meta.append(nameRow,xpBar,$r('small','raidTrainerXpText','경험치 '+xpPart+'/'+p.xpNeeded+' · 레이드 '+p.wins+'승'),stats);
 top.append(avatarBtn,meta);
 card.append(top);
 const medals=$r('div','raidTrainerMedals');for(const b of TRAINER_BADGES){const badge=$r('span','raidMedal'+(p.level>=b.level?' earned':''),b.icon+' '+(p.level>=b.level?b.name:'Lv.'+b.level));badge.title=b.name+' · '+b.benefit;medals.append(badge)}card.append(medals);
 const subBtns=$r('div','raidTrainerSubActions');
 subBtns.append(button('🏅 훈장·혜택',()=>go('medals'),'raidMedalButton'));
 if(p.unopenedChests.length){const cb=button('🎁 보물상자 '+p.unopenedChests.length+'개',()=>go('chests'),'raidChestBtn');cb.dataset.openChests=role;subBtns.append(cb)}
 else{subBtns.append(button('🎁 보물상자',()=>go('chests'),'raidMedalButton'))}
 card.append(subBtns);
 const mons=$r('div','raidTrainerMons');
 if(p.roster.length){
  const featured=[...p.roster].sort((a,b)=>(b.monLevel-a.monLevel)||(b.power-a.power)||(b.count-a.count)||(a.id-b.id)).slice(0,4);
  for(const m of featured){const badge=$r('div','raidMiniMon');applyMonVisualClasses(badge,m);badge.append(art(m),$r('span','',m.name),$r('small','','Lv.'+m.monLevel+(m.specialCount>0?' ✨':'')));mons.append(badge)}
  if(p.roster.length>4)mons.append($r('div','raidMiniMore','+'+(p.roster.length-4)+'종'));
 }else{
  mons.append($r('small','raidMiniEmpty','아직 잡은 포켓몬이 없어요. 레이드나 포획 게임으로 모아 보세요!'));
 }
 card.append(mons);
 const actions=$r('div','raidTrainerActions');
 const edit=button('🎨 꾸미기',()=>go('avatar'),'raidCustomizeBtn');edit.dataset.customizeRole=role;
 actions.append(edit,button('📖 포켓몬 보기',()=>go('collection'),'raidMiniDexBtn'));
 card.append(actions);
 return card;
}
function buildMedalsBody(role,onBack){
 const p=profile(role),wrap=$r('div','raidPaneSection');
 const bar=$r('div','raidStickyBackBar');bar.append(button('↩ 뒤로가기',onBack,'raidStickyBack'),$r('strong','',NAMES[role]+'의 훈장'));wrap.append(bar);
 wrap.append($r('h2','','Lv.'+p.level+' · '+(p.level>=30?'마스터 트레이너':'성장 중인 트레이너')),$r('p','','다음 레벨 경험치 '+p.xpPart+'/'+p.xpNeeded));
 for(const b of TRAINER_BADGES){const item=$r('div','raidSetting raidMedalDetail'+(p.level>=b.level?' earned':''));item.append($r('strong','',b.icon+' '+b.name+' · Lv.'+b.level),$r('p','',b.benefit),$r('small','',p.level>=b.level?'획득 완료':'아직 잠겨 있어요'));wrap.append(item)}
 return wrap;
}
function renderMedals(role){const body=shell(NAMES[role]+'의 훈장');body.append(buildMedalsBody(role,renderRaidMenu));root.append(body)}
function buildChestsBody(role,onBack,onRefresh){
 const p=profile(role),wrap=$r('div','raidPaneSection');
 const bar=$r('div','raidStickyBackBar');bar.append(button('↩ 뒤로가기',onBack,'raidStickyBack'),$r('strong','',NAMES[role]+' 보물상자'));wrap.append(bar);
 const lastResult=paneState[role]?.lastChestReward;
 if(lastResult){
  const pop=$r('div','raidChestReward');
  pop.append($r('strong','','🎉 '+(lastResult.special?'특별 보물상자 개봉!':'보물상자 개봉!')),$r('p','','💎 행운 결정 +'+lastResult.items+'개'));
  if(lastResult.cosmetic)pop.append($r('p','raidChestCosmetic',lastResult.cosmetic.icon+' 새 꾸미기 해금: '+lastResult.cosmetic.label));
  wrap.append(pop);
 }
 if(!p.unopenedChests.length){
  wrap.append($r('p','raidChestEmpty','열 수 있는 보물상자가 없어요. 레벨을 올리면 새 보물상자를 받을 수 있어요!'));
 }else{
  const grid=$r('div','raidChestGrid');
  for(const c of p.unopenedChests){
   const b=button('',()=>{const res=openTreasureChest(role,c.id);if(res){if(paneState[role])paneState[role].lastChestReward=res;onRefresh()}},'raidChestCard'+(c.special?' raidChestSpecial':''));
   b.dataset.chestId=c.id;
   b.append($r('span','raidChestIcon',c.special?'👑':'🎁'),$r('strong','',c.special?'Lv.'+c.level+' 특별 상자':'Lv.'+c.level+' 보물상자'),$r('small','','터치해서 열기!'));
   grid.append(b);
  }
  wrap.append(grid);
 }
 wrap.append($r('small','','지금까지 연 상자 '+p.openedChestCount+'개 · 해금된 특별 꾸미기 '+p.unlockedCosmetics.length+'/'+CHEST_COSMETICS.length+'종'));
 return wrap;
}
function renderChests(role){const body=shell(NAMES[role]+' 보물상자');body.append(buildChestsBody(role,renderRaidMenu,()=>renderChests(role)));root.append(body)}
function awardTrainerXp(role,kind,fields,id){const before=profile(role).level,e=addEvent(role,kind,{...fields,xpVersion:2},id),after=profile(role).level;if(after>before){const granted=[];for(let lvl=before+1;lvl<=after;lvl++){const cid='chest-'+role+'-lv'+lvl;try{addEvent(role,'chestGrant',{level:lvl,special:lvl%5===0},cid);granted.push(cid)}catch(err){console.warn('Chest grant failed',err)}}if(battle?.players?.[role]){const p=battle.players[role];p.levelUps||=[];p.levelUps.push({before,after});p.newChests=[...(p.newChests||[]),...granted];sound('special')}}return e}
function levelUpCard(role,p){if(!p.levelUps?.length)return null;const first=p.levelUps[0].before,last=p.levelUps.at(-1).after,el=$r('div','raidLevelUp'+(p.levelUpsShown===last?' raidLevelUpShown':''));p.levelUpsShown=last;el.append($r('strong','','✨ LEVEL UP! '+first+' → '+last),$r('small','','기본 공격력과 체력이 성장했어요!'));for(const b of trainerBadges(last).filter(b=>b.level>first))el.append($r('div','raidLevelAward',b.icon+' '+b.name+' · '+b.benefit));const newTiers=Object.values(raidTiers(battle.mode)).filter(t=>t.level>first&&t.level<=last);if(newTiers.length)el.append($r('small','','새 해금: '+newTiers.map(t=>t.label).join(' · ')));const prof=profile(role),unopened=(p.newChests||[]).map(cid=>prof.unopenedChests.find(c=>c.id===cid)).filter(Boolean);for(const c of unopened){const btn=button((c.special?'👑 특별 보물상자 열기 (Lv.':'🎁 보물상자 열기 (Lv.')+c.level+')',()=>{const res=openTreasureChest(role,c.id);if(res){p.chestRewards=[...(p.chestRewards||[]),res];refreshCapture(role)}},'raidChestBtn');btn.dataset.openChestId=c.id;el.append(btn)}for(const res of p.chestRewards||[]){el.append($r('div','raidLoot','🎉 💎 행운 결정 +'+res.items+(res.cosmetic?' · '+res.cosmetic.icon+' '+res.cosmetic.label:'')))}return el}
function buildAvatarEditorContent(role,initialDraft,initialTab,onDone){
 const p=profile(role),total=p.roster.reduce((n,m)=>n+m.count,0),unlocked=new Set(p.unlockedCosmetics);
 const draft=cleanAvatar(role,initialDraft||p.avatar);
 let tab=initialTab||'hat';
 const wrap=$r('div','raidAvatarEditor');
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
 function syncDraftToPane(){if(paneState[role]?.view==='avatar'){paneState[role].draft={...draft};paneState[role].tab=tab}}
 function renderChoiceGroup(key,title,isColor=false){
  const sec=$r('div','raidWardrobeSection');
  if(title)sec.append($r('small','raidWardrobeLabel',title));
  const grid=$r('div','raidWardrobeGrid'+(isColor?' raidColorGrid':''));
  for(const entry of AVATAR_OPTS[key]){
   const [id,label,visual]=entry,locked=CHEST_COSMETIC_SET.has(key+':'+id)&&!unlocked.has(key+':'+id);
   const btn=button('',()=>{if(locked)return;draft[key]=id;syncDraftToPane();updatePreview();renderWardrobe()},'raidWardrobeItem'+(draft[key]===id?' selected':'')+(locked?' locked':''));
   btn.dataset.avatarKey=key;btn.dataset.avatarVal=id;btn.disabled=locked;
   btn.setAttribute('aria-pressed',String(draft[key]===id));
   if(isColor){const sw=$r('span','raidColorSwatch');sw.style.background=visual;btn.append(sw,$r('span','',locked?'🔒 '+label:label))}
   else{btn.append($r('span','raidWardrobeIcon',locked?'🔒':visual),$r('span','',label))}
   grid.append(btn);
  }
  sec.append(grid);return sec;
 }
 function renderWardrobe(){
  tabs.replaceChildren();
  for(const [id,label] of TAB_DEFS){
   const t=button(label,()=>{tab=id;syncDraftToPane();renderWardrobe()},'raidWardrobeTab'+(tab===id?' active':''));
   t.dataset.wardrobeTab=id;t.setAttribute('aria-pressed',String(tab===id));
   tabs.append(t);
  }
  panel.replaceChildren();
  if(tab==='hair'){panel.append(renderChoiceGroup('hair','머리 모양'),renderChoiceGroup('hairColor','머리 색',true))}
  else if(tab==='style'){panel.append(renderChoiceGroup('outfit','옷 색깔',true),renderChoiceGroup('bg','배경 분위기',true))}
  else{panel.append(renderChoiceGroup(tab,''))}
 }
 quick.append(
  button('🎲 랜덤 꾸미기',()=>{for(const k of AVATAR_KEYS){const opts=AVATAR_OPTS[k].filter(x=>!CHEST_COSMETIC_SET.has(k+':'+x[0])||unlocked.has(k+':'+x[0]));draft[k]=pick(opts)[0]}syncDraftToPane();updatePreview();renderWardrobe()}),
  button('↺ 기본 모습',()=>{Object.assign(draft,cleanAvatar(role,DEFAULT_AVATAR[role]));syncDraftToPane();updatePreview();renderWardrobe()})
 );
 previewCard.append(stage,info,quick);
 wardrobe.append(tabs,panel);
 layout.append(previewCard,wardrobe);
 const footer=$r('div','raidAvatarFooter');
 footer.append(
  button('↩ 취소',onDone),
  button('✓ 저장하고 돌아가기',()=>{
   const clean=cleanAvatar(role,draft),cur=cleanAvatar(role,p.avatar);
   if(AVATAR_KEYS.some(k=>clean[k]!==cur[k])){try{addEvent(role,'avatar',{avatar:clean});sound('special')}catch(e){alert(e.message);return}}
   onDone();
  },'raidPrimary')
 );
 wrap.append(layout,footer);
 updatePreview();renderWardrobe();
 return wrap;
}
function renderAvatarEditor(role,initialDraft=null,initialTab='hat'){
 if(!root||!ROLES.includes(role))return;
 const body=shell(NAMES[role]+' 캐릭터 꾸미기');
 body.append(buildAvatarEditorContent(role,initialDraft,initialTab,()=>renderRaidMenu()));
 root.append(body);
}
function renderSplitPane(role){
 const host=root?.querySelector('[data-split-pane="'+role+'"]');if(!host)return;
 const prevScroll=host.querySelector('.raidSplitPaneBody,.raidUnifiedList');
 if(prevScroll)paneScroll[role+':'+(paneState[role]?.view||'trainer')]=prevScroll.scrollTop||0;
 const st=paneState[role]||{view:'trainer'};
 const body=$r('div','raidSplitPaneBody');
 body.dataset.paneBody=role;
 const toTrainer=()=>{paneState[role]={view:'trainer'};renderSplitPane(role)};
 const toCollection=()=>{paneState[role]={view:'collection'};renderSplitPane(role)};
 if(st.view==='avatar'){
  body.append(buildAvatarEditorContent(role,st.draft||null,st.tab||'hat',toTrainer));
 }else if(st.view==='collection'){
  body.append(buildCollectionBody(role,toTrainer,m=>{paneState[role]={view:'evolve',mon:m};renderSplitPane(role)},()=>renderSplitPane(role)));
 }else if(st.view==='evolve'&&st.mon){
  const wrap=$r('div','raidPaneSection'),bar=$r('div','raidStickyBackBar');
  bar.append(button('↩ 포켓몬 목록',toCollection,'raidStickyBack'),$r('strong','',NAMES[role]+'의 진화'));
  wrap.append(bar);
  const holder=$r('div','raidEvoPaneHolder');holder.append($r('p','','진화 정보를 불러오는 중…'));
  wrap.append(holder);body.append(wrap);
  const ticket=session,m=st.mon;
  getCatchEvolutionChoices(m.id).then(choices=>{
   if(!root||session!==ticket||!holder.isConnected)return;
   holder.replaceChildren($r('p','',choices.length?'진화할 모습을 골라 주세요.':'더 진화할 수 없어요.'));
   const list=$r('div','raidRosterList');
   for(const target of choices){
    const cost=target.mega?4:2,btn=button('',()=>{if(m.count<cost+1||m.normalCount<cost)return;if(!confirm((cost+1)+'마리 중 일반 '+cost+'마리를 사용해 진화할까요?'))return;try{addEvent(role,'raidEvolve',{from:m.id,mon:cleanMon(target),cost,via:'unified'});sound('special');toCollection()}catch(e){alert(e.message)}},'raidMon');
    btn.disabled=m.count<cost+1||m.normalCount<cost;
    btn.append(art(target),$r('strong','',target.name),$r('small','',m.normalCount+' / '+cost+' 일반'));
    list.append(btn);
   }
   holder.append(list);
  }).catch(()=>{if(holder.isConnected)holder.replaceChildren($r('p','','진화 정보를 불러오지 못했어요.'))});
 }else if(st.view==='medals'){
  body.append(buildMedalsBody(role,toTrainer));
 }else if(st.view==='chests'){
  body.append(buildChestsBody(role,toTrainer,()=>renderSplitPane(role)));
 }else{
  body.append(trainerCard(role,true));
 }
 host.dataset.paneView=st.view;
 host.replaceChildren(body);
 const savedTop=paneScroll[role+':'+st.view];
 if(savedTop){body.scrollTop=savedTop;const inner=body.querySelector('.raidUnifiedList');if(inner)inner.scrollTop=savedTop}
}
const SECRET_ROOM_BOSS_IDS=[150,151,249,250,384,483,484,487,493,643,644,716,717,791,792,800,888,889,890,1007,1008,1024];
const SECRET_ROOM_GMAX_CHANCE=0.30;
let secretGmaxCatalog=null;
const formIdFromUrl=url=>Number(String(url||'').split('/').filter(Boolean).at(-1));
async function secretRoomGmaxCatalog(){
 if(!secretGmaxCatalog)secretGmaxCatalog=(async()=>{
  // Reuse the existing dex's Pokemon data source; fetch form metadata once, not artwork.
  const data=await get('pokemon?limit=2000');
  if(!Array.isArray(data?.results))throw Error('거다이맥스 목록을 확인할 수 없어요.');
  const seen=new Set(),forms=[];
  for(const entry of data.results){
   const id=formIdFromUrl(entry?.url);
   if(!/-gmax$/.test(entry?.name||'')||!Number.isInteger(id)||id<=1025||id>99999||seen.has(id))continue;
   seen.add(id);forms.push({id,name:entry.name});
  }
  if(!forms.length)throw Error('거다이맥스 목록이 없어요.');
  return forms;
 })().catch(e=>{secretGmaxCatalog=null;throw e});
 return secretGmaxCatalog;
}
function secretRoomBossFields(boss){
 return {...boss,secretRoom:true,stars:3,tries:6,requiredLevel:1,rarity:boss.gmax?'거다이맥스':'비밀 전설'};
}
async function loadSecretRoomGmaxBoss(owned,freshOnly=false){
 const catalog=await secretRoomGmaxCatalog();
 const candidates=[...shuffled(catalog.filter(m=>!owned.has(m.id))),...(freshOnly?[]:shuffled(catalog.filter(m=>owned.has(m.id))))];
 for(const entry of candidates.slice(0,18)){
  try{
   const p=await pokemonInfo(entry.id);
   const baseId=formIdFromUrl(p?.species?.url);
   if(p?.id!==entry.id||p.name!==entry.name||!/-gmax$/.test(p.name)||!Number.isInteger(baseId)||baseId<1||baseId>1025)continue;
   const sp=await get('pokemon-species/'+baseId);
   if(sp.id!==baseId||!sp.varieties?.some(v=>v.pokemon?.name===p.name&&formIdFromUrl(v.pokemon.url)===p.id))continue;
   const boss=buildBoss(sp,p,'cooperative');if(!boss||!boss.types.length)continue;
   // Match other secret bosses' challenge and capture reward; the captured form is its own roster entry.
   const rule=RAID_TIERS.legendary;
   const name=typeof formLabel==='function'?formLabel(sp,p.name):'거다이맥스 '+ko(sp);
   return secretRoomBossFields({...boss,id:p.id,baseId,mega:true,gmax:true,name,tier:'elite',hp:Math.round((rule.hp[0]+rule.hp[1])/2),first:rule.first,interval:rule.interval,attack:rule.attack,catchBase:rule.catchBase,catchAim:rule.catchAim,evolutionDepth:0});
  }catch{}
 }
 return null;
}
async function loadSecretRoomLegendBoss(ids){
 for(const id of ids.slice(0,18)){
  try{
   const sp=await get('pokemon-species/'+id),p=await get(sp.varieties.find(v=>v.is_default).pokemon.url);
   const boss=buildBoss(sp,p,'cooperative');if(!boss)continue;
   if(typeof getCatchEvolutionDepth==='function')boss.evolutionDepth=await getCatchEvolutionDepth(sp);
   return secretRoomBossFields(boss);
  }catch{}
 }
 return null;
}
async function loadSecretRoomBoss(){
 const owned=new Set([...profile('dohu').roster,...profile('minhu').roster].map(m=>m.id));
 const fresh=shuffled(SECRET_ROOM_BOSS_IDS.filter(id=>!owned.has(id))),rest=shuffled(SECRET_ROOM_BOSS_IDS.filter(id=>owned.has(id)));
 const rollGmax=Math.random()<SECRET_ROOM_GMAX_CHANCE,preferGmax=rollGmax||!fresh.length;
 let boss=null;
 // Prefer forms neither child owns. If the form catalog fails, the original boss pool works unchanged.
 if(preferGmax)boss=await loadSecretRoomGmaxBoss(owned,true).catch(()=>null);
 if(!boss)boss=await loadSecretRoomLegendBoss(fresh);
 if(!boss&&!preferGmax)boss=await loadSecretRoomGmaxBoss(owned,true).catch(()=>null);
 if(!boss&&rollGmax)boss=await loadSecretRoomGmaxBoss(owned).catch(()=>null);
 if(!boss)boss=await loadSecretRoomLegendBoss(rest);
 if(!boss&&!rollGmax)boss=await loadSecretRoomGmaxBoss(owned).catch(()=>null);
 if(boss)return boss;
 throw Error('비밀의 방 보스 정보를 불러오지 못했어요. 열쇠는 사용하지 않았어요.');
}
function playSecretRoomEntrance(boss,onDone){
 if(!root){onDone();return}
 const overlay=$r('div','raidSecretPortal');overlay.dataset.secretPortal='opening';
 const nebula=$r('div','raidVaultNebula');
 for(let i=0;i<18;i++){const st=$r('span','raidVaultStar');st.style.setProperty('--sx',(5+((i*37)%90))+'%');st.style.setProperty('--sy',(6+((i*29)%86))+'%');st.style.setProperty('--sd',(i*0.14)+'s');nebula.append(st)}
 const doorL=$r('div','raidVaultDoor raidVaultDoorLeft'),doorR=$r('div','raidVaultDoor raidVaultDoorRight');
 const lock=$r('div','raidVaultLock');lock.append($r('div','raidVaultLockRing'),$r('span','raidVaultLockIcon','🔒'));
 const keysLayer=$r('div','raidVaultKeysLayer');
 for(let i=0;i<SECRET_ROOM_KEY_COST;i++){
  const k=$r('span','raidFlyingKey','🗝️'),ang=(i/SECRET_ROOM_KEY_COST)*Math.PI*2;
  k.style.setProperty('--kx',Math.round(Math.cos(ang)*175)+'px');
  k.style.setProperty('--ky',Math.round(Math.sin(ang)*145)+'px');
  k.style.setProperty('--kd',(i*0.09)+'s');
  keysLayer.append(k);
 }
 const burst=$r('div','raidVaultBurst');
 const reveal=$r('div','raidVaultReveal');
 reveal.append($r('span','raidSecretTag','✨ 비밀 전설의 방 개방 ✨'),art(boss,{lazy:false}),$r('h2','',boss.name+' 등장!'),$r('p','','두 명이 힘을 합쳐 +1~2단계 도전을 이겨 내요!'));
 const skipBtn=button('⚔ 바로 입장하기',()=>{finish()},'raidPrimary raidVaultSkip');
 overlay.append(nebula,doorL,doorR,lock,keysLayer,burst,reveal,skipBtn);
 root.append(overlay);
 sound('vault');
 let done=false;
 const t1=setTimeout(()=>{if(overlay.isConnected)overlay.classList.add('phaseOpen')},1050);
 const t2=setTimeout(()=>{if(overlay.isConnected)overlay.classList.add('phaseReveal')},1650);
 const t3=setTimeout(()=>finish(),3400);
 function finish(){
  if(done)return;done=true;clearTimeout(t1);clearTimeout(t2);clearTimeout(t3);
  if(overlay.isConnected)overlay.remove();
  onDone();
 }
}
async function openSecretRoom(){
 if(busy)return;
 if(raidMode()!=='cooperative'||deviceMode()!=='shared'){alert('비밀 전설의 방은 공용 태블릿(2인 협동)에서만 열 수 있어요!');return}
 if(teamKeys()<SECRET_ROOM_KEY_COST){alert('열쇠를 '+(SECRET_ROOM_KEY_COST-teamKeys())+'개 더 모아야 비밀 전설의 방을 열 수 있어요!');return}
 busy=true;const ticket=++session;
 try{
  const boss=await loadSecretRoomBoss();
  if(!root||session!==ticket){busy=false;return}
  const roomId='sr-'+uid();
  const spent=spendTeamKeys(SECRET_ROOM_KEY_COST,roomId);
  if(!spent){busy=false;alert('열쇠가 부족해요.');return}
  boss.secretRoomId=roomId;
  previewBoss=boss;raidSelecting=true;selected={};ready={};rosterScroll={};
  playSecretRoomEntrance(boss,()=>{busy=false;if(root&&session===ticket)renderLobby()});
 }catch(e){
  busy=false;
  alert(e.message||'비밀 전설의 방을 열지 못했어요.');
 }
}
function secretRoomVaultCard(){
 const total=teamKeys(),dk=keysFor('dohu'),mk=keysFor('minhu'),shared=deviceMode()==='shared';
 const pct=Math.min(100,Math.round((total/SECRET_ROOM_KEY_COST)*100)),canOpen=shared&&total>=SECRET_ROOM_KEY_COST;
 const card=$r('div','raidSecretVaultCard'+(canOpen?' ready':''));card.dataset.secretVault='1';
 const head=$r('div','raidSecretVaultHead');
 head.append($r('strong','','🗝️ 비밀 전설의 방'),$r('span','raidSecretKeyCount',total+' / '+SECRET_ROOM_KEY_COST+'개'));
 const bar=$r('div','raidMeter raidSecretKeyBar'),fill=$r('div');fill.style.width=pct+'%';bar.append(fill);
 const desc=shared?
  (canOpen?'열쇠 10개가 모였어요! 문을 열면 초희귀 전설·환상 또는 거다이맥스와 +1~2단계 협동 도전이 시작돼요!':'포켓몬을 잡다 보면 열쇠가 나와요. 도후 '+dk+'개 + 민후 '+mk+'개 · '+(SECRET_ROOM_KEY_COST-total)+'개 더 모아요!'):
  '현재 함께 모은 열쇠 '+total+'개 (도후 '+dk+' · 민후 '+mk+') · 10개를 모으면 공용 태블릿(2인 협동)에서 비밀 전설의 방을 열 수 있어요!';
 const btn=button(canOpen?'✨ 열쇠 10개로 비밀의 방 열기!':(shared?'🔒 열쇠 '+total+'/'+SECRET_ROOM_KEY_COST:'🔒 2인 협동 전용'),openSecretRoom,'raidSecretOpenBtn'+(canOpen?' raidPrimary':''));
 btn.disabled=!canOpen||busy;btn.dataset.openSecretRoom='1';
 card.append(head,bar,$r('small','',desc),btn);
 return card;
}
function renderRaidMenu(){
 const shared=deviceMode()==='shared';
 const body=shell('협동 레이드',()=>requestSettings(renderLobby));
 body.classList.add('raidRaidLobby','raidEntry');
 if(shared)body.classList.add('raidSplitEntry');
 const intro=$r('div','raidEntryHero');
 const head=$r('div','raidEntryHead');
 head.append($r('h1','','⚔ '+raidTitle()),$r('p','',shared?'각자 화면에서 꾸미기·포켓몬 보기·상자 열기를 동시에 할 수 있어요!':'내 포켓몬을 키우며 혼자 도전해요.'));
 const roles=raidRoles(),trainers=$r('div','raidTrainerGrid'+(roles.length===1?' raidTrainerGridSolo':' raidSplitGrid'));
 intro.append(head,trainers,secretRoomVaultCard(),button('레이드 시작',beginRaidSelection,'raidPrimary raidEntryStart'));
 body.append(intro);
 const controls=$r('div','raidLobbyControls');
 controls.append(button('통합 포획 목록',()=>renderCollection(null,renderRaidMenu)));
 body.append(controls);
 root.append(body);
 if(shared){
  for(const r of roles){const pane=$r('div','raidSplitPane');pane.dataset.splitPane=r;trainers.append(pane);renderSplitPane(r)}
 }else{
  for(const r of roles)trainers.append(trainerCard(r,false));
 }
}
function bossStars(tier,mode=raidMode()){if(mode==='solo')return tier==='ordinary'?1:tier==='strong'?2:3;return tier==='ordinary'||tier==='strong'?1:tier==='elite'||tier==='legendary'?2:3}
function perceivedBossStars(boss,mode=boss?.mode||raidMode()){
 if(boss?.secretRoom)return 3;
 return Math.max(1,Math.min(3,Math.round(Number(boss?.stars)||bossStars(boss?.tier||'ordinary',mode))));
}
function starLabel(stars){return '★'.repeat(stars)+' '+(stars===1?'쉬움':stars===2?'보통':'어려움')}
function bossRarityTag(tier){return tier==='mythical'?'🌟 환상':tier==='legendary'?'✨ 전설':''}
function renderBossBoard(){if(!root)return;const body=shell('레이드 보스 선택');body.classList.add('raidRaidLobby','raidBossBoard');const mode=raidMode(),roles=raidRoles(),level=teamLevel(),next=Object.values(raidTiers(mode)).find(t=>t.level>level);body.append(button('↩ 캐릭터 화면',()=>{resetRaidSelection();renderLobby()},'raidBackToTrainer'),$r('p','raidUnlockText',raidRoles().map(r=>NAMES[r]+' Lv.'+profile(r).level).join(' · ')+(mode==='cooperative'?' · 팀 Lv.'+level:' · 1인 레이드(전설·환상은 2인 협동 전용)')+(next?' · '+next.label+' 해금 Lv.'+next.level:' · 현재 모드 모든 등급 도전 가능')),secretRoomVaultCard());if(!bossOptions.length){body.append($r('h2','',''+(previewError||'도전할 보스 3마리를 찾는 중…')));if(previewError)body.append(button('다시 불러오기',()=>{previewError='';renderBossBoard()},'raidPrimary'));else ensureBossOptions()}else{const grid=$r('div','raidBossChoiceGrid');for(const boss of bossOptions){const card=$r('div','raidBossChoice'),stars=perceivedBossStars(boss,mode),timing=raidBattleTiming(boss,mode,roles),stats=computeRaidBossStats(boss,mode,roles),rare=bossRarityTag(boss.tier);card.dataset.tier=boss.tier;card.dataset.stars=String(stars);const topRow=$r('div','raidBossCardBadges');topRow.append($r('strong','raidBossStars',starLabel(stars)));if(rare)topRow.append($r('span','raidBossRareTag',rare));card.append(topRow,$r('small','raidBossUnlock','해금 Lv.'+boss.requiredLevel),art(boss,{lazy:false}),$r('h2','',boss.name),$r('p','','타입 '+boss.types.map(t=>types[t]||t).join(' · ')),$r('small','','체력 '+stats.hp+' · 반격 공격 '+stats.attack+' · '+Math.round(timing.intervalMs/100)/10+'초'));const pickBoss=button(canChallenge(boss)?'도전하기':'레벨 부족',()=>{if(!canChallenge(boss))return;previewBoss=boss;selected={};ready={};rosterScroll={};renderLobby()},'raidPrimary');pickBoss.disabled=!canChallenge(boss);card.append(pickBoss);grid.append(card)}body.append(grid)}root.append(body)}
function selectedParty(role){const cur=selected[role];if(Array.isArray(cur))return cur;return cur?[cur]:[]}
function togglePartyMon(role,mon){
 const list=selectedParty(role).filter(x=>!x.practice),idx=list.findIndex(x=>x.id===mon.id);
 if(idx>=0)list.splice(idx,1);
 else if(list.length<3)list.push(mon);
 else{list.shift();list.push(mon)}
 selected[role]=list;ready[role]=false;renderLobby();
}
function renderLobby(){if(!root)return;if(!raidSelecting){renderRaidMenu();return}if(!previewBoss){renderBossBoard();return}for(const el of root.querySelectorAll?.('.raidRosterList[data-roster-role]')||[])rosterScroll[el.dataset.rosterRole]=el.scrollTop||0;const body=shell('출전 포켓몬 선택');body.classList.add('raidRaidLobby');if(previewBoss.secretRoom)body.classList.add('raidSecretRoomTheme');const mode=raidMode(),timing=raidBattleTiming(previewBoss,mode,raidRoles()),stats=computeRaidBossStats(previewBoss,mode,raidRoles()),hero=$r('div','raidBossPreview'+(previewBoss.secretRoom?' raidSecretPreview':'')),stars=perceivedBossStars(previewBoss,mode),rare=previewBoss.secretRoom?'🗝️ 비밀 전설의 방':bossRarityTag(previewBoss.tier);if(previewBoss){const info=$r('div','');info.append($r('h2','',previewBoss.name+' · '+starLabel(stars)+(rare?' · '+rare:'')),$r('p','','타입 '+previewBoss.types.map(t=>types[t]||t).join(' · ')),$r('p','','추천 공격 타입: '+recommendedTypes(previewBoss.types)),$r('small','',(previewBoss.secretRoom?'✨ +1~2단계 도전 문제 · 각자 최소 4문제 협동 · 포획 6회 · ':'')+'체력 '+stats.hp+' · 반격 공격 '+stats.attack+' · 첫 반격 '+Math.round(timing.firstMs/100)/10+'초 · 이후 '+Math.round(timing.intervalMs/100)/10+'초'));hero.append(art(previewBoss,{lazy:false}),info)}else{hero.append($r('p','',previewError||'레이드 보스를 찾는 중…'));if(previewError)hero.append(button('다시 불러오기',()=>{previewError="";renderLobby()}));else ensureBossOptions()}body.append(hero);if(!previewBoss){root.append(body);return}const controls=$r('div','raidLobbyControls');controls.append(button('↩ 캐릭터 화면',()=>{resetRaidSelection();renderLobby()}),button('↩ 보스 선택',()=>{previewBoss=null;selected={};ready={};rosterScroll={};renderLobby()}),button('통합 포획 목록',()=>renderCollection(null)),button('보유 몬스터 새로고침',async()=>{await Promise.all(raidRoles().map(sync));if(root&&!battle)renderLobby()}));body.append(controls);const grid=$r('div','raidRosterGrid');
 for(const role of raidRoles()){const p=profile(role),aScale=roleTuning(role).attackScale,card=$r('div','raidRoster'),party=selectedParty(role);card.append($r('h2','',NAMES[role]+' · Lv.'+p.level+' ('+party.length+'/'+Math.min(3,Math.max(1,p.roster.length))+'마리)'),$r('p','','경험치 '+p.xpPart+'/'+p.xpNeeded+' · 기본 공격력 '+raidAttackPower(p.level,0,1,1,aScale)+' · '+p.wins+'승'));const status=$r('small','',syncState[role]);status.dataset.raidSync=role;card.append(status);const list=$r('div','raidRosterList');list.dataset.rosterRole=role;if(!p.roster.length){list.append($r('p','','잡은 포켓몬이 없어요. 연습 파트너로 시작할 수 있어요.'))}
 for(const m of [...p.roster].sort((a,b)=>b.monLevel-a.monLevel||a.id-b.id)){
  const order=party.findIndex(x=>x.id===m.id)+1;
  const item=$r('div','raidMon');item.setAttribute('role','button');item.tabIndex=0;item.setAttribute('aria-pressed',String(order>0));
  const pointers=new Map();
  item.addEventListener('pointerdown',e=>{if(e?.target?.closest?.('.raidInlineUpgrade'))return;pointers.set(e?.pointerId??0,[e?.clientX||0,e?.clientY||0])});
  item.addEventListener('pointercancel',e=>pointers.delete(e?.pointerId??0));
  item.addEventListener('lostpointercapture',e=>pointers.delete(e?.pointerId??0));
  item.addEventListener('pointerup',e=>{if(e?.target?.closest?.('.raidInlineUpgrade'))return;const pid=e?.pointerId??0,start=pointers.get(pid);pointers.delete(pid);if(start&&Math.hypot((e?.clientX||0)-start[0],(e?.clientY||0)-start[1])>14)return;e?.preventDefault?.();togglePartyMon(role,m)});
  item.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&!e?.target?.closest?.('.raidInlineUpgrade')){e.preventDefault();togglePartyMon(role,m)}});
  item.addEventListener('click',e=>{if(e?.detail===0&&!e?.target?.closest?.('.raidInlineUpgrade'))togglePartyMon(role,m)});
  applyMonVisualClasses(item,m);
  if(order>0)item.classList.add('selected');
  if(monVisualTier(m.monLevel)>=30)item.append($r('span','raidCrownBadge','👑'));
  const topRow=$r('div','raidCardTopRow');
  if(order>0){const ob=$r('span','raidPartyOrderBadge',String(order));ob.dataset.partyOrder=String(order);topRow.append(ob)}
  if(m.specialCount>0)topRow.append($r('span','raidSpecialCorner','✦'));
  topRow.append($r('span','raidCountBadge',String(m.count)));
  item.append(topRow,art(m,{thumb:true}),$r('strong','',m.name),$r('small','raidMonLv','Lv.'+(m.monLevel||1)+(m.power?' · +'+m.power:'')),monXpBar(m));
  if(m.count>1&&m.normalCount>=1){
   const up=button('⬆ 강화',()=>{
    try{
     const scrollEl=root?.querySelector('.raidRosterList[data-roster-role="'+role+'"]');
     if(scrollEl)rosterScroll[role]=scrollEl.scrollTop||0;
     addEvent(role,'upgrade',{monId:m.id});
     const refreshed=profile(role).roster.find(x=>x.id===m.id);
     if(refreshed)selected[role]=selectedParty(role).map(x=>x.id===m.id?refreshed:x);
     renderLobby();
    }catch(e){alert(e.message)}
   },'raidInlineUpgrade');
   const stop=ev=>{ev.stopPropagation()};
   up.addEventListener('pointerdown',stop);up.addEventListener('pointerup',stop);up.addEventListener('click',stop);
   up.dataset.upgradeMon=String(m.id);
   item.append(up);
  }
  const traits=$r('div','raidMonTraits');traits.dataset.traitId=String(m.id);traits.dataset.role=role;traits.dataset.level=String(p.level);traits.dataset.power=String(m.power||0);traits.dataset.monLevel=String(m.monLevel||1);traits.append($r('small','','타입 확인 중…'));item.dataset.rosterId=String(m.id);item.dataset.monLevel=String(m.monLevel||1);item.append(traits);list.append(item)
 }
 card.append(list);
 if(!p.roster.length){
  const train=button('연습 몬스터 사용',()=>{selected[role]=[{id:role==='dohu'?1:4,name:role==='dohu'?'연습 파트너 A':'연습 파트너 B',power:0,monLevel:1,practice:true}];ready[role]=false;renderLobby()});train.classList.add('raidPractice');card.append(train);
 }
 if(party.length){
  const chosen=$r('div','raidChosenInfo');
  const slots=$r('div','raidSelectedSlots');
  party.forEach((m,idx)=>{const chip=$r('span','raidSelectedSlot',(idx+1)+' '+m.name+' Lv.'+(m.monLevel||1));slots.append(chip)});
  chosen.append(slots);
  const affinity=$r('small','raidAffinity','대표 상성 확인 중…');chosen.append(affinity);card.append(chosen);
  const boss=previewBoss,lead=party[0];
  details(lead,boss).then(d=>{if(!affinity.isConnected)return;const best=d.moves[0],mult=effectiveness(best.type,boss.types);affinity.textContent='선봉 '+best.name+' ×'+mult+(mult===0?' · '+immunityReason(best.type,boss.types):'');affinity.dataset.good=String(mult>1)}).catch(()=>{if(affinity.isConnected)affinity.textContent='공격 정보를 불러오지 못했어요.'});
 }
 const start=tap(ready[role]?'✓ 준비 완료':'⚔ '+NAMES[role]+' 시작',()=>markReady(role),'raidPrimary raidReadyButton');start.dataset.readyRole=role;start.disabled=busy||!party.length;start.setAttribute('aria-pressed',String(!!ready[role]));card.append(start);grid.append(card)}body.append(grid);root.append(body);for(const el of body.querySelectorAll?.('.raidRosterList[data-roster-role]')||[]){const top=rosterScroll[el.dataset.rosterRole];if(top)el.scrollTop=top}watchTraits(body)}
function markReady(role){if(!root||busy||!previewBoss||!selectedParty(role).length||!raidRoles().includes(role))return;ready[role]=!ready[role];const b=root.querySelector('[data-ready-role="'+role+'"]');if(b){b.textContent=ready[role]?'✓ 준비 완료':'⚔ '+NAMES[role]+' 시작';b.setAttribute('aria-pressed',String(ready[role]))}if(raidRoles().length&&raidRoles().every(r=>ready[r]&&selectedParty(r).length))startRaid()}
async function renderRaidEvolution(role,m,back=renderLobby){const ticket=session;const body=shell(NAMES[role]+'의 진화');body.append($r('p','','진화 정보를 불러오는 중…'),button('↩ 돌아가기',back));root.append(body);try{const choices=await getCatchEvolutionChoices(m.id);if(!root||session!==ticket||!body.isConnected)return;body.firstChild.textContent=choices.length?'진화할 모습을 골라 주세요.':'더 진화할 수 없어요.';const list=$r('div','raidRosterList');for(const target of choices){const cost=target.mega?4:2,btn=button('',()=>{if(m.count<cost+1||m.normalCount<cost)return;if(!confirm((cost+1)+'마리 중 일반 '+cost+'마리를 사용해 진화할까요? (특별 외형은 보호돼요)'))return;try{addEvent(role,'raidEvolve',{from:m.id,mon:cleanMon(target),cost,via:'unified'});const next=profile(role).roster.find(x=>x.id===target.id);if(next){selected[role]=[next];ready[role]=false;sound('special')}back()}catch(e){alert(e.message)}},'raidMon');btn.disabled=m.count<cost+1||m.normalCount<cost;btn.append(art(target,{thumb:true}),$r('strong','',target.name),$r('small','',m.normalCount+' / '+cost+' 일반'));list.append(btn)}body.insertBefore(list,body.lastChild)}catch{if(body.isConnected)body.firstChild.textContent='진화 정보를 불러오지 못했어요.'}}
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
function resetRaidSelection(){session++;raidSelecting=false;previewBoss=null;bossOptions=[];previewBusy=false;previewError='';selected={};ready={};rosterScroll={};resetPaneState()}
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
function saveRaidBalancePatch(patch){
 const roles=activeRole()?[activeRole()]:ROLES;
 if(!validConfigPatch(patch))throw Error('레이드 설정을 확인해 주세요.');
 for(const role of roles)setRoleConfig(role,patch);
}
let aiAnalysisLoadPromise=null;
function loadAiAnalysisModule(){
 if(window.PokedexAiAnalysis)return Promise.resolve(window.PokedexAiAnalysis);
 if(aiAnalysisLoadPromise)return aiAnalysisLoadPromise;
 aiAnalysisLoadPromise=new Promise(resolve=>{
  if(typeof document==='undefined'||!document.head?.append){resolve(null);return}
  const s=document.createElement('script');
  s.src='js/ai-analysis.js?v='+APP_VERSION;
  s.async=true;
  s.onload=()=>resolve(window.PokedexAiAnalysis||null);
  s.onerror=()=>{aiAnalysisLoadPromise=null;resolve(null)};
  document.head.append(s);
 });
 return aiAnalysisLoadPromise;
}
function buildAiAnalysisContext(){
 return {
  storage:localStorage,
  getToken:raidAiToken,
  fetch:globalThis.fetch,
  profile,
  roleConfig,
  effectiveTypeConfig,
  normalizeTypeKey,
  stepStage,
  QUESTION_CATALOG
 };
}
function buildAiBatchPatch(role,learner,selectedOnly=false,edits=null){
 const cfg=roleConfig(role),patch={},ov={};
 if(!learner)return null;
 const hr=edits?.handRatio!==undefined?clampRatio(edits.handRatio,cfg.handRatio):learner.recommendedHandRatio;
 const tr=edits?.traceRatio!==undefined?clampRatio(edits.traceRatio,cfg.traceRatio):learner.recommendedTraceRatio;
 const applyRatios=!selectedOnly||edits?.ratioChecked;
 if(applyRatios&&Number.isInteger(hr)&&hr!==cfg.handRatio)patch.handRatio=hr;
 if(applyRatios&&Number.isInteger(tr)&&tr!==cfg.traceRatio)patch.traceRatio=tr;
 for(const rec of learner.typeRecommendations||[]){
  if(selectedOnly&&!edits?.types?.[rec.typeKey]?.checked)continue;
  const eff=effectiveTypeConfig(role,rec.typeKey,cfg);if(!eff)continue;
  const eEntry=edits?.types?.[rec.typeKey];
  const targetStage=eEntry?.stage||((rec.action==='up'||rec.action==='down')?rec.recommendedStage:rec.currentStage);
  const targetWeight=eEntry?.weight!==undefined?Number(eEntry.weight):rec.recommendedWeight;
  const sub={};
  if(isValidStage(targetStage)&&targetStage!==eff.stage)sub.stage=targetStage;
  if(Number.isInteger(targetWeight)&&targetWeight>=10&&targetWeight<=300&&targetWeight!==eff.weight)sub.weight=targetWeight;
  if(Object.keys(sub).length)ov[rec.typeKey]=sub;
 }
 if(Object.keys(ov).length)patch.typeOverrides=ov;
 return Object.keys(patch).length?patch:null;
}
function openAiAnalysisModal(entry,statusMsg=''){
 if(!root)return;
 for(const old of root.querySelectorAll?.('.raidAiModalBackdrop')||[])old.remove();
 const backdrop=$r('div','raidAiModalBackdrop');
 backdrop.setAttribute('role','dialog');
 backdrop.setAttribute('aria-modal','true');
 backdrop.setAttribute('aria-label','Gemini AI 일일 학습 분석');
 const modal=$r('div','raidAiModal');
 const head=$r('div','raidAiModalHead');
 head.append($r('h2','','🤖 AI 일일 학습 분석'));
 const closeModal=()=>backdrop.remove();
 const xBtn=button('✕',closeModal,'raidExit raidAiClose');xBtn.setAttribute('aria-label','닫기');
 head.append(xBtn);modal.append(head);
 const body=$r('div','raidAiModalBody');
 if(!entry){
  body.append($r('p','raidAiStatusMsg',statusMsg||'오늘 학습 분석 결과가 아직 없어요.'));
  modal.append(body);
  const footer=$r('div','raidAiFooter');
  const later=button('나중에 보기',closeModal);later.dataset.aiDismiss='1';
  footer.append(later);modal.append(footer);backdrop.append(modal);root.append(backdrop);
  return;
 }
 const roleList=deviceMode()==='personal'&&activeRole()?[activeRole()]:ROLES;
 const edits={dohu:{ratioChecked:false,types:{}},minhu:{ratioChecked:false,types:{}}};
 for(const role of roleList){
  const learner=entry.learners?.[role];if(!learner)continue;
  const sec=$r('section','raidAiSection');sec.dataset.aiRoleSection=role;
  sec.append($r('h3','','['+NAMES[role]+' AI 학습 분석]'),$r('small','raidAiMeta','분석 일시: '+(entry.analyzedLabel||formatKstDateTime(entry.analyzedAt))));
  if(learner.summary)sec.append($r('p','raidAiSummary',learner.summary));
  if(learner.recommendedHandRatio!==learner.currentHandRatio||learner.recommendedTraceRatio!==learner.currentTraceRatio){
   sec.append($r('div','raidAiRatioNote','입력 비율 제안: 손글씨 '+learner.currentHandRatio+'% → '+learner.recommendedHandRatio+'% · 따라 쓰기 '+learner.currentTraceRatio+'% → '+learner.recommendedTraceRatio+'%'));
  }
  const recs=learner.typeRecommendations||[];
  if(!recs.length){sec.append($r('p','raidAiEmpty','V131+ 세부 난이도 집계 기록이 아직 없어요.'))}
  for(const rec of recs.slice(0,12)){
   const card=$r('div','raidAiCard raidAiCard_'+rec.action);card.dataset.aiCard=role+':'+rec.typeKey;
   const subLabel=SUBJECT_NAMES[rec.subject]||rec.subject;
   const actionLabel=rec.action==='up'?rec.currentStage+' → '+rec.recommendedStage+' 상향 추천':rec.action==='down'?rec.currentStage+' → '+rec.recommendedStage+' 하향 추천':rec.action==='hold'?rec.currentStage+' 보류 (표본 부족)':rec.currentStage+' 유지 추천';
   card.append($r('strong','raidAiCardTitle',subLabel+' · '+rec.name),$r('span','raidAiActionBadge',actionLabel),$r('small','raidAiReason',rec.reason||'집계 통계 기반 안내'));
   sec.append(card);
  }
  body.append(sec);
 }
 // Detail adjustment panel (hidden until "상세 조정" is clicked)
 const detailPanel=$r('div','raidAiDetailPanel');detailPanel.hidden=true;detailPanel.dataset.aiDetailPanel='1';
 for(const role of roleList){
  const learner=entry.learners?.[role];if(!learner)continue;
  const cfg=roleConfig(role),dSec=$r('div','raidAiDetailRole');dSec.append($r('h4','',NAMES[role]+' 상세 조정'));
  edits[role].handRatio=learner.recommendedHandRatio;edits[role].traceRatio=learner.recommendedTraceRatio;
  const ratioRow=$r('div','raidAiDetailRatios'),rChk=$r('input');rChk.type='checkbox';
  rChk.checked=learner.recommendedHandRatio!==learner.currentHandRatio||learner.recommendedTraceRatio!==learner.currentTraceRatio;
  edits[role].ratioChecked=rChk.checked;rChk.onchange=()=>{edits[role].ratioChecked=rChk.checked};
  const hSel=$r('select'),tSel=$r('select');
  for(const v of [0,10,15,20,25,30,35,40,50,65,80,100]){const op=$r('option','',v+'%');op.value=String(v);hSel.append(op);const op2=$r('option','',v+'%');op2.value=String(v);tSel.append(op2)}
  hSel.value=String(learner.recommendedHandRatio);tSel.value=String(learner.recommendedTraceRatio);
  hSel.onchange=()=>{edits[role].handRatio=Number(hSel.value);rChk.checked=true;edits[role].ratioChecked=true};
  tSel.onchange=()=>{edits[role].traceRatio=Number(tSel.value);rChk.checked=true;edits[role].ratioChecked=true};
  const rLb=$r('label','raidTypeCheck');rLb.append(rChk,$r('span','','손글씨·따라쓰기 비율 적용'));
  const hw=$r('label','raidMiniField');hw.append($r('span','','손글씨'),hSel);
  const tw=$r('label','raidMiniField');tw.append($r('span','','따라쓰기'),tSel);
  ratioRow.append(rLb,hw,tw);dSec.append(ratioRow);
  for(const rec of learner.typeRecommendations||[]){
   const spec=QUESTION_CATALOG[rec.typeKey];if(!spec)continue;
   const row=$r('div','raidAiDetailRow'),chk=$r('input');chk.type='checkbox';
   const actionable=rec.action==='up'||rec.action==='down'||rec.recommendedWeight!==rec.currentWeight;
   chk.checked=actionable;chk.dataset.aiCheck=role+':'+rec.typeKey;
   edits[role].types[rec.typeKey]={checked:actionable,stage:rec.recommendedStage,weight:rec.recommendedWeight};
   chk.onchange=()=>{edits[role].types[rec.typeKey].checked=chk.checked};
   const stSel=$r('select');stSel.dataset.aiStage=role+':'+rec.typeKey;
   for(const s of CURRICULUM_STAGES){if(!stageInRange(s.id,[spec.minStage,spec.maxStage]))continue;const op=$r('option','',s.id);op.value=s.id;stSel.append(op)}
   stSel.value=rec.recommendedStage;stSel.onchange=()=>{edits[role].types[rec.typeKey].stage=stSel.value;chk.checked=true;edits[role].types[rec.typeKey].checked=true};
   const wtSel=$r('select');wtSel.dataset.aiWeight=role+':'+rec.typeKey;
   for(const [wv,wl] of [[50,'0.5×'],[100,'1×'],[150,'1.5×'],[200,'2×'],[300,'3×']]){const op=$r('option','',wl);op.value=String(wv);wtSel.append(op)}
   wtSel.value=String(rec.recommendedWeight);wtSel.onchange=()=>{edits[role].types[rec.typeKey].weight=Number(wtSel.value);chk.checked=true;edits[role].types[rec.typeKey].checked=true};
   const lb=$r('label','raidTypeCheck');lb.append(chk,$r('span','',rec.name));
   row.append(lb,stSel,wtSel);dSec.append(row);
  }
  detailPanel.append(dSec);
 }
 const applySelected=button('선택한 변경만 적용',()=>{
  let applied=0;
  for(const role of roleList){const patch=buildAiBatchPatch(role,entry.learners?.[role],true,edits[role]);if(patch){try{setRoleConfig(role,patch);applied++}catch(e){alert(e.message)}}}
  closeModal();if(applied&&root&&parentUnlocked)renderSettings();
 },'raidPrimary');applySelected.dataset.aiApplySelected='1';
 detailPanel.append(applySelected);body.append(detailPanel);modal.append(body);
 const footer=$r('div','raidAiFooter');
 const applyAll=button('추천 변경 적용',()=>{
  let applied=0;
  for(const role of roleList){const patch=buildAiBatchPatch(role,entry.learners?.[role],false,null);if(patch){try{setRoleConfig(role,patch);applied++}catch(e){alert(e.message)}}}
  closeModal();if(applied&&root&&parentUnlocked)renderSettings();
 },'raidPrimary');applyAll.dataset.aiApplyAll='1';
 const detailBtn=button('상세 조정',()=>{detailPanel.hidden=!detailPanel.hidden});detailBtn.dataset.aiDetailToggle='1';
 const laterBtn=button('나중에 보기',closeModal);laterBtn.dataset.aiDismiss='1';
 footer.append(applyAll,detailBtn,laterBtn);modal.append(footer);
 backdrop.append(modal);root.append(backdrop);
}
async function triggerDailyAiAnalysis({manual=false,nowMs=Date.now()}={}){
 const mod=await loadAiAnalysisModule();
 if(!root||!parentUnlocked||!root.classList.contains('raidSettingsScreen'))return null;
 if(!mod){if(manual)openAiAnalysisModal(null,'AI 분석 모듈을 불러오지 못했어요. 게임과 부모 설정은 정상 이용할 수 있어요.');return null}
 const dateKey=mod.kstParts(nowMs).dateKey;
 const cached=mod.getCachedAnalysis(localStorage,dateKey);
 if(cached){
  if(manual){openAiAnalysisModal(cached);return {status:'cached',analysis:cached,calledApi:false}}
  if(!cached.popupShown){mod.markPopupShown(localStorage,dateKey);openAiAnalysisModal(cached)}
  return {status:'cached',analysis:cached,calledApi:false};
 }
 const res=await mod.runDailyAnalysis(buildAiAnalysisContext(),{force:false,nowMs});
 if(!root||!parentUnlocked||!root.classList.contains('raidSettingsScreen'))return res;
 if(res?.analysis){
  if(manual||!res.analysis.popupShown){mod.markPopupShown(localStorage,res.analysis.dateKey);openAiAnalysisModal(res.analysis)}
 }else if(manual){
  openAiAnalysisModal(null,res?.reason||'오늘 분석 결과를 준비하지 못했어요.');
 }
 return res;
}
function renderSettings(){if(!root||!parentUnlocked)return;const body=shell('기기 연결 · 부모 설정');const cfg=settings(),layout=$r('div','raidRosterGrid raidSettingsGrid'+(deviceMode()==='personal'?' raidSettingsPersonal':' raidSettingsShared'));const kind=$r('div','raidDeviceChoices');kind.append($r('label','','기기 종류'));const kinds=$r('div','raidModeChoice');for(const [value,label] of [['phone','스마트폰'],['tablet','일반 태블릿'],['large','대형 태블릿']]){const wrap=$r('label'),check=$r('input');check.type='radio';check.name='raidDeviceKind';check.checked=deviceKind()===value;check.onchange=()=>{const now=settings();now.deviceKind=value;if(value!=='large')now.deviceMode='personal';saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings()};wrap.append(check,document.createTextNode(label));kinds.append(wrap)}kind.append(kinds);body.append(kind);const mode=$r('div','raidModeChoice');for(const [value,label] of [['personal','개인 기기 · 1인'],['shared','공용 태블릿 · 2인']]){const wrap=$r('label'),check=$r('input');check.type='radio';check.name='raidDeviceMode';check.checked=deviceMode()===value;check.disabled=value==='shared'&&deviceKind()!=='large';check.onchange=()=>{if(value==='shared'&&deviceKind()!=='large')return;const now=settings();now.deviceMode=value;saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings()};wrap.append(check,document.createTextNode(label));mode.append(wrap)}body.append(mode);if(deviceKind()!=='large')body.append($r('small','raidSetupHint','2인 레이드는 대형 공용 태블릿에서만 이용할 수 있어요.'));const configured=(deviceMode()==='shared'||parentMode())?ROLES.every(r=>cfg.accounts?.[r]):activeRole()&&cfg.accounts?.[activeRole()];if(!configured)body.append($r('p','raidSetupHint','원래 기기에서 처음 등록하고, 다른 기기에서는 같은 아이디로 로그인하세요.'));if(deviceMode()==='personal'){const choose=$r('div','raidModeChoice');for(const r of [...ROLES,'parent']){const b=button(r==='parent'?'엄빠':NAMES[r],()=>{const now=settings();now.active=r;saveSettings(now);resetRaidSelection();applyDeviceMode();renderSettings();if(r==='parent')ROLES.forEach(scheduleSync)});b.dataset.parentUser=r;b.classList.toggle('selected',r==='parent'?parentMode():activeRole()===r);b.setAttribute('aria-pressed',String(r==='parent'?parentMode():activeRole()===r));choose.append(b)}body.append($r('label','','사용자'),choose)}
 body.append($r('small','raidSetupHint','무료 한도 절약: 새 기록은 자동 전송하고, 전체 자동 조회는 기록량에 따라 15분 이상 간격으로 진행해요. 원격 변경은 진행 중인 문제를 건드리지 않고 다음 문제부터 반영돼요.'));
 const aiTopBar=$r('div','raidAiTopBar');
 const aiBtn=button('🤖 AI 학습 분석',()=>triggerDailyAiAnalysis({manual:true}),'raidAiBtn');
 aiBtn.dataset.openAiAnalysis='1';aiTopBar.append(aiBtn,$r('small','raidSetupHint','하루 1회 익명 집계 분석 · 승인 전 자동 변경 없음'));
 body.append(aiTopBar);
 if(parentMode()){const bar=$r('div','raidParentManagement');bar.append($r('strong','','두 아이 관리'),$r('small','','각 아이의 기존 계정으로 로그인하면 같은 기기에서 두 아이의 학습 통계와 포획 현황을 확인할 수 있어요.'));const refresh=button('두 아이 지금 동기화',async()=>{refresh.disabled=true;try{await Promise.all(ROLES.filter(r=>settings().codes[r]).map(sync))}finally{refresh.disabled=false;refreshSync()}},'raidPrimary');refresh.disabled=!ROLES.some(r=>cfg.codes[r]);refresh.dataset.parentSync='';bar.append(refresh);body.append(bar)}
 const formatPreview=(box,q)=>{
  box.replaceChildren();
  if(!q){box.textContent='미리 보기를 만들지 못했어요.';return}
  box.append($r('strong','raidPreviewTitle',q.title+' ('+q.stage+')'));
  if(q.typeKey==='math:clock'&&q.clockHour){const cw=$r('div','raidClockWrap raidPreviewSvg');cw.innerHTML=buildClockSvg(q.clockHour,q.clockMinute||0);box.append(cw)}
  if(q.svgVisual){const sw=$r('div','raidSvgCue raidPreviewSvg');sw.innerHTML=q.svgVisual;box.append(sw)}
  if(q.emoji)box.append($r('div','raidPreviewEmoji',q.emoji));
  if(q.visual)box.append($r('p','raidPreviewVisual',q.visual));
  if(q.choiceOnly&&q.keys?.length)box.append($r('small','raidPreviewOpts','선택지: '+q.keys.join(' · ')));
  box.append($r('small','raidPreviewAns','정답: '+q.answer));
 };
 for(const role of ROLES){if(deviceMode()==='personal'&&activeRole()&&activeRole()!==role)continue;const card=$r('div','raidSetting');const p=profile(role),curCfg=roleConfig(role),defCfg=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu,birth=CHILD_BIRTH[role],fullAge=childFullAge(role),recStage=recommendedAgeStage(role);
 const ownedSummary=$r('p','','보유 '+p.roster.length+'종 '+p.roster.reduce((n,m)=>n+m.count,0)+'마리');ownedSummary.dataset.parentOwned=role;
 const lastPlayHeading=$r('h2','raidLastPlay',NAMES[role]+' · '+formatKstDateTime(lastPlayTimestamp(role)));lastPlayHeading.dataset.parentLastPlay=role;
 card.append(lastPlayHeading,ownedSummary);
 const stageBadges=$r('div','raidStageBadgeRow');
 stageBadges.append($r('span','raidStageBadge',birth.year+'년 '+birth.month+'월생 · 만 '+fullAge+'세'),$r('span','raidStageBadge','권장 기본 '+recStage),$r('span','raidStageBadge raidStageBadgeActive','현재 적용 '+curCfg.stage+(curCfg.hasExplicitStage?' (부모 지정)':' (연령 기본)')));
 card.append(stageBadges);
 const status=$r('small','',syncState[role]);status.dataset.raidSync=role;card.append(status);
 accountPanel(role,card);
 if(cfg.codes[role])card.append(button('지금 동기화',async()=>{await sync(role);if(root)renderSettings()}));
 const recovery=$r('details','raidAdvanced raidRecovery');recovery.dataset.legacyRecovery=role;recovery.hidden=!needsLegacyRecovery(role);recovery.append($r('summary','','이전 기록 복구'));
 const owned=legacyItems(),total=owned.reduce((n,m)=>n+m.count,0);
 if(legacyPending(role)){recovery.append($r('small','','옮기지 않은 이전 기록 '+new Set(owned.map(m=>m.id)).size+'종 '+total+'마리'));recovery.append(button('기존 기록 가져오기',async()=>{if(!confirm('이 기기의 기존 공용 기록을 '+NAMES[role]+'에게 가져올까요? 원본은 그대로 남습니다.'))return;try{const n=importExisting(role);await sync(role);alert(n.species+'종 '+n.total+'마리 새로 가져왔어요.');if(root)renderSettings()}catch(e){alert(e.message)}}))}
 recovery.append(button('기존 기록·백업 열기',()=>{close();openLegacyBackupSettings()}));
 const oldPair=$r('details','raidAdvanced');oldPair.append($r('summary','','이전 기기 연결'));pairingPanel(role,oldPair);recovery.append(oldPair);
 const advanced=$r('details','raidAdvanced'),summary=$r('summary','','이전 연결 코드');advanced.append(summary);const field=$r('input');field.type='password';field.autocomplete='off';field.placeholder='기존 연결 코드';field.value=cfg.codes[role]||'';advanced.append(field,button('표시/숨기기',()=>{field.type=field.type==='password'?'text':'password'}),button('기존 코드로 복구',async()=>{try{linkCode(role,field.value);await sync(role);if(root)renderSettings()}catch(e){alert(e.message)}}));recovery.append(advanced);card.append(recovery);

 const subject=$r('select'),stageSel=$r('select');
 for(const [v,t] of [['mixed','전 영역 섞기 (8영역)'],...Object.entries(SUBJECT_NAMES)]){const op=$r('option','',t);op.value=v;subject.append(op)}
 for(const s of CURRICULUM_STAGES){const op=$r('option','',s.label+(s.id===recStage?' (나이 권장)':''));op.value=s.id;stageSel.append(op)}
 subject.dataset.configSubject=role;stageSel.dataset.configStage=role;subject.value=curCfg.subject;stageSel.value=curCfg.stage;
 const handSel=$r('select'),traceSel=$r('select'),cSel=$r('select'),aSel=$r('select');
 handSel.dataset.configHand=role;traceSel.dataset.configTrace=role;cSel.dataset.configCounter=role;aSel.dataset.configAttack=role;
 for(const v of [0,10,15,20,25,30,35,40,50,65,80,100]){const op=$r('option','',v+'%'+(v===defCfg.handRatio?' (기본)':''));op.value=String(v);handSel.append(op)}
 for(const v of [0,10,15,20,25,30,40,50,65,80,100]){const op=$r('option','',v+'%'+(v===defCfg.traceRatio?' (기본)':''));op.value=String(v);traceSel.append(op)}
 for(const v of [0.7,0.8,0.9,1,1.1,1.2,1.3,1.4,1.5,1.6,1.8]){const op=$r('option','',Math.round(v*100)+'%'+(v===defCfg.counterScale?' (기본)':''));op.value=String(v);cSel.append(op)}
 for(const v of [0.7,0.8,0.85,0.9,1,1.1,1.2,1.3,1.4,1.5,1.6]){const op=$r('option','',Math.round(v*100)+'%'+(v===defCfg.attackScale?' (기본)':''));op.value=String(v);aSel.append(op)}
 handSel.value=String(curCfg.handRatio);traceSel.value=String(curCfg.traceRatio);cSel.value=String(curCfg.counterScale);aSel.value=String(curCfg.attackScale);
 const update=patch=>{try{setRoleConfig(role,patch)}catch(e){alert(e.message);refreshSync()}};
 subject.onchange=()=>update({subject:subject.value});
 stageSel.onchange=()=>{update({stage:stageSel.value,level:stageToLegacyLevel(stageSel.value)});if(root&&parentUnlocked)renderSettings()};
 handSel.onchange=()=>update({handRatio:Number(handSel.value)});traceSel.onchange=()=>update({traceRatio:Number(traceSel.value)});
 cSel.onchange=()=>update({counterScale:Number(cSel.value)});aSel.onchange=()=>update({attackScale:Number(aSel.value)});
 const bulkRow=$r('div','raidBulkRow'),resetOvLabel=$r('label','raidTypeCheck'),resetOvChk=$r('input');
 resetOvChk.type='checkbox';resetOvChk.dataset.bulkResetOverrides=role;
 resetOvLabel.append(resetOvChk,$r('span','','개별 유형 난이도도 함께 초기화'));
 const bulkApply=button('선택 단계 일괄 적용',()=>{
  const nextStage=stageSel.value,patch={stage:nextStage,level:stageToLegacyLevel(nextStage)};
  if(resetOvChk.checked){
   const clearOv={};for(const k of STUDY_TYPE_KEYS)clearOv[k]={stage:null};
   patch.typeOverrides=clearOv;
  }
  update(patch);if(root&&parentUnlocked)renderSettings();
 });
 bulkApply.dataset.bulkApplyStage=role;
 const restoreAge=button('만 나이 권장값('+recStage+') 복원',()=>{
  const clearOv={};for(const k of STUDY_TYPE_KEYS)clearOv[k]={stage:null};
  update({stage:recStage,level:stageToLegacyLevel(recStage),questionTypes:defaultQuestionTypes(role,recStage),typeOverrides:clearOv});
  if(root&&parentUnlocked)renderSettings();
 });
 restoreAge.dataset.restoreAgeStage=role;
 bulkRow.append(resetOvLabel,bulkApply,restoreAge);
 const shareDifficulty=button('현재 과목·난이도 모든 기기에 적용',()=>update({subject:subject.value,stage:stageSel.value,level:stageToLegacyLevel(stageSel.value),handRatio:Number(handSel.value),traceRatio:Number(traceSel.value),counterScale:Number(cSel.value),attackScale:Number(aSel.value)}));shareDifficulty.dataset.shareDifficulty=role;
 const resetAll=button('↺ 기본값으로 초기화',()=>{update(defaultRoleConfigPatch(role));if(root&&parentUnlocked)renderSettings()});resetAll.dataset.resetDefaults=role;
 const ratioGrid=$r('div','raidTuningGrid');
 const hWrap=$r('div','raidTuningField');hWrap.append($r('label','','손글씨 비율'),handSel);
 const trWrap=$r('div','raidTuningField');trWrap.append($r('label','','따라 쓰기 비율'),traceSel);
 const cwWrap=$r('div','raidTuningField');cwWrap.append($r('label','','반격 간격 배율'),cSel);
 const awWrap=$r('div','raidTuningField');awWrap.append($r('label','','공격력 배율'),aSel);
 ratioGrid.append(hWrap,trWrap,cwWrap,awWrap);
 card.append($r('label','','학습 영역'),subject,$r('label','','전체 난이도 (18단계 · 만 나이 기반)'),stageSel,bulkRow,ratioGrid,shareDifficulty,resetAll,$r('small','raidStudyHint','변경 시 새 설정만 하나의 이벤트로 저장돼요. 생일이 지나 권장값이 바뀌어도 부모가 지정한 난이도는 자동으로 바뀌지 않아요.'));

 // 8-domain collapsible accordions with per-type override, weight, input mode, ratios, live preview, recent stats, and approval-only rec
 const typePanel=$r('details','raidAdvanced raidQuestionSettings');typePanel.append($r('summary','','문제 유형별 세부 설정 (8개 영역 · '+STUDY_TYPE_KEYS.size+'유형)'));
 typePanel.append($r('small','','누리과정 공식 5개 영역과 구분되는 앱 자체 8개 영역 · 18단계(공식 교육과정 단계 아님). 영어는 유아 파닉스 자체 단계예요.'));
 const readyRecs={};
 for(const k of STUDY_TYPE_KEYS){const eff=effectiveTypeConfig(role,k,curCfg),rec=recommendTypeStage(role,k,eff.stage,p.study);if(rec.ready&&rec.targetStage!==eff.stage)readyRecs[k]=rec}
 if(Object.keys(readyRecs).length){
  const bulkRecBtn=button('✨ 추천 단계 '+Object.keys(readyRecs).length+'건 모두 승인·적용',()=>{
   const ov={};for(const [tk,r] of Object.entries(readyRecs))ov[tk]={stage:r.targetStage};
   update({typeOverrides:ov});if(root&&parentUnlocked)renderSettings();
  },'raidPrimary');
  bulkRecBtn.dataset.applyAllRecs=role;typePanel.append(bulkRecBtn);
 }
 const statsByType={};for(const bk of p.study.buckets||[]){statsByType[bk.k]||={n:0,ok:0,sk:0,w:0,ms:0};const s=statsByType[bk.k];s.n+=bk.n;s.ok+=bk.ok;s.sk+=bk.sk;s.w+=bk.w;s.ms+=bk.ms}
 for(const [sub,label] of Object.entries(SUBJECT_NAMES)){
  const subTypes=[...STUDY_TYPE_KEYS].filter(k=>QUESTION_CATALOG[k].subject===sub);
  const enabledCount=subTypes.filter(k=>effectiveTypeConfig(role,k,curCfg)?.enabled).length;
  const acc=$r('details','raidSubjectAccordion');acc.dataset.subjectAccordion=role+':'+sub;
  const accSummary=$r('summary','',label+' ('+enabledCount+'/'+subTypes.length+'개 사용 중)');
  const listWrap=$r('div','raidTypeDetailList');
  acc.append(accSummary,listWrap);
  const populateSubjectAccordion=()=>{
   if(acc.dataset.populated==='1')return;
   acc.dataset.populated='1';
   const liveCfg=roleConfig(role);
   for(const k of subTypes){
    const eff=effectiveTypeConfig(role,k,liveCfg),spec=eff.spec,rec=recommendTypeStage(role,k,eff.stage,p.study),stInfo=statsByType[k];
    const row=$r('div','raidTypeDetailCard');row.dataset.typeRow=role+':'+k;
    const head=$r('div','raidTypeDetailHead');
    const lb=$r('label','raidTypeCheck'),ck=$r('input');ck.type='checkbox';ck.checked=eff.enabled;ck.dataset.typeRole=role;ck.dataset.questionType=k;
    ck.onchange=()=>{
     const nextSet=new Set((roleConfig(role).questionTypes||[]).map(normalizeTypeKey).filter(x=>STUDY_TYPE_KEYS.has(x)));
     if(ck.checked)nextSet.add(k);else nextSet.delete(k);
     if(!nextSet.size){ck.checked=true;alert('한 가지 이상의 문제 유형을 선택해 주세요.');return}
     const cnt=subTypes.filter(x=>nextSet.has(x)).length;
     accSummary.textContent=label+' ('+cnt+'/'+subTypes.length+'개 사용 중)';
     update({questionTypes:[...nextSet],typeOverrides:{[k]:{enabled:ck.checked}}});
    };
    lb.append(ck,$r('strong','',spec.name));
    const applied=$r('span','raidTypeAppliedBadge','적용 '+eff.stage+(eff.stageIsOverride?' (개별)':' (전체)'));applied.dataset.typeApplied=role;applied.dataset.questionType=k;
    head.append(lb,applied);row.append(head);
    row.append($r('small','raidTypeMeta',spec.curriculum+' · 지원 '+spec.minStage+'~'+spec.maxStage+' · '+spec.stageDesc));
    const ctrls=$r('div','raidTypeControls');
    const stSel=$r('select');stSel.dataset.typeStage=role;stSel.dataset.questionType=k;
    const follow=$r('option','','전체 기본('+liveCfg.stage+') 따르기');follow.value='';stSel.append(follow);
    for(const s of CURRICULUM_STAGES){if(!stageInRange(s.id,[spec.minStage,spec.maxStage]))continue;const op=$r('option','',s.id+' ('+stageLabel(s.id)+')');op.value=s.id;stSel.append(op)}
    stSel.value=eff.stageIsOverride?eff.stage:'';
    stSel.onchange=()=>{update({typeOverrides:{[k]:{stage:stSel.value||null}}});if(root&&parentUnlocked)renderSettings()};
    const wtSel=$r('select');wtSel.dataset.typeWeight=role;wtSel.dataset.questionType=k;
    for(const [wv,wl] of [[50,'낮음 0.5×'],[100,'보통 1×'],[150,'자주 1.5×'],[200,'많이 2×'],[300,'집중 3×']]){const op=$r('option','',wl);op.value=String(wv);wtSel.append(op)}
    wtSel.value=String(eff.weight);
    wtSel.onchange=()=>update({typeOverrides:{[k]:{weight:Number(wtSel.value)}}});
    const stW=$r('label','raidMiniField');stW.append($r('span','','난이도'),stSel);
    const wtW=$r('label','raidMiniField');wtW.append($r('span','','출제 비중'),wtSel);
    ctrls.append(stW,wtW);
    if(spec.inputModes.includes('hand')||spec.inputModes.includes('trace')){
     const imSel=$r('select');imSel.dataset.typeInputMode=role;imSel.dataset.questionType=k;
     for(const [iv,il] of [['','전체 설정 따르기'],['choice','선택·키패드만'],['guided','단계별 쓰기·따라쓰기'],['hand','협동 손글씨 우선']]){const op=$r('option','',il);op.value=iv;imSel.append(op)}
     imSel.value=eff.inputMode||'';
     imSel.onchange=()=>update({typeOverrides:{[k]:{inputMode:imSel.value||null}}});
     const imw=$r('label','raidMiniField');imw.append($r('span','','입력 방식'),imSel);ctrls.append(imw);
    }
    if(spec.inputModes.includes('hand')){
     const hSel=$r('select');hSel.dataset.typeHand=role;hSel.dataset.questionType=k;
     const hDef=$r('option','','전체('+liveCfg.handRatio+'%)');hDef.value='';hSel.append(hDef);
     for(const hv of [0,20,35,50,70,100]){const op=$r('option','',hv+'%');op.value=String(hv);hSel.append(op)}
     hSel.value=eff.handIsOverride?String(eff.handRatio):'';
     hSel.onchange=()=>update({typeOverrides:{[k]:{handRatio:hSel.value===''?null:Number(hSel.value)}}});
     const hw=$r('label','raidMiniField');hw.append($r('span','','손글씨'),hSel);ctrls.append(hw);
    }
    if(spec.inputModes.includes('trace')){
     const tSel=$r('select');tSel.dataset.typeTrace=role;tSel.dataset.questionType=k;
     const tDef=$r('option','','전체('+liveCfg.traceRatio+'%)');tDef.value='';tSel.append(tDef);
     for(const tv of [0,15,30,50,100]){const op=$r('option','',tv+'%');op.value=String(tv);tSel.append(op)}
     tSel.value=eff.traceIsOverride?String(eff.traceRatio):'';
     tSel.onchange=()=>update({typeOverrides:{[k]:{traceRatio:tSel.value===''?null:Number(tSel.value)}}});
     const tw=$r('label','raidMiniField');tw.append($r('span','','따라쓰기'),tSel);ctrls.append(tw);
    }
    row.append(ctrls);
    const recBar=$r('div','raidTypeRecBar');
    const recentTxt=stInfo&&stInfo.n?('누적 '+stInfo.n+'회 · 정답 '+stInfo.ok+' · 넘김 '+stInfo.sk):'풀이 기록 없음';
    recBar.append($r('small','',recentTxt+' · '+rec.reason));
    if(rec.ready&&rec.targetStage!==eff.stage){
     const ab=button((rec.status==='up'?'▲ ':'▼ ')+rec.targetStage+' 승인 적용',()=>{update({typeOverrides:{[k]:{stage:rec.targetStage}}});if(root&&parentUnlocked)renderSettings()},'raidMiniBtn raidPrimary');
     ab.dataset.applyTypeRec=role+':'+k;recBar.append(ab);
    }
    const pvBox=$r('div','raidPreviewBox');pvBox.hidden=true;
    const pvBtn=button('👁 예시 미리 보기',()=>{pvBox.hidden=false;formatPreview(pvBox,previewQuestion(k,eff.stage,role))},'raidMiniBtn');
    pvBtn.dataset.typePreviewBtn=role+':'+k;
    recBar.append(pvBtn);row.append(recBar,pvBox);
    listWrap.append(row);
   }
  };
  acc.ontoggle=()=>{if(acc.open&&acc.dataset.populated!=='1')populateSubjectAccordion()};
  if(acc.open)populateSubjectAccordion();
  typePanel.append(acc);
 }
 typePanel.append(button('기본 문제 유형으로 복원',()=>{const clearOv={};for(const k of STUDY_TYPE_KEYS)clearOv[k]={enabled:null};update({questionTypes:defaultQuestionTypes(role,curCfg.stage),typeOverrides:clearOv});if(root&&parentUnlocked)renderSettings()}));
 card.append(typePanel);
 const studySummary=$r('small','raidStudyHint',studySummaryText(role,p));studySummary.dataset.parentStudy=role;
 card.append(studySummary,button('📊 학습 통계 · 백데이터',()=>renderStudyStats(role),'raidStudyOpenBtn'));
 layout.append(card)}

 // Mode-wide controls retained; grades have independent, relative modifiers.
 const balSection=$r('div','raidSetting raidBalanceSection');
 balSection.append($r('h2','','⚔ 레이드 전투 밸런스 (학습 난이도와 분리)'),$r('small','raidStudyHint','★1 쉬움 · ★2 보통 · ★3 어려움. 3마리 팀으로 도전하며 보스 능력치는 출전 포켓몬과 무관해요. 별별 보정 100%는 각 등급의 기본 전투 강도예요. 엄빠에서 변경하면 두 아이에게 적용돼요. 비밀의 방은 공통 밸런스만 사용해요. 전설·환상은 2인 전용 유지.'));
 const balGrid=$r('div','raidRosterGrid'),balRoles=activeRole()?[activeRole()]:ROLES;
 for(const [mKey,mTitle] of [['solo','1인 레이드 밸런스'],['cooperative','2인 협동 레이드 밸런스']]){
  const box=$r('div','raidBalanceCard');box.append($r('h3','',mTitle));
  const patchMode=(patch,star=0)=>{try{
   saveRaidBalancePatch(star?{raidStarBalance:{[mKey]:{[star]:patch}}}:{raidBalance:{[mKey]:patch}});
  }catch(e){alert(e.message);refreshSync()}};
  const makeEditor=(star=0)=>{
   const curBal=star?effectiveRaidStarBalance(mKey,star,balRoles):effectiveRaidBalance(mKey,balRoles);
   const group=$r('details','raidBalanceGrade');group.dataset.raidGrade=String(star);
   group.append($r('summary','',star?starLabel(star):'공통 밸런스 (모든 등급)'));
   if(star)group.append($r('small','raidStudyHint',star===1?'편하게 도전하는 등급':star===2?'강화와 상성이 중요한 등급':'쉽게 이기기 어려운 도전 등급'));
   const fGrid=$r('div','raidTuningGrid');
   for(const [fk,lim] of Object.entries(RAID_BALANCE_LIMITS)){
    const sel=$r('select');sel.dataset.raidBalanceMode=mKey;sel.dataset.raidBalanceField=fk;if(star)sel.dataset.raidBalanceStar=String(star);
    const choices=fk==='catchBonus'?[-0.15,-0.1,-0.05,0,0.05,0.1,0.15,0.2,0.25]:
     fk==='bossHpScale'||fk==='bossAttackScale'?[0.6,0.75,0.9,1,1.15,1.3,1.5,1.8]:
     fk==='counterScale'?[0.7,0.85,1,1.15,1.3,1.5,1.8]:[0.7,0.85,1,1.1,1.25,1.4,1.6];
    const opts=[...new Set([...choices,curBal[fk]])].sort((a,b)=>a-b);
    for(const v of opts){const txt=lim.pct?Math.round(v*100)+'%':(v>0?'+'+Math.round(v*100)+'%p':Math.round(v*100)+'%p');const op=$r('option','',txt+(v===lim.rec?' (기본)':''));op.value=String(v);sel.append(op)}
    sel.value=String(curBal[fk]);sel.onchange=()=>patchMode({[fk]:Number(sel.value)},star);
    const fw=$r('div','raidTuningField');fw.append($r('label','',lim.label),sel);fGrid.append(fw)
   }
   const rst=button('↺ '+(star?starLabel(star):'공통')+' 기본값',()=>patchMode({...RAID_BALANCE_DEFAULTS[mKey]},star));rst.dataset.resetRaidBalance=mKey;if(star)rst.dataset.resetRaidBalanceStar=String(star);
   group.append(fGrid,rst);return group;
  };
  for(const star of RAID_STAR_IDS)box.append(makeEditor(star));box.append(makeEditor());balGrid.append(box);
 }
 balSection.append(balGrid);
 body.append(layout,balSection,button('↩ 돌아가기',()=>{const back=settingsBack;settingsBack=null;parentUnlocked=false;if(parentMode())close();else (back||renderLobby)()}));root.append(body);
 // Trigger once-per-KST-day anonymized Gemini AI analysis asynchronously without blocking settings or adding Cloudflare sync requests.
 triggerDailyAiAnalysis({manual:false});
}
function downloadFile(name,mime,text){const blob=new Blob([text],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function renderStudyStats(role='dohu',view='all'){
 if(!root||!parentUnlocked)return;
 if(!ROLES.includes(role))role='dohu';
 const body=shell(NAMES[role]+' 학습 통계 · 백데이터');
 body.classList.add('raidStudyScreen');body.dataset.studyCurrent=role;body.dataset.studyView=view;
 const switcher=$r('div','raidLobbyControls');
 for(const r of ROLES){const b=button(NAMES[r],()=>renderStudyStats(r,view),r===role?'raidPrimary':'');b.dataset.studyRoleTab=r;switcher.append(b)}
 body.append(switcher);
 const viewTabs=$r('div','raidLobbyControls raidStudyViewTabs');
 for(const [vk,vl] of [['all','전체 누적'],['current','현재 버전 (V'+APP_VERSION+')'],['recent20','최근 20회'],['stages','난이도별']]){
  const vb=button(vl,()=>renderStudyStats(role,vk),view===vk?'raidPrimary':'');vb.dataset.studyViewTab=vk;viewTabs.append(vb);
 }
 body.append(viewTabs);
 const syncRow=$r('div','raidLobbyControls'),syncLabel=$r('small','',syncState[role]);syncLabel.dataset.raidSync=role;const syncButton=button('통계 새로고침',async()=>{syncButton.disabled=true;await sync(role);if(root&&parentUnlocked&&root.querySelector('[data-study-current="'+role+'"]'))renderStudyStats(role,view)},'raidPrimary');syncButton.disabled=!settings().codes[role];syncRow.append(syncLabel,syncButton);body.append(syncRow);
 const p=profile(role),stAll=p.study,st=view==='current'?stAll.currentVersion:view==='recent20'?stAll.recent20:stAll,t=st.totals,rec=computeTuningRecommendation(stAll),tn=roleTuning(role),curCfg=roleConfig(role),defCfg=DEFAULT_CHILD_CONFIG[role]||DEFAULT_CHILD_CONFIG.dohu;
 if(stAll.unrecordedCount>0)body.append($r('small','raidStudyHint','ℹ️ 이전 버전 정보가 없는 미기록 '+stAll.unrecordedCount+'문제가 포함되어 있어요. 난이도 추천은 V131+ 동일 난이도 유효 20문제 이상을 기준으로 해요.'));
 const kpis=$r('div','raidStudyKpis');
 const validN=Math.max(0,t.n-(t.sk||0)),acc=validN?Math.round(t.ok*100/validN):0,avgSec=validN?(t.ms/validN/1000).toFixed(1):'0.0',maxSec=(t.maxMs/1000).toFixed(1),realW=Math.max(0,t.w-(t.re||0)-(t.eu||0)),avgW=validN?(realW/validN).toFixed(2):'0.00';
 for(const [label,val,sub] of [
  ['풀이 문제',t.n+'문제','유효 '+validN+' · 건너뛰기 '+(t.sk||0)+' · 레이드 '+(st.sessions||0)+'회'],
  ['유효 정답률',acc+'%','정답 '+t.ok+' / 유효 '+validN],
  ['평균 풀이 시간',avgSec+'초','최대 '+maxSec+'초'],
  ['오답 구분','실제 '+realW+'회','인식실패 '+(t.re||0)+' · 구분불가 '+(t.eu||0)+' · 평균 '+avgW]
 ]){const box=$r('div','raidStudyKpi');box.append($r('small','',label),$r('strong','',val),$r('small','',sub));kpis.append(box)}
 body.append(kpis);
 if(view==='stages'){
  const stageCard=$r('div','raidSetting');stageCard.append($r('h2','','세부 난이도별 성과'));
  if(!(stAll.byStage||[]).length)stageCard.append($r('p','','기록된 난이도 데이터가 없어요.'));
  else{
   const wrap=$r('div','raidStudyTableWrap'),tbl=$r('table','raidStudyTable'),thead=$r('thead'),hr=$r('tr');
   for(const h of ['난이도','시도/유효','정답','건너뛰기','유효 정답률','실제오답','인식실패','구분불가','평균 시간'])hr.append($r('th','',h));
   thead.append(hr);tbl.append(thead);const tbody=$r('tbody');
   for(const sb of stAll.byStage){
    const vn=Math.max(0,sb.n-sb.sk),rw=Math.max(0,sb.w-(sb.re||0)-(sb.eu||0)),tr=$r('tr');
    for(const cell of [sb.stage,sb.n+' / '+vn,String(sb.ok),String(sb.sk),(vn?Math.round(sb.ok*100/vn):0)+'%',String(rw),String(sb.re||0),String(sb.eu||0),(vn?(sb.ms/vn/1000).toFixed(1):'0.0')+'초'])tr.append($r('td','',cell));
    tbody.append(tr);
   }
   tbl.append(tbody);wrap.append(tbl);stageCard.append(wrap);
  }
  body.append(stageCard);
 }
 const recCard=$r('div','raidSetting');recCard.append($r('h2','','유형별 난이도 추천 (부모 승인 전용)'));
 const recs=[];for(const k of STUDY_TYPE_KEYS){const eff=effectiveTypeConfig(role,k,curCfg),rr=recommendTypeStage(role,k,eff.stage,stAll);if(rr.valid>0)recs.push({k,name:eff.spec.name,eff,rr})}
 if(!recs.length)recCard.append($r('small','','아직 V131+ 세부 난이도 풀이 표본이 없어요. (유형·난이도당 유효 20문제부터 추천해요.)'));
 else{
  for(const item of recs.sort((a,b)=>(b.rr.ready?1:0)-(a.rr.ready?1:0)||b.rr.valid-a.rr.valid)){
   const row=$r('div','raidTypeRecBar');
   row.append($r('strong','',item.name+' ('+item.eff.stage+')'),$r('small','',item.rr.reason));
   if(item.rr.ready&&item.rr.targetStage!==item.eff.stage){
    const ab=button((item.rr.status==='up'?'▲ ':'▼ ')+item.rr.targetStage+' 승인 적용',()=>{setRoleConfig(role,{typeOverrides:{[item.k]:{stage:item.rr.targetStage}}});renderStudyStats(role,view)},'raidMiniBtn raidPrimary');
    ab.dataset.applyTypeRec=role+':'+item.k;row.append(ab);
   }
   recCard.append(row);
  }
 }
 body.append(recCard);
 const modeCard=$r('div','raidSetting');modeCard.append($r('h2','','입력 방식별 성과'));
 const modeGrid=$r('div','raidSubjSummaryGrid'),modes=st.inputModes||{choice:{n:0,ok:0,w:0,ms:0},hand:{n:0,ok:0,w:0,ms:0},trace:{n:0,ok:0,w:0,ms:0}};
 for(const [mk,ml] of [['choice','선택·키패드'],['hand','손글씨'],['trace','따라 쓰기']]){
  const mb=modes[mk]||{n:0,ok:0,sk:0,w:0,re:0,eu:0,ms:0},mv=Math.max(0,mb.n-(mb.sk||0)),box=$r('div','raidSubjBox');
  box.append($r('strong','',ml),$r('small','',mv?(mv+'유효 · 정답률 '+Math.round(mb.ok*100/mv)+'%'):mb.n?(mb.n+'건너뛰기'):'기록 없음'),$r('small','',mv?('평균 '+(mb.ms/mv/1000).toFixed(1)+'초 · 오답 '+mb.w+'회'+(mb.re||mb.eu?' (인식 '+mb.re+'/'+mb.eu+')':'')):'-'));
  modeGrid.append(box);
 }
 modeCard.append(modeGrid);body.append(modeCard);
 const tuneCard=$r('div','raidSetting raidTuningCard');
 tuneCard.append($r('h2','','밸런스 조정 & 추천 가이드'));
 tuneCard.append($r('p','raidTuningRec',rec.ready?'추천 설정('+rec.sourceLabel+'): 반격 시간 '+Math.round(rec.counterScale*100)+'% · 공격력 '+Math.round(rec.attackScale*100)+'%':'추천 준비 중'),$r('small','',rec.reason));
 if(rec.weak.length){tuneCard.append($r('small','raidWeakHint','집중 연습 추천: '+rec.weak.map(w=>w.label+'(정답률 '+Math.round(w.acc*100)+'% · 평균 '+w.avgSec.toFixed(1)+'초 · 평균오답 '+w.avgW.toFixed(1)+'회)').join(' / ')))}
 const tuneGrid=$r('div','raidTuningGrid');
 const cSel=$r('select'),aSel=$r('select');
 cSel.dataset.tuningField='counterScale';aSel.dataset.tuningField='attackScale';
 for(const v of [0.7,0.8,0.9,1,1.1,1.2,1.3,1.4,1.5,1.6,1.8]){const op=$r('option','',Math.round(v*100)+'%'+(v===defCfg.counterScale?' (기본)':v<1?' (빠르게)':' (여유롭게)'));op.value=String(v);cSel.append(op)}
 for(const v of [0.7,0.8,0.85,0.9,1,1.1,1.2,1.3,1.4,1.5,1.6]){const op=$r('option','',Math.round(v*100)+'%'+(v===defCfg.attackScale?' (기본)':v<1?' (도전감↑)':' (지원↑)'));op.value=String(v);aSel.append(op)}
 cSel.value=String(tn.counterScale);aSel.value=String(tn.attackScale);
 const saveTune=patch=>{try{setRoleConfig(role,patch)}catch(e){alert(e.message)}renderStudyStats(role,view)};
 cSel.onchange=()=>saveTune({counterScale:Number(cSel.value)});aSel.onchange=()=>saveTune({attackScale:Number(aSel.value)});
 const cWrap=$r('div','raidTuningField');cWrap.append($r('label','','보스 반격 시간 배율'),cSel);
 const aWrap=$r('div','raidTuningField');aWrap.append($r('label','',NAMES[role]+' 공격력 배율'),aSel);
 tuneGrid.append(cWrap,aWrap);tuneCard.append(tuneGrid);
 const tuneActions=$r('div','raidLobbyControls');
 const applyRec=button('✨ 추천값 적용',()=>{saveTune(cleanTuning({counterScale:rec.counterScale,attackScale:rec.attackScale},role))},'raidPrimary');
 applyRec.disabled=!rec.ready;applyRec.dataset.applyRec='';
 const resetTune=button('↺ 기본값(140%·120%)',()=>{saveTune({counterScale:defCfg.counterScale,attackScale:defCfg.attackScale})});
 const shareTune=button('현재 밸런스 모든 기기에 적용',()=>saveTune({counterScale:Number(cSel.value),attackScale:Number(aSel.value)}));shareTune.dataset.shareTuning='';
 tuneActions.append(applyRec,resetTune,shareTune);tuneCard.append(tuneActions,$r('small','raidStudyHint','새 설정만 자동 저장돼요. 다른 기기는 다음 자동 조회 또는 수동 동기화 후 반영해요.'));
 body.append(tuneCard);
 const subjCard=$r('div','raidSetting');
 subjCard.append($r('h2','','영역별 요약 (5개 영역)'));
 const subjGrid=$r('div','raidSubjSummaryGrid');
 for(const s of Object.keys(SUBJECT_NAMES)){
  const b=st.subjects[s]||{n:0,ok:0,sk:0,w:0,ms:0},bv=Math.max(0,b.n-(b.sk||0)),box=$r('div','raidSubjBox');
  box.append($r('strong','',SUBJECT_NAMES[s]),$r('small','',bv?(bv+'유효 · 정답률 '+Math.round(b.ok*100/bv)+'%'):b.n?(b.n+'건너뛰기'):'기록 없음'),$r('small','',bv?('평균 '+(b.ms/bv/1000).toFixed(1)+'초 · 오답 '+b.w+'회'):'-'));
  subjGrid.append(box);
 }
 subjCard.append(subjGrid);body.append(subjCard);
 const tableCard=$r('div','raidSetting');
 tableCard.append($r('h2','','문제 유형별 상세 통계'));
 if(!st.buckets.length){tableCard.append($r('p','','선택한 기간에 기록된 문제가 없어요.'))}
 else{
  const wrap=$r('div','raidStudyTableWrap'),tbl=$r('table','raidStudyTable');
  const thead=$r('thead'),hr=$r('tr');
  for(const h of ['문제 유형','방식·난이도','시도/정답','유효정답률','오답(실제/인식/구분불가)','넘기기','평균 시간','최대 시간','평가'])hr.append($r('th','',h));
  thead.append(hr);tbl.append(thead);
  const tbody=$r('tbody');
  const sorted=[...st.buckets].sort((a,b)=>((1-b.ok/Math.max(1,b.n-b.sk))+(b.w/Math.max(1,b.n))*0.4)-((1-a.ok/Math.max(1,a.n-a.sk))+(a.w/Math.max(1,a.n))*0.4)||b.n-a.n);
  for(const b of sorted){
   const tr=$r('tr'),[cls,tag]=studyStatus(b),vn=Math.max(0,b.n-(b.sk||0)),rw=Math.max(0,b.w-(b.re||0)-(b.eu||0));
   for(const cell of [b.label,studyInputLabel(b.h)+' · '+(b.st||(b.l===1?'쉬움':'기본')),b.n+' / '+b.ok,(vn?Math.round(b.ok*100/vn):0)+'%',rw+' / '+(b.re||0)+' / '+(b.eu||0),String(b.sk),(vn?(b.ms/vn/1000).toFixed(1):'0.0')+'초',(b.maxMs/1000).toFixed(1)+'초'])tr.append($r('td','',cell));
   const td=$r('td','');td.append($r('span','raidStudyBadge raidStudyBadge_'+cls,tag));tr.append(td);
   tbody.append(tr);
  }
  tbl.append(tbody);wrap.append(tbl);tableCard.append(wrap);
 }
 body.append(tableCard);
 const expCard=$r('div','raidSetting');
 expCard.append($r('h2','','백데이터 내보내기'));
 const expNote=$r('small','','누적 동기화 통계(버전·난이도·인식오류 구분 포함)와 이 기기의 개별 풀이 기록 '+readStudyLog(role).length+'건을 JSON 또는 CSV(엑셀)로 내보낼 수 있어요.');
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
async function raidMonTier(p,id){if(/-gmax$/.test(p?.name||''))return 'elite';const sp=await speciesForRaid(p,id),total=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||400;return bossTier(sp||{is_mythical:mythicalCandidates.includes(id),is_legendary:rareIds.includes(id)&&!mythicalCandidates.includes(id)},total)}
function pokemonStrength(p){const total=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||400;return Math.max(.8,Math.min(1.6,.8+(total-280)/400))}
function pokemonBaseHP(p){return p.stats?.find(x=>x.stat?.name==='hp')?.base_stat||60}
function immunityReason(attackType,defenseTypes){
 if(!attackType||!Array.isArray(defenseTypes))return '';
 const immuneTarget=defenseTypes.find(dt=>effectiveness(attackType,[dt])===0);
 if(!immuneTarget)return '';
 return (types[attackType]||attackType)+' 공격은 '+(types[immuneTarget]||immuneTarget)+' 타입에게 통하지 않아요 (피해 0)';
}
function rosterCompare(a,b){return (Number(b.dataset.affinity??-1)-Number(a.dataset.affinity??-1))||(Number(b.dataset.monLevel)-Number(a.dataset.monLevel))||(Number(a.dataset.rosterId)-Number(b.dataset.rosterId))}
function sortRoster(list){if(!list?.isConnected||list.dataset.dragging==='1')return;const cards=[...list.children].filter(el=>el.dataset.rosterId);if(cards.some(el=>el.dataset.affinity===undefined))return;const sorted=[...cards].sort(rosterCompare);if(sorted.some((el,i)=>el!==cards[i])){const top=list.scrollTop;list.append(...sorted);list.scrollTop=top}}
async function populateTraits(node){const id=Number(node.dataset.traitId),boss=previewBoss;try{const p=await pokemonInfo(id);if(!node.isConnected)return;const row=$r('div','raidTraitTypes');for(const t of p.types||[]){const key=t.type.name,mark=typeof CATCH_TYPE_MARKS!=='undefined'?CATCH_TYPE_MARKS[key]:null;const chip=$r('span','raidTraitType',(mark?mark[0]+' ':'')+(types[key]||key));if(mark)chip.style.background=mark[1];row.append(chip)}const modeBal=effectiveRaidBalance(raidMode()),aScale=(node.dataset.role?roleTuning(node.dataset.role).attackScale:1)*modeBal.playerAttackScale,level=Number(node.dataset.level),power=Number(node.dataset.power),ml=Number(node.dataset.monLevel),d=await details({id,power,monLevel:ml},boss);if(!node.isConnected||previewBoss!==boss)return;const attack=raidAttackPower(level,power,d.strength,ml,aScale,d.tier),hp=raidHealth(level,d.baseHP,ml,d.tier),affinity=boss?effectiveness(d.moves[0].type,boss.types):1,damage=damageFor(attack*Math.max(.8,Math.min(1.2,d.moves[0].power/60)),affinity),card=node.parentNode;const affLabel=affinity===0?'×0 면역':affinity>=4?'×4 매우 유리':affinity>=2?'×2 유리':affinity<1?'×'+affinity+' 약함':'×1 보통';const grade=$r('small','raidMonGrade',affLabel+' · 예상 '+damage);if(affinity===0&&boss)grade.title=immunityReason(d.moves[0].type,boss.types);grade.dataset.aff=affinity===0?'zero':affinity>1?'good':affinity<1?'weak':'normal';node.replaceChildren(row,$r('small','raidMonAttack','⚔ '+attack+' · ♥ '+hp),grade);if(card?.dataset){card.dataset.affinity=String(affinity);sortRoster(card.parentNode)}}catch{if(node.isConnected){node.textContent='타입 정보 확인 불가';if(node.parentNode?.dataset){node.parentNode.dataset.affinity='-1';sortRoster(node.parentNode.parentNode)}}}}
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
function canChallenge(boss,level=teamLevel(),mode=raidMode()){
 if(!boss)return false;
 if(boss.gmax===true&&!boss.secretRoom)return false;
 if(mode!=='cooperative'&&(boss.tier==='legendary'||boss.tier==='mythical'||boss.secretRoom))return false;
 if(boss.secretRoom)return mode==='cooperative';
 const rule=raidTiers(mode)[boss.tier];
 return !!rule&&level>=rule.level&&(!boss.mode||boss.mode===mode);
}
function bossTierChoices(level,mode=raidMode()){
 const tiers=raidTiers(mode),unlocked=Object.keys(tiers).filter(k=>tiers[k].level<=level&&(mode==='cooperative'||(k!=='legendary'&&k!=='mythical')));
 if(mode==='cooperative'&&level>=12)return ['ordinary','legendary','mythical'];
 if(mode==='cooperative'&&level>=8)return ['ordinary','elite','legendary'];
 const top=unlocked.length-1;
 return [unlocked[Math.max(0,top-2)],unlocked[Math.max(0,top-1)],unlocked[top]];
}
const normalBossIds=[1,4,7,10,13,16,19,25,27,29,32,35,37,39,41,43,46,48,50,52,54,56,58,60,63,66,69,72,74,77,79,81,83,84,86,88,90,92,95,96,98,100,102,104,108,109,111,116,118,120,129,133,147,152,155,158,161,163,165,170,172,175,179,183,187,194,200,201,204,216,220,223,228,246,252,255,258,263,265,270,273,280,283,285,287,290,293,296,298,300,304,307,309,315,318,320,322,325,328,331,333,339,341,343,345,347,349,353,355,360,361,363,371,374];
const strongBossIds=[18,26,28,34,36,38,45,49,55,57,62,65,68,71,73,76,78,80,82,85,87,89,91,94,97,99,101,103,106,107,110,112,121,123,125,126,127,128,130,131,134,135,136,139,141,142,143,154,157,160,181,186,196,197,208,212,214,227,229,232,237,241,254,257,260,282,306,310,321,330,334,350,359,362,365,392,395,405,407,409,411,419,426,429,430,448,450,452,454,460,461,462,464,466,467,468,470,471,472,473,474,475,476,477,478];
const eliteBossIds=[59,149,248,289,373,376,445,635,637,706,784,887,901,998,475,671];
function buildBoss(sp,p,mode=raidMode()){const stats=(p.stats||[]).reduce((v,x)=>v+(x.base_stat||0),0)||420,tier=bossTier(sp,stats);if(mode!=='cooperative'&&(tier==='legendary'||tier==='mythical'))return null;const rule=raidTiers(mode)[tier];if(!rule)return null;const ratio=Math.max(0,Math.min(1,(stats+pokemonBaseHP(p)*1.5-380)/480)),hp=Math.round(rule.hp[0]+(rule.hp[1]-rule.hp[0])*ratio);return {mode,evolutionDepth:sp.evolves_from_species?1:0,id:sp.id,name:ko(sp),types:p.types.map(t=>t.type.name),rarity:rule.label,stars:bossStars(tier,mode),tier,requiredLevel:rule.level,hp,first:rule.first,interval:rule.interval,attack:rule.attack,tries:rule.tries,catchBase:rule.catchBase,catchAim:rule.catchAim}}
async function loadBossOfTier(tier,seen,mode=raidMode()){if(mode!=='cooperative'&&(tier==='legendary'||tier==='mythical'))throw Error('전설·환상 보스는 2인 협동 전용이에요.');const candidates=tier==='ordinary'?normalBossIds:tier==='strong'?strongBossIds:tier==='elite'?eliteBossIds:tier==='mythical'?mythicalCandidates:rareIds.filter(n=>!mythicalCandidates.includes(n));for(const id of shuffled(candidates).filter(id=>!seen.has(id)).slice(0,24)){seen.add(id);try{const sp=await get('pokemon-species/'+id),p=await get(sp.varieties.find(v=>v.is_default).pokemon.url),boss=buildBoss(sp,p,mode);if(boss?.tier===tier){if(typeof getCatchEvolutionDepth==='function')boss.evolutionDepth=await getCatchEvolutionDepth(sp);return boss}}catch{}}throw Error('보스 정보를 불러오지 못했어요.')}
async function loadBossOptions(level,mode=raidMode()){const seen=new Set(),result=[];const choices=bossTierChoices(level,mode);for(let i=0;i<choices.length;i++){const b=await loadBossOfTier(choices[i],seen,mode);b.stars=Math.min(3,Math.max(1,i+1));result.push(b)}return result}
const TIER_POWER={ordinary:1,strong:1.15,elite:1.35,legendary:1.6,mythical:1.75};
function raidAttackPower(level,power,strength=1,monLevel=1,attackScale=1,tier='ordinary'){const l=Math.max(0,Number(level||1)-1),ml=Math.max(0,Number(monLevel||1)-1),scale=1+Math.min(.65,.025*Math.min(l,20)+.008*Math.max(0,l-20)),growth=1+Math.min(1.1,.05*Math.min(ml,20)+.012*Math.max(0,ml-20)),st=Math.max(.85,Math.min(1.25,.85+(Math.max(.8,Math.min(1.6,Number(strength)||1))-.8)*.5)),tune=clampScale(attackScale,0.5,2.2);return Math.max(1,Math.round((10+Math.min(6,Math.max(0,Number(power)||0)))*scale*st*growth*tune*(TIER_POWER[tier]||1)*trainerBenefits(level).attackBonus))}
function raidHealth(level,baseHP=60,monLevel=1,tier='ordinary'){const base=75+Math.min(80,(Number(baseHP)||60)*.45)+Math.min(40,Math.max(0,Number(level||1)-1)*2)+Math.min(100,Math.max(0,Number(monLevel||1)-1)*4);return Math.round(Math.max(90,base*(1+((TIER_POWER[tier]||1)-1)*.55)+trainerBenefits(level).hpBonus))}
function computeRaidBossStats(boss,mode,roles,modeBal=battleRaidBalance(boss,mode,roles)){
 const grade=raidGradeRule(boss,mode),levels=(roles||[]).filter(r=>ROLES.includes(r)).map(r=>profile(r).level);
 const level=levels.length?Math.min(...levels):1,progress=Math.min(1.25,Math.max(0,(level-1)/25));
 const refAttack=raidAttackPower(level,0,1,1,1.2,'ordinary'),refHp=raidHealth(level,60,1,'ordinary');
 const rule=raidTiers(mode)[boss.tier]||RAID_TIERS[boss.tier]||raidTiers(mode).ordinary;
 const [lo,hi]=rule.hp,rawHp=Number(boss.baseHp??boss.hp)||((lo+hi)/2),speciesFactor=.9+.2*Math.max(0,Math.min(1,(rawHp-lo)/Math.max(1,hi-lo)));
 const hp=Math.max(60,Math.round(refAttack*grade.hits*(1+grade.growth*progress)*speciesFactor*modeBal.bossHpScale));
 const rawAttack=Number(boss.baseAttack??boss.attack)||rule.attack,attack=Math.max(1,Math.round(Math.max(rawAttack,refHp*grade.counterRef)*modeBal.bossAttackScale*(boss.secretRoom?1.08:1)));
 const cap=grade.counterRef?Math.max(45,Math.round(refHp*1.3)):45;
 return {hp,attack,cap,level,grade};
}
function computeAdjustedBossHp(boss,_partiesByRole,roles,modeBal=null){
 const mode=(roles||[]).length>1?'cooperative':'solo';
 return computeRaidBossStats(boss,mode,roles,modeBal||battleRaidBalance(boss,mode,roles)).hp;
}
function activeMon(role){const p=battle?.players?.[role];if(p?.party?.length){return p.party[p.activeIndex||0]||p.party[0]}return battle?.team?.[role]||null}
function swapPartyMon(role,idx){
 if(!battle||battle.phase!=='battle')return false;
 const p=battle.players?.[role];if(!p?.party?.length)return false;
 const target=p.party[idx];if(!target||target.fainted||target.hp<=0||idx===p.activeIndex)return false;
 const cur=p.party[p.activeIndex];if(cur)cur.hp=p.hp;
 p.activeIndex=idx;battle.team[role]=target;p.hp=target.hp;p.maxHp=target.maxHp;
 p.feedback=target.name+'(으)로 교체했어요!';
 refreshPlayer(role,false);return true;
}
async function ensureBossOptions(){if(previewBusy||bossOptions.length)return;previewBusy=true;const ticket=session;try{const options=await loadBossOptions(teamLevel(),raidMode());if(ticket===session&&root){bossOptions=options;previewError=''}}catch(e){if(ticket===session)previewError='보스 정보를 불러오지 못했어요.'}finally{if(ticket===session){previewBusy=false;if(root?.querySelector('.raidBossBoard'))renderLobby()}}}
async function details(m,boss=previewBoss){const id=m.id;if(!detailCache.has(id))detailCache.set(id,(async()=>{const p=await pokemonInfo(id),base=m.gmax&&m.baseId&&(!(p.moves||[]).length||!(p.stats||[]).length)?await pokemonInfo(m.baseId).catch(()=>null):null,t=(p.types?.length?p.types:base?.types||[]).map(x=>x.type.name);const source=(p.moves||[]).length?p:(base||p),statSource=(p.stats||[]).length?p:(base||p);const settled=await Promise.allSettled((source.moves||[]).slice(0,12).map(x=>raidMoveInfo(x.move.url)));let moves=settled.flatMap(x=>x.status==='fulfilled'&&x.value.power>0?[{name:ko(x.value),type:x.value.type.name,power:x.value.power,damageClass:x.value.damage_class?.name}]:[]);if(!moves.length)moves=[{name:'기본 공격',type:t[0],power:40}];return {types:t,moves,strength:pokemonStrength(statSource),baseHP:pokemonBaseHP(statSource),tier:m.gmax?'elite':await raidMonTier(p,id)}})().catch(e=>{detailCache.delete(id);throw e}));const d=await detailCache.get(id);const rank=x=>(boss?effectiveness(x.type,boss.types):1)*Math.max(30,x.power)*(d.types.includes(x.type)?1.2:1);const moves=[...d.moves].sort((a,b)=>(boss?effectiveness(b.type,boss.types)-effectiveness(a.type,boss.types):0)||rank(b)-rank(a));const best=moves[0],second=moves.find(x=>x!==best&&(!boss||effectiveness(x.type,boss.types)>=effectiveness(best.type,boss.types)))||best;return {...m,types:d.types,moves:[best,second],strength:d.strength,baseHP:d.baseHP,tier:d.tier}}
async function startRaid(){const roles=raidRoles(),mode=raidMode();if(busy||!previewBoss||!roles.length||!roles.every(r=>selectedParty(r).length&&ready[r]))return;if(!canChallenge(previewBoss,teamLevel(),mode)||(previewBoss.secretRoom&&(mode!=='cooperative'||roles.length<2))){alert(previewBoss.secretRoom?'비밀 전설의 방은 두 아이가 함께 도전해야 해요.':mode!=='cooperative'&&['legendary','mythical'].includes(previewBoss.tier)?'전설·환상 보스는 2인 협동 전용이에요.':'아직 도전 레벨이 부족해요.');previewBoss=null;selected={};ready={};renderLobby();return}const chosenByRole={};for(const r of roles){const roster=profile(r).roster,list=selectedParty(r).slice(0,3).map(sel=>sel.practice?sel:roster.find(m=>m.id===sel.id)||null);if(!list.length||list.some(m=>!m)){alert('보유 목록이 바뀌었어요. 출전 몬스터를 다시 선택하세요.');selected={};ready={};renderLobby();return}chosenByRole[r]=list}busy=true;const ticket=++session,boss=previewBoss;const body=shell('레이드 준비');body.append($r('h2','',boss.name+'에게 도전!'));root.append(body);try{
 const partiesByRole={};
 for(const r of roles){
  const prof=profile(r),detList=await Promise.all(chosenByRole[r].map(m=>details(m,boss)));
  partiesByRole[r]=detList.map(d=>{const hp=raidHealth(prof.level,d.baseHP,d.monLevel,d.tier);return {...d,hp,maxHp:hp,fainted:false,attacked:false,attacks:0}});
 }
 if(!root||session!==ticket)return;
 if(roles.every(r=>partiesByRole[r].every(m=>effectiveness(m.moves[0].type,boss.types)===0))){busy=false;ready={};alert('보스에게 공격이 통하지 않아요. 상성이 좋은 몬스터로 바꿔 주세요.');renderLobby();return}
 const modeBal=battleRaidBalance(boss,mode,roles),fixedBossStats=computeRaidBossStats(boss,mode,roles,modeBal),grade=fixedBossStats.grade;
 const adjustedHp=fixedBossStats.hp,battleBoss={...boss,baseHp:boss.baseHp??boss.hp,baseAttack:boss.baseAttack??boss.attack,hp:adjustedHp,attack:fixedBossStats.attack,stars:perceivedBossStars(boss,mode)};
 const {firstMs,intervalMs}=raidBattleTiming(boss,mode,roles,modeBal),now=Date.now();
 battle={id:uid(),roles,mode,modeBal,grade,fixedBossStats,secretRoom:!!boss.secretRoom,minCorrect:boss.secretRoom?4:3,boss:battleBoss,hp:adjustedHp,team:Object.fromEntries(roles.map(r=>[r,partiesByRole[r][0]])),players:{},study:{},spokenTypes:new Set(),last:null,phase:'battle',comboCount:0,firstMs,intervalMs,untilAttack:firstMs,lastTick:now,attackCount:0,weakenNext:false};
 for(const r of roles){const lead=partiesByRole[r][0];battle.players[r]={correct:0,energy:trainerBenefits(profile(r).level).energy,party:partiesByRole[r],activeIndex:0,hp:lead.hp,maxHp:lead.maxHp,streak:0,input:'',q:freshQuestion(r,null,mode),qAt:now,locked:false,feedback:'',capture:0,wrong:0,recogFail:0,recogUncertain:0,keyGroup:0}}
 busy=false;sound(battle.secretRoom?'vault':'special');renderBattle();startAttacks();maybeAutoSpeak(roles[0]);
 }catch(e){if(root&&session===ticket){busy=false;ready={};alert('레이드 준비 실패: '+(e.message||'인터넷 연결 확인'));renderLobby()}}}
function effectiveness(type,bossTypes){const row=typeof attackChart!=='undefined'?attackChart[type]:null;const map=Object.fromEntries((row||'').split(' ').filter(Boolean).map(x=>x.split(':')));return bossTypes.reduce((v,t)=>v*Number(map[t]??1),1)}
function damageFor(base,affinity,charged=false,combo=false){if(affinity===0)return 0;const mult=affinity>=4?2.4:affinity>=2?1.6:affinity;return Math.max(1,Math.round(base*mult*(charged?1.35:1)+(combo?4:0)))}
function stopAttacks(){clearInterval(attackTimer);attackTimer=0}
function anyRaidAiChecking(){return !!(battle&&Object.values(battle.players||{}).some(pl=>pl?.checking))}
function stopRaidAiChecks(targetRole=null){if(!battle?.players)return;for(const [r,pl] of Object.entries(battle.players)){if(targetRole&&r!==targetRole)continue;try{pl?.aiAbort?.abort()}catch{}if(pl){pl.aiAbort=null;pl.checking=false}}}
function updateAttackClock(){const clock=root?.querySelector('.raidBossClock');if(clock&&battle)clock.textContent=battle.finishing?'🤝 마지막 협동 문제':anyRaidAiChecking()?'🤖 손글씨 확인 중 · 반격 일시정지':'⚠ 다음 반격 '+Math.max(0,Math.ceil(battle.untilAttack/1000))+'초'}
function startAttacks(){stopAttacks();attackTimer=setInterval(()=>{if(!battle||battle.phase!=='battle'){stopAttacks();return}const now=Date.now(),dt=Math.min(1000,now-battle.lastTick);battle.lastTick=now;if(document.hidden||anyRaidAiChecking()){updateAttackClock();return}battle.untilAttack-=dt;if(battle.untilAttack<=0){battle.untilAttack=battle.intervalMs||battle.boss.interval;bossAttack()}updateAttackClock()},250)}
function awardTraining(won){
 if(!battle)return;
 const day=localDateKey(),evByRole=events(),coop=battleRoles().length>1;
 for(const r of battleRoles()){
  const p=battle.players[r],party=p.party?.length?p.party:[battle.team[r]];
  const trained=[];
  for(const m of party){
   if(!m||m.practice)continue;
   const attacks=p.party?.length?(Number(m.attacks)||0):(Number(p.correct)||0);
   if(p.party?.length?!m.attacked:!p.correct)continue;
   const baseXp=won?(coop?36+Math.min(20,attacks*4):32+Math.min(18,attacks*4)):Math.min(18,attacks*4);
   if(baseXp<=0)continue;
   try{
    addEvent(r,'train',{monId:m.id,xp:baseXp},battle.id+'-train-'+m.id);
    let bonusXp=0;
    if(won){
     const bonusId='daily-'+day+'-'+m.id;
     if(!evByRole[r]?.[bonusId]){bonusXp=Math.round(baseXp*0.5);addEvent(r,'train',{monId:m.id,xp:bonusXp,dailyBonus:true,day},bonusId)}
    }
    trained.push({id:m.id,name:m.name,xp:baseXp,bonusXp});
   }catch(e){console.warn('Training not saved',e)}
  }
  p.trainedMons=trained;
  p.trainingXp=trained.reduce((s,x)=>s+x.xp+x.bonusXp,0);
 }
}
const FX_COLORS={fire:'#ff702e',water:'#39c9ff',electric:'#ffe34a',grass:'#8af05a',ice:'#baf8ff',psychic:'#fa8dff',ghost:'#c49aff',dark:'#a0a0bd',fighting:'#ff9355',dragon:'#a8a0ff',fairy:'#ff9bd7',rock:'#d4bd80',ground:'#c59862',poison:'#c76bff',steel:'#dce8ff',flying:'#bcdefe',bug:'#c6ef6d',normal:'#fff9cf'};
function fxNode(el,cls,text,x,y,color){const n=$r('div',cls,text);n.style.left=x+'px';n.style.top=y+'px';n.style.setProperty('--fx',color);el.append(n);return n}
function center(el){const b=el.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}}
const fxTimers=new Set();
function scheduleFxTimer(fn,ms){const id=setTimeout(()=>{fxTimers.delete(id);fn()},ms);fxTimers.add(id);return id}
function clearFxTimers(){for(const id of fxTimers)clearTimeout(id);fxTimers.clear()}
function clearFxArtifacts(){clearFxTimers();for(const sel of ['.raidImpact','.raidMoveName','.raidProjectile','.raidLungeSprite','.raidAiModalBackdrop'])root?.querySelectorAll?.(sel)?.forEach?.(el=>el.remove?.())}
function floatHit(target,color,text){if(!target?.isConnected||!root)return;const a=center(target),n=fxNode(root,'raidImpact',text,a.x,a.y,color);n.addEventListener('animationend',()=>n.remove(),{once:true});scheduleFxTimer(()=>n.remove(),900);target.animate?.([{transform:'translateX(0) scale(1)',filter:'brightness(1)'},{transform:'translateX(-9px) scale(.92)',filter:'brightness(2)'},{transform:'translateX(8px) scale(1.08)'},{transform:'translateX(0) scale(1)',filter:'brightness(1)'}],{duration:420});}
function flyAttack(from,to,label,move,type,special,onImpact,extraFx=false){const current=battle,ticket=session,wait=620,color=FX_COLORS[type]||FX_COLORS.normal;const valid=()=>battle===current&&session===ticket&&current?.phase==='battle';if(root&&from?.isConnected&&to?.isConnected){const a=center(from),b=center(to),dx=b.x-a.x,dy=b.y-a.y;from.animate?.([{opacity:1},{opacity:.12},{opacity:.12},{opacity:1}],{duration:550});const ghost=from.cloneNode(false);ghost.className='raidLungeSprite';ghost.style.cssText='left:'+a.x+'px;top:'+a.y+'px;width:'+from.getBoundingClientRect().width+'px;height:'+from.getBoundingClientRect().height+'px;--dx:'+dx*.24+'px;--dy:'+dy*.24+'px';root.append(ghost);scheduleFxTimer(()=>ghost.remove(),560);const name=fxNode(root,'raidMoveName',move,a.x,a.y-35,color);const marks={fire:'🔥',water:'💧',electric:'⚡',grass:'🍃',ice:'❄',psychic:'✧',rock:'◆',ground:'◈',poison:'✦',ghost:'✺',flying:'➶',steel:'✶',fighting:'✸',dragon:'✹',fairy:'✧',bug:'✿',dark:'●',normal:'✦'};const shot=fxNode(root,'raidProjectile'+(special?' raidProjectileSpecial':'')+(extraFx?' raidProjectileTier10':''),(marks[type]||'✦')+' '+label,a.x,a.y,color);shot.style.setProperty('--dx',dx+'px');shot.style.setProperty('--dy',dy+'px');shot.addEventListener('animationend',()=>shot.remove(),{once:true});scheduleFxTimer(()=>{name.remove();shot.remove()},900)}scheduleFxTimer(()=>{if(valid())onImpact(color)},wait)}
function playerImage(role){return root?.querySelector('[data-player="'+role+'"] .raidPlayerHead .raidArt')}
function bossImage(){return root?.querySelector('.raidBoss>.raidArt')}
function updateLife(role){const p=battle.players[role],card=root?.querySelector('[data-player="'+role+'"]');if(card){card.querySelector('.raidPlayerHPFill').style.width=(100*p.hp/p.maxHp)+'%';card.querySelector('.raidPlayerHPText').textContent='♥ '+p.hp+'/'+p.maxHp;card.classList.toggle('raidLowHP',p.hp/p.maxHp<=.25)}}
function raidCounterDamage(current,role,type,mon,p){
 const roles=current.roles||ROLES,mode=current.mode||(roles.length===1?'solo':'cooperative'),modeBal=current.modeBal||effectiveRaidBalance(mode,roles);
 const mult=effectiveness(type,mon.types);if(mult===0)return 0;
 // A raid never changes its base attack based on the selected mon, its HP, or number of reserves.
 // Type resistance/weakness and the time-based boss ramp are the only combat-dependent modifiers.
 const fixed=current.fixedBossStats||(current.grade?computeRaidBossStats(current.boss,mode,roles,modeBal):null);
 if(fixed){
  const ramp=fixed.grade.counterRef?1+Math.min(.75,Math.max(0,Math.floor((current.attackCount-1)/3))*.15):1;
  const raw=fixed.attack*ramp+Math.min(3,Math.floor(current.attackCount/3));
  return Math.min(fixed.cap,Math.max(1,Math.round(raw*mult)));
 }
 // Compatibility with pre-V135 battle fixtures (live raids always have fixedBossStats).
 const count=p.party?.length||1,partyScale=count>=3?1:count===2?.86:.72,atkScale=(modeBal.bossAttackScale||1)*(current.secretRoom?1.08:1);
 return Math.min(45,Math.max(1,Math.round(((current.boss.attack||9)+Math.min(3,Math.floor(current.attackCount/3)))*mult*partyScale*atkScale)));
}
function bossAttack(){if(!battle||battle.phase!=='battle'||battle.finishing||battle.counterPending)return;const current=battle;current.counterPending=true;const t=battle.boss.types[battle.attackCount++%battle.boss.types.length],hits=[];let finished=0;const boss=root?.querySelector('.raidBossEffect');if(boss)boss.textContent=(types[t]||t)+' 반격!';const roles=battleRoles();for(const role of roles){const p=current.players[role],m=activeMon(role),mult=effectiveness(t,m.types),dmg=raidCounterDamage(current,role,t,m,p);flyAttack(bossImage(),playerImage(role),'✦',(types[t]||t)+' 반격',t,false,color=>{if(current.finishing||current.hp===0)return;p.hp=Math.max(0,p.hp-dmg);if(p.party?.length){const slot=p.party[p.activeIndex||0];if(slot)slot.hp=p.hp;if(p.hp<=0&&slot){slot.fainted=true;const nextIdx=p.party.findIndex(x=>!x.fainted&&x.hp>0);if(nextIdx>=0){p.activeIndex=nextIdx;const nextMon=p.party[nextIdx];current.team[role]=nextMon;p.hp=nextMon.hp;p.maxHp=nextMon.maxHp;p.feedback=slot.name+' 기절! '+nextMon.name+' 출전!';hits.push(NAMES[role]+' '+slot.name+'→'+nextMon.name);refreshPlayer(role,false)}else{hits.push(NAMES[role]+' 전원 기절!')}}else{const reason=mult===0?immunityReason(t,m.types):'';hits.push(NAMES[role]+(dmg?' −'+dmg+' (×'+mult+')':' 방어 성공! '+(reason||'면역')))}}else{const reason=mult===0?immunityReason(t,m.types):'';hits.push(NAMES[role]+(dmg?' −'+dmg+' (×'+mult+')':' 방어 성공! '+(reason||'면역')))}updateLife(role);floatHit(playerImage(role),color,dmg?'−'+dmg:'방어!');sound('hit');if(++finished===roles.length){current.counterPending=false;current.effect=(types[t]||t)+' 반격! '+hits.join(' · ');if(boss?.isConnected)boss.textContent=current.effect;const teamDead=r=>{const pl=current.players[r];return pl.party?.length?pl.party.every(x=>x.fainted||x.hp<=0):pl.hp<=0};if(roles.some(teamDead)){current.phase='failed';stopRaidAiChecks();stopAttacks();flushStudy(current);awardTraining(false);setTimeout(()=>{if(battle===current&&current.phase==='failed')renderFailure()},450)}}})}}

function renderFailure(){stopRaidAiChecks();clearFxArtifacts();const boss=battle.boss,body=shell('레이드 실패');body.append($r('h2','','체력이 모두 떨어졌어요!'),art(boss,{lazy:false}),$r('p','',battleRoles().map(r=>NAMES[r]+' ♥ '+battle.players[r].hp+'/'+battle.players[r].maxHp+(battle.players[r].trainingXp?' · 출전 경험치 +'+battle.players[r].trainingXp:'')).join(' · ')),button('다시 도전',()=>{battle=null;previewBoss=boss;raidSelecting=true;selected={};ready={};renderLobby()},'raidPrimary'),button('레이드 메뉴',()=>{battle=null;raidSelecting=false;renderLobby()}));body.classList.add('raidFailure');root.append(body)}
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
const UPPER_HAND_STROKES={
 'A':['50,14 20,86|50,14 80,86|30,60 70,60'],
 'B':['26,14 26,86|26,14 64,18 72,34 60,48 26,48|26,48 68,52 76,68 62,86 26,86'],
 'C':['76,26 54,14 28,28 22,52 30,76 54,86 76,74'],
 'D':['26,14 26,86|26,14 62,22 76,50 62,78 26,86'],
 'E':['72,16 26,16 26,84 74,84|26,50 64,50'],
 'F':['74,16 26,16 26,86|26,50 64,50'],
 'G':['76,28 54,14 26,28 22,54 30,78 56,86 76,72 76,52 54,52'],
 'H':['26,14 26,86|74,14 74,86|26,50 74,50'],
 'I':['34,16 66,16|50,16 50,84|34,84 66,84'],
 'J':['62,16 62,68 48,86 28,76'],
 'K':['26,14 26,86|74,16 28,50 74,86'],
 'L':['28,14 28,84 74,84'],
 'M':['18,86 18,16 50,58 82,16 82,86'],
 'N':['24,86 24,14 76,86 76,14'],
 'O':['50,14 26,28 22,50 28,76 50,86 72,76 78,50 74,28 50,14'],
 'P':['26,86 26,14 64,18 74,34 62,52 26,52'],
 'Q':['50,14 26,28 22,50 28,76 50,86 72,76 78,50 74,28 50,14|56,64 80,88'],
 'R':['26,86 26,14 64,18 72,34 60,50 26,50|46,50 76,86'],
 'S':['74,26 52,14 28,24 32,44 68,56 74,74 50,86 26,74'],
 'T':['18,16 82,16|50,16 50,86'],
 'U':['24,16 24,62 38,84 62,84 76,62 76,16'],
 'V':['20,16 50,86 80,16'],
 'W':['14,16 30,84 50,42 70,84 86,16'],
 'X':['22,16 78,84|78,16 22,84'],
 'Y':['20,16 50,50 80,16|50,50 50,86'],
 'Z':['22,16 78,16 22,84 78,84']
};
function parseStrokeSpec(spec){return spec.split('|').map(part=>part.trim().split(/\s+/).map(p=>p.split(',').map(Number)))}
function strokesLength(strokes){let len=0;if(!Array.isArray(strokes))return 0;for(const s of strokes){if(!Array.isArray(s))continue;for(let i=1;i<s.length;i++)len+=Math.hypot(s[i][0]-s[i-1][0],s[i][1]-s[i-1][1])}return len}
function rotateStrokes(strokes,rad){if(!rad)return strokes;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of strokes)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}const cx=(minX+maxX)/2,cy=(minY+maxY)/2,c=Math.cos(rad),sn=Math.sin(rad);return strokes.map(s=>s.map(([x,y])=>[cx+(x-cx)*c-(y-cy)*sn,cy+(x-cx)*sn+(y-cy)*c]))}
function inkHog(alpha){const hog=new Float32Array(64);for(let y=1;y<INK_SIDE-1;y++)for(let x=1;x<INK_SIDE-1;x++){const i=y*INK_SIDE+x;const gx=-alpha[i-INK_SIDE-1]+alpha[i-INK_SIDE+1]-2*alpha[i-1]+2*alpha[i+1]-alpha[i+INK_SIDE-1]+alpha[i+INK_SIDE+1];const gy=-alpha[i-INK_SIDE-1]-2*alpha[i-INK_SIDE]-alpha[i-INK_SIDE+1]+alpha[i+INK_SIDE-1]+2*alpha[i+INK_SIDE]+alpha[i+INK_SIDE+1];const mag=Math.hypot(gx,gy);if(mag<30)continue;let th=Math.atan2(gx,-gy);if(th<0)th+=Math.PI;if(th>=Math.PI)th-=Math.PI;const pos=th/(Math.PI/4),b0=Math.floor(pos)&3,b1=(b0+1)&3,f=pos-Math.floor(pos),base=((y>>3)*4+(x>>3))*4;hog[base+b0]+=mag*(1-f);hog[base+b1]+=mag*f}let norm=0;for(let i=0;i<64;i++)norm+=hog[i]*hog[i];norm=Math.sqrt(norm)||1;for(let i=0;i<64;i++)hog[i]/=norm;return hog}
function inkHoles(alpha){const N=INK_SIDE,vis=new Uint8Array(N*N),q=[];for(let i=0;i<N*N;i++)if(alpha[i]>80)vis[i]=1;const push=idx=>{if(!vis[idx]){vis[idx]=2;q.push(idx)}};for(let i=0;i<N;i++){push(i);push((N-1)*N+i);push(i*N);push(i*N+N-1)}for(let h=0;h<q.length;h++){const idx=q[h],x=idx%N,y=(idx-x)/N;if(x>0)push(idx-1);if(x+1<N)push(idx+1);if(y>0)push(idx-N);if(y+1<N)push(idx+N)}let holes=0;for(let i=0;i<N*N;i++){if(vis[i])continue;const comp=[i];vis[i]=3;for(let h=0;h<comp.length;h++){const idx=comp[h],x=idx%N,y=(idx-x)/N;for(const next of [x>0?idx-1:-1,x+1<N?idx+1:-1,y>0?idx-N:-1,y+1<N?idx+N:-1])if(next>=0&&!vis[next]){vis[next]=3;comp.push(next)}}if(comp.length>=4)holes++}return holes}
function inkFeatureFromCanvas(out,iw,ih){const d=out.getContext('2d').getImageData(0,0,INK_SIDE,INK_SIDE).data,pts=[],alpha=new Uint8Array(INK_SIDE*INK_SIDE);for(let y=0;y<INK_SIDE;y++)for(let x=0;x<INK_SIDE;x++){const a=d[(y*INK_SIDE+x)*4+3];alpha[y*INK_SIDE+x]=a;if(a>75)pts.push([x,y])}return pts.length?{pts,aspect:Math.log(Math.max(1,iw)/Math.max(1,ih)),hog:inkHog(alpha),holes:inkHoles(alpha)}:null}
function strokesToFeature(strokes,angleRad=0){const list=rotateStrokes(strokes,angleRad).filter(s=>s&&s.length);if(!list.length)return null;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of list)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}if(!isFinite(minX))return null;const rawW=maxX-minX,rawH=maxY-minY,span=Math.max(10,rawW,rawH),iw=Math.max(span*.14,rawW),ih=Math.max(span*.14,rawH),scale=25/Math.max(iw,ih),ox=(INK_SIDE-rawW*scale)/2-minX*scale,oy=(INK_SIDE-rawH*scale)/2-minY*scale;const out=document.createElement('canvas');out.width=out.height=INK_SIDE;const ctx=out.getContext('2d');if(!ctx||!ctx.getImageData)return null;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=2.4;ctx.strokeStyle=ctx.fillStyle='#000';for(const s of list){if(s.length===1){ctx.beginPath();ctx.arc(s[0][0]*scale+ox,s[0][1]*scale+oy,1.3,0,Math.PI*2);ctx.fill();continue}ctx.beginPath();ctx.moveTo(s[0][0]*scale+ox,s[0][1]*scale+oy);for(let i=1;i<s.length;i++)ctx.lineTo(s[i][0]*scale+ox,s[i][1]*scale+oy);ctx.stroke()}return inkFeatureFromCanvas(out,iw,ih)}
function samplePolyline(strokes,scale=1,step=6){
 const pts=[];if(!Array.isArray(strokes))return pts;
 for(const s of strokes){
  if(!Array.isArray(s)||!s.length)continue;
  for(let i=0;i<s.length;i++){
   const x=s[i][0]*scale,y=s[i][1]*scale;
   if(i===0){pts.push([x,y]);continue}
   const px=s[i-1][0]*scale,py=s[i-1][1]*scale,dist=Math.hypot(x-px,y-py),steps=Math.max(1,Math.ceil(dist/step));
   for(let k=1;k<=steps;k++){const t=k/steps;pts.push([px+(x-px)*t,py+(y-py)*t])}
  }
 }
 return pts;
}
function guidePoints(ch){
 const spec=(HAND_STROKES[ch]||UPPER_HAND_STROKES[ch]||HAND_STROKES[String(ch).toLowerCase()]||[])[0];
 if(!spec)return samplePolyline([[[25,25],[75,25],[75,75],[25,75],[25,25]]],1.6,6);
 return samplePolyline(parseStrokeSpec(spec),1.6,6);
}
function evaluateTrace(strokes,guideChar){
 const len=strokesLength(strokes);
 if(!Array.isArray(strokes)||!strokes.length||len<36)return {ok:false,reason:'tap',nearRatio:0,coverage:0};
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const s of strokes)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}
 if(!isFinite(minX)||Math.max(maxX-minX,maxY-minY)<24)return {ok:false,reason:'small',nearRatio:0,coverage:0};
 const uPts=samplePolyline(strokes,1,5),gPts=guidePoints(guideChar);
 if(!uPts.length||!gPts.length)return {ok:false,reason:'empty',nearRatio:0,coverage:0};
 const minDist=(pt,arr)=>{let m=Infinity;for(const q of arr){const d=Math.hypot(pt[0]-q[0],pt[1]-q[1]);if(d<m)m=d}return m};
 const nearCount=uPts.filter(pt=>minDist(pt,gPts)<=38).length,nearRatio=nearCount/uPts.length;
 const covCount=gPts.filter(pt=>minDist(pt,uPts)<=38).length,coverage=covCount/gPts.length;
 return {ok:nearRatio>=0.45&&coverage>=0.32,nearRatio,coverage,reason:nearRatio<0.45?'off':'short'};
}
function handwritingExpected(q,p=null){if(p?.tracePhase&&Array.isArray(p.traceChars)&&p.traceChars.length)return p.traceChars;if(q.typeKey==='math:clock'&&q.clockHour)return [...String(q.clockHour)];if(q.fullWord)return [...String(q.answer)];return q.sizes?[...q.word]:q.task?[q.task.expected]:[...q.answer]}
function inkCandidates(q){if(q.sizes)return [...new Set([...KOREAN_WORDS.join(''),...HANGUL_PICTURES.map(x=>x[1]).join(''),...(q.word?[...q.word]:[])])];if(q.task){const missing=q.task.parts?.find(pt=>pt.missing),base=missing?.area==='vowel'?CATCH_JAMO_VOWEL:missing?.area==='tail'?CATCH_JAMO_FINAL.filter(Boolean):CATCH_JAMO_INITIAL;return [...new Set([...base,q.task.expected].filter(Boolean))]}if(q.jamoPool==='initial')return [...CATCH_JAMO_INITIAL];if(q.subject==='math'||q.typeKey==='math:clock')return [...'0123456789'];return [...'abcdefghijklmnopqrstuvwxyz']}
function inkMask(canvas){const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,a=c.getImageData(0,0,w,h).data;let l=w,r=-1,t=h,b=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(a[(y*w+x)*4+3]>85){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}if(r<l||b<t)return null;const iw=r-l+1,ih=b-t+1,scale=26/Math.max(iw,ih),nw=Math.max(1,iw*scale),nh=Math.max(1,ih*scale),out=document.createElement('canvas');out.width=out.height=INK_SIDE;const oc=out.getContext('2d');oc.drawImage(canvas,l,t,iw,ih,(INK_SIDE-nw)/2,(INK_SIDE-nh)/2,nw,nh);return inkFeatureFromCanvas(out,iw,ih)}
function inkField(mask){if(mask.field)return mask.field;const d=new Float32Array(INK_SIDE*INK_SIDE).fill(100);for(const [x,y] of mask.pts)d[y*INK_SIDE+x]=0;for(let y=0;y<INK_SIDE;y++)for(let x=0;x<INK_SIDE;x++){const i=y*INK_SIDE+x;if(x)d[i]=Math.min(d[i],d[i-1]+1);if(y){d[i]=Math.min(d[i],d[i-INK_SIDE]+1);if(x)d[i]=Math.min(d[i],d[i-INK_SIDE-1]+1.414);if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i-INK_SIDE+1]+1.414)}}for(let y=INK_SIDE-1;y>=0;y--)for(let x=INK_SIDE-1;x>=0;x--){const i=y*INK_SIDE+x;if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i+1]+1);if(y+1<INK_SIDE){d[i]=Math.min(d[i],d[i+INK_SIDE]+1);if(x)d[i]=Math.min(d[i],d[i+INK_SIDE-1]+1.414);if(x+1<INK_SIDE)d[i]=Math.min(d[i],d[i+INK_SIDE+1]+1.414)}}return mask.field=d}
function inkDistance(a,b){const average=(x,y)=>{const field=inkField(y);return x.pts.reduce((s,[px,py])=>s+Math.min(10,field[py*INK_SIDE+px]),0)/x.pts.length};let d=(average(a,b)+average(b,a))/2;const aspectDiff=Math.abs((a.aspect||0)-(b.aspect||0));if(a.hog&&b.hog){let dot=0;for(let i=0;i<a.hog.length;i++)dot+=a.hog[i]*b.hog[i];d+=Math.max(0,1-dot)*2.6+Math.min(2.2,Math.max(0,aspectDiff-.16))*.55;if(typeof a.holes==='number'&&typeof b.holes==='number'&&a.holes!==b.holes)d+=Math.min(2,Math.abs(a.holes-b.holes))*.24;return d}return d+Math.min(3,aspectDiff)*.65}
function inkTemplates(ch,allowUpper=true){const key=ch+(allowUpper?'':':lo');if(inkTemplateCache.has(key))return inkTemplateCache.get(key);const arr=[];const strokeSpecs=[...(HAND_STROKES[ch]||[]),...(allowUpper&&/^[a-z]$/.test(ch)?(UPPER_HAND_STROKES[ch.toUpperCase()]||[]):[]),...(UPPER_HAND_STROKES[ch]||[])];for(const spec of strokeSpecs){const f=strokesToFeature(parseStrokeSpec(spec),0);if(f)arr.push(f)}const letters=/^[a-z]$/.test(ch)&&allowUpper?[ch,ch.toUpperCase()]:[ch];const weights=/[가-힣]/.test(ch)?[400,700]:[500];for(const letter of letters)for(const font of ['sans-serif','serif','monospace'])for(const weight of weights){const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');if(!ctx||!ctx.fillText)continue;ctx.font=weight+' 70px '+font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(letter,48,48);const a=inkMask(c);if(a)arr.push(a)}if(inkTemplateCache.size>=220)inkTemplateCache.delete(inkTemplateCache.keys().next().value);inkTemplateCache.set(key,arr);return arr}
function drawInk(canvas,strokes,guideChar=null){const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);if(guideChar){ctx.save?.();ctx.fillStyle='rgba(120,145,160,0.42)';ctx.font='bold 116px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText?.(String(guideChar),canvas.width/2,canvas.height/2+4);ctx.restore?.()}ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle=ctx.fillStyle='#183c40';for(const stroke of strokes){if(!stroke.length)continue;ctx.beginPath();ctx.arc(stroke[0][0],stroke[0][1],3.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(...stroke[0]);for(const point of stroke.slice(1))ctx.lineTo(...point);ctx.stroke()}}
function recognizeInkDetail(strokes,candidates,opts={}){if(!strokes?.length||strokesLength(strokes)<8)return {char:'?',score:Infinity,secondChar:'?',secondScore:Infinity,margin:0,confident:false};const allowUpper=opts.allowUpper!==false;const angles=[[0,0],[-.17,.06],[.17,.06]],inputs=[];for(const [rad,pen] of angles){const f=strokesToFeature(strokes,rad);if(f)inputs.push([f,pen])}if(!inputs.length)return {char:'?',score:Infinity,secondChar:'?',secondScore:Infinity,margin:0,confident:false};let best='?',score=Infinity,secondChar='?',secondScore=Infinity;for(const ch of candidates){let chBest=Infinity;for(const tmpl of inkTemplates(ch,allowUpper))for(const [inp,pen] of inputs){const d=inkDistance(inp,tmpl)+pen;if(d<chBest)chBest=d}if(chBest<score){secondScore=score;secondChar=best;score=chBest;best=ch}else if(chBest<secondScore){secondScore=chBest;secondChar=ch}}const margin=isFinite(secondScore)?secondScore-score:Infinity,char=score<=INK_MAX_SCORE?best:'?';return {char,score,secondChar,secondScore,margin,confident:char!=='?'&&score<=2.5&&margin>=.2}}
function readInkDetail(p){const expected=handwritingExpected(p.q,p);if(!p.ink||p.ink.length!==expected.length)return null;const candidates=inkCandidates(p.q),allowUpper=p.q.typeKey!=='english:match',cells=[];for(let i=0;i<expected.length;i++){if(p.inkOk?.[i]){cells.push({char:p.inkOk[i],score:0,margin:Infinity,confident:true,locked:true});continue}if(!p.ink[i]?.length||strokesLength(p.ink[i])<8)return null;cells.push(recognizeInkDetail(p.ink[i],candidates,{allowUpper}))}return {text:cells.map(c=>c.char).join(''),cells,allConfident:cells.every(c=>c.confident)}}
function raidAiToken(){try{if(typeof getDexToken==='function')return String(getDexToken()||'').trim()}catch{}try{return String(localStorage.getItem('dexGeminiToken')||'').trim()}catch{return ''}}
function normalizeRaidJamo(value){const text=String(value??'').trim().normalize('NFC'),chars=[...text];if(chars.length!==1)return '?';const n=chars[0].codePointAt(0);if(n>=0x1100&&n<=0x1112)return CATCH_JAMO_INITIAL[n-0x1100];if(n>=0x1161&&n<=0x1175)return CATCH_JAMO_VOWEL[n-0x1161];if(n>=0x11a8&&n<=0x11c2)return CATCH_JAMO_FINAL[n-0x11a7];return chars[0]}
function makeRaidInkImage(inkCells){const side=220,canvas=document.createElement('canvas');canvas.width=side*inkCells.length;canvas.height=side;const ctx=canvas.getContext('2d');if(!ctx||!ctx.fillRect||!canvas.toDataURL)return '';ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);inkCells.forEach((strokes,i)=>{ctx.strokeStyle='#b0b0b0';ctx.lineWidth=2;ctx.strokeRect(i*side+2,2,side-4,side-4);if(!strokes?.length)return;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;for(const s of strokes)for(const [x,y] of s){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}if(!isFinite(minX))return;const w=Math.max(12,maxX-minX),h=Math.max(12,maxY-minY),scale=Math.min(1.85,(side-44)/Math.max(w,h)),ox=i*side+(side-w*scale)/2-minX*scale,oy=(side-h*scale)/2-minY*scale;ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=9;ctx.strokeStyle=ctx.fillStyle='#102e27';for(const s of strokes){if(!s.length)continue;ctx.beginPath();ctx.arc(s[0][0]*scale+ox,s[0][1]*scale+oy,4.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(s[0][0]*scale+ox,s[0][1]*scale+oy);for(let k=1;k<s.length;k++)ctx.lineTo(s[k][0]*scale+ox,s[k][1]*scale+oy);ctx.stroke()}});return canvas.toDataURL('image/png').split(',')[1]||''}
function parseRaidAiCells(q,result,count){const raw=(result?.candidates?.[0]?.content?.parts||[]).filter(x=>!x.thought).map(x=>x.text||'').join('').trim().replace(/^`{3}(?:json)?\s*/i,'').replace(/\s*`{3}$/,'');let arr=null;try{const parsed=JSON.parse(raw);if(Array.isArray(parsed.cells))arr=parsed.cells}catch{return null}if(!arr||arr.length!==count)return null;return arr.map(item=>{const s=String(item??'').normalize('NFKC').replace(/\s+/g,'').trim();if(!s)return '?';if(q.task||q.jamoPool){const j=normalizeRaidJamo(s);return JKEY.includes(j)?j:'?'}if(q.subject==='math'||q.typeKey==='math:clock')return /^[0-9]$/.test(s)?s:'?';if(q.subject==='english'){const lo=s.toLowerCase();return /^[a-z]$/.test(lo)?lo:'?'}const ch=[...s.normalize('NFC')];return ch.length===1&&/[가-힣]/.test(ch[0])?ch[0]:'?'})}
async function recognizeInkWithAI(q,inkCells,signal){const token=raidAiToken();if(!token||typeof fetch!=='function')return null;const data=makeRaidInkImage(inkCells);if(!data)return null;const count=inkCells.length;let prompt='';if(q.sizes)prompt='이미지는 왼쪽부터 '+count+'개의 네모 칸입니다. 각 칸에 아이가 손으로 쓴 한글 완성 글자 1개씩을 그대로 판독하세요. 단어를 추측하거나 자동 교정하지 마세요. 판독 불가 칸은 빈 문자열("")로 두고 정확히 '+count+'개 요소 JSON 객체만 출력하세요. 예: {"cells":["사","과"]}';else if(q.task||q.jamoPool){const area=q.task?.parts?.find(pt=>pt.missing)?.area,kind=area==='vowel'?'한글 모음':'한글 자음(초성 또는 받침)';prompt='이미지의 네모 칸에 아이가 손으로 쓴 '+kind+' 1개를 그대로 판독하세요. 음절로 합치지 말고 보이는 호환 자모 1개(예: ㄱ, ㄴ, ㅏ, ㅗ)만 출력하세요. 판독 불가하면 빈 문자열("")을 쓰세요. 정확히 1개 요소 JSON 객체만 출력하세요. 예: {"cells":["ㄱ"]}'}else if(q.subject==='math'||q.typeKey==='math:clock')prompt='이미지는 왼쪽부터 '+count+'개의 네모 칸입니다. 각 칸에 아이가 손으로 쓴 숫자 0~9 중 한 자리씩을 그대로 판독하세요. 판독 불가 칸은 빈 문자열("")로 두고 정확히 '+count+'개 요소 JSON 객체만 출력하세요. 예: {"cells":["5"]}';else prompt=count>1?'이미지는 왼쪽부터 '+count+'개의 네모 칸입니다. 각 칸에 아이가 손으로 쓴 영어 알파벳 1글자(a~z)씩을 그대로 판독하세요. 소문자 1글자로 출력하고 판독 불가 칸은 빈 문자열("")로 두세요. 정확히 '+count+'개 요소 JSON 객체만 출력하세요. 예: {"cells":["c","a","t"]}':'이미지의 네모 칸에 아이가 손으로 쓴 영어 알파벳 1글자(a~z)를 그대로 판독하세요. 소문자 1글자로 출력하고 판독 불가하면 빈 문자열("")을 쓰세요. 정확히 1개 요소 JSON 객체만 출력하세요. 예: {"cells":["a"]}';const res=await fetch(RAID_AI_URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt},{inlineData:{mimeType:'image/png',data}}]}]}),signal});if(!res.ok)return null;const json=await res.json().catch(()=>null),cells=parseRaidAiCells(q,json,count);return cells?{cells,text:cells.join('')}:null}
function clearInkState(p){p.ink=null;p.inkReview=null;p.inkOk=null;p.inkHistory=[]}
function undoInkStroke(role){if(!battle||battle.phase!=='battle')return;const p=battle.players[role];if(!p||p.locked||!Array.isArray(p.ink))return;if(!Array.isArray(p.inkHistory))p.inkHistory=[];while(p.inkHistory.length){const idx=p.inkHistory.pop();if(p.ink[idx]?.length){p.ink[idx].pop();if(p.inkReview)p.inkReview[idx]=null;if(p.inkOk)p.inkOk[idx]=null;p.feedback='';refreshPlayer(role);return}}for(let i=p.ink.length-1;i>=0;i--){if(p.ink[i]?.length&&!p.inkOk?.[i]){p.ink[i].pop();if(p.inkReview)p.inkReview[i]=null;p.feedback='';refreshPlayer(role);return}}}
function handwritingPad(role,p,traceChars=null){const expected=traceChars||handwritingExpected(p.q,p),wrap=$r('div','raidInkPad'+(traceChars?' raidTracePad':''));if(!p.ink||p.ink.length!==expected.length)p.ink=expected.map(()=>[]);if(!p.inkReview||p.inkReview.length!==expected.length)p.inkReview=expected.map(()=>null);if(!p.inkOk||p.inkOk.length!==expected.length)p.inkOk=expected.map(()=>null);if(!Array.isArray(p.inkHistory))p.inkHistory=[];wrap.style.setProperty('--ink-count',expected.length);expected.forEach((_,i)=>{const guide=traceChars?traceChars[i]:null,c=$r('canvas','raidInkCell'+(guide?' raidTraceCell':''));c.width=c.height=160;c.dataset.inkIndex=String(i);if(guide)c.dataset.traceGuide=String(guide);c.setAttribute('aria-label',guide?guide+' 따라 쓰기':(i+1)+'번째 글자 쓰기');if(p.inkReview[i]==='ok')c.classList.add('raidInkCellOk');else if(p.inkReview[i]==='wrong')c.classList.add('raidInkCellWrong');if(p.checking)c.classList.add('raidInkCellChecking');const strokes=p.ink[i];drawInk(c,strokes,guide);let active=null;const ctx=c.getContext?.('2d');const pt=e=>{const b=c.getBoundingClientRect();return [Math.max(0,Math.min(160,(e.clientX-b.left)*160/b.width)),Math.max(0,Math.min(160,(e.clientY-b.top)*160/b.height))]};c.onpointerdown=e=>{if(p.locked||active!==null)return;e.preventDefault();active=e.pointerId;p.inkReview[i]=null;p.inkOk[i]=null;c.classList.remove('raidInkCellOk','raidInkCellWrong');const p0=pt(e);strokes.push([p0]);p.inkHistory.push(i);try{c.setPointerCapture(active)}catch{}if(ctx){ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle=ctx.fillStyle='#183c40';ctx.beginPath();ctx.arc(p0[0],p0[1],3.5,0,Math.PI*2);ctx.fill()}};c.onpointermove=e=>{if(active!==e.pointerId||p.locked)return;e.preventDefault();const cur=strokes.at(-1);if(!cur||!cur.length)return;const prev=cur.at(-1),next=pt(e);cur.push(next);if(ctx){ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=7;ctx.strokeStyle='#183c40';ctx.beginPath();ctx.moveTo(prev[0],prev[1]);ctx.lineTo(next[0],next[1]);ctx.stroke()}};c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>{if(e.pointerId===active){active=null;e.preventDefault?.()}};wrap.append(c)});return wrap}

function raidWaitState(role){if(!battle||battle.phase!=='battle')return null;const roles=battleRoles(),p=battle.players[role],otherRole=roles.find(r=>r!==role),other=otherRole?battle.players[otherRole]:null;if(!p||!other)return null;const need=battle.minCorrect||3;if(battle.finishing&&p.correct>=need)return {kind:'finish',badge:'🔥 마지막 협동 마무리 · 정상 진행',title:NAMES[otherRole]+'의 마무리를 기다려요!',feedback:'친구의 마무리를 기다려요!',sub:'오류가 아니에요! '+NAMES[role]+' '+need+'/'+need+' 완료 · '+NAMES[otherRole]+' '+Math.min(need,other.correct)+'/'+need+' · 끝까지 응원해 줘요!',selfRole:role,otherRole,selfCount:p.correct,otherCount:other.correct};if(p.correct>=other.correct+3){const diff=p.correct-other.correct;return {kind:'gap',badge:'⏳ 협동 대기 중 · 정상 진행 ('+diff+'문제 차이)',title:NAMES[otherRole]+'의 공격을 기다려요!',feedback:'다른 친구의 공격을 기다려요!',sub:'오류가 아니에요! '+NAMES[otherRole]+'가 1문제 맞히면 바로 다시 공격할 수 있어요!',selfRole:role,otherRole,selfCount:p.correct,otherCount:other.correct}}return null}
function buildWaitOverlay(wait){const overlay=$r('div','raidWaitOverlay');overlay.dataset.waitKind=wait.kind;overlay.setAttribute('role','alert');overlay.setAttribute('aria-live','polite');const banner=$r('div','raidWaitBanner');const badge=$r('span','raidWaitBadge',wait.badge),title=$r('strong','raidWaitTitle',wait.title),score=$r('div','raidWaitScore');score.append($r('span','raidWaitChip raidWaitSelf',NAMES[wait.selfRole]+' '+wait.selfCount+'개'),$r('span','raidWaitVs','VS'),$r('span','raidWaitChip raidWaitOther',NAMES[wait.otherRole]+' '+wait.otherCount+'개'));const sub=$r('p','raidWaitSub',wait.sub);banner.append(badge,title,score,sub);overlay.append(banner);return overlay}
function renderVisualCue(text){const wrap=$r('div','raidVisual'),s=String(text??'');if(!s.includes('□')){wrap.textContent=s;return wrap}const parts=s.split('□');parts.forEach((part,idx)=>{if(part)wrap.append(document.createTextNode(part));if(idx<parts.length-1)wrap.append($r('span','raidBlankBox','□'))});return wrap}
function feedbackNode(text){const msg=text||' ';const kind=/정답|추가 공격|성공|잘 골랐/.test(msg)?'success':/다시|오답|인식:|또렷|따라 써|통하지/.test(msg)?'wrong':/기다려|먼저|빈칸|확인 중/.test(msg)?'warn':'info';const el=$r('p','raidFeedback raidFeedback_'+kind,msg);el.setAttribute('aria-live','polite');return el}
function playerPanel(role){
 const p=battle.players[role],m=activeMon(role),card=$r('div','raidPlayer');card.dataset.player=role;const wait=raidWaitState(role),need=battle.minCorrect||3;
 const work=$r('div','raidPlayerWork');card.append(work);const head=$r('div','raidPlayerHead');const identity=$r('div','raidPlayerIdentity');identity.append($r('span','',NAMES[role]+' · '+m.name+' Lv.'+(m.monLevel||1)));
 head.append(art(m),identity,$r('strong','',battleRoles().length===1?'정답 '+p.correct+'개':'협동 '+Math.min(need,p.correct)+' / '+need));work.append(head);
 if(p.party?.length>1){
  const strip=$r('div','raidPartyStrip');
  p.party.forEach((pm,idx)=>{
   const isCur=idx===(p.activeIndex||0),dead=pm.fainted||pm.hp<=0;
   const sb=tap('',()=>{if(!dead&&!isCur&&!p.locked)swapPartyMon(role,idx)},'raidPartyBtn'+(isCur?' active':'')+(dead?' fainted':''));
   sb.dataset.partySlot=String(idx);sb.disabled=dead||isCur||!!p.locked;
   sb.append($r('span','raidPartyNum',String(idx+1)),$r('span','raidPartyName',pm.name),$r('small','raidPartyHp',dead?'기절':pm.hp+'/'+pm.maxHp));
   strip.append(sb);
  });
  work.append(strip);
 }
 const energy=$r('div','raidEnergy');energy.append($r('small','raidChargeText','⚡ '+p.energy+'%'));const meter=$r('div','raidMeter'),fill=$r('div','raidChargeFill');fill.style.width=p.energy+'%';meter.append(fill);energy.append(meter);const life=$r('div','raidEnergy raidLife'),lifeText=$r('small','raidPlayerHPText','♥ '+p.hp+'/'+p.maxHp),hpBar=$r('div','raidMeter'),hpFill=$r('div','raidPlayerHPFill');hpFill.style.width=(100*p.hp/p.maxHp)+'%';hpBar.append(hpFill);life.append(lifeText,hpBar);work.append(life,energy);
 card.classList.toggle('raidLowHP',p.hp/p.maxHp<=.25);if(wait){card.classList.add('raidPlayerWaiting');card.dataset.waiting=wait.kind}
 const q=p.q,directTrace=!!q.directTrace&&!!traceTarget(q),inTrace=!!p.tracePhase||directTrace,traceChars=p.tracePhase?(p.traceChars||traceTarget(q)):(directTrace?traceTarget(q):null),useHand=!inTrace&&!!q.hand&&battleRoles().length>1&&battle?.mode!=='solo';
 card.classList.add(inTrace?'raidModeTrace':useHand?'raidModeWrite':'raidModeSelect');
 const questionBox=$r('div','raidQuestion'),questionTop=$r('div','raidQuestionTop');
 const badgeText=inTrace?'✏️ 따라 써요':useHand?(q.copyModel?'📋 보고 써요':q.writeHint?'💡 힌트 쓰기':'✍️ 써 봐요'):q.choiceOnly?'👆 골라요':'⌨ 입력해요';
 const modeBadge=$r('span','raidModeBadge',badgeText);
 questionTop.append($r('strong','',q.title),modeBadge);
 if(q.secretBoost)questionTop.append($r('span','raidSecretBoostBadge','🗝️ 도전 +'+q.secretBoost+'단계'));
 const spoken=q.memory&&p.memoryRevealed?{text:'방금 본 그림 순서를 골라요.',lang:'ko-KR'}:raidQuestionSpeech(q,useHand,inTrace);
 if(spoken.text){const listen=tap('🔊 듣기',()=>{if(battle?.phase==='battle'&&battle.players[role]?.q===q)say(spoken.text,spoken.lang,role,q)},'raidListen');listen.setAttribute('aria-label','문제 듣기');questionTop.append(listen)}
 questionBox.append(questionTop);
 if(inTrace)questionBox.append($r('small','raidExampleHint','연한 회색 글자 위를 선으로 따라 써 보세요!'));
 else if(useHand&&q.copyModel)questionBox.append($r('small','raidExampleHint','위에 있는 예시 글자를 보고 따라 써 봐요!'));
 else if(useHand&&q.writeHint)questionBox.append($r('small','raidExampleHint',q.writeHint));
 else if(q.example)questionBox.append($r('small','raidExampleHint',q.example));
 if(useHand&&q.copyModel){const cm=$r('div','raidCopyModelBadge');cm.dataset.copyModel=q.copyModel;cm.append($r('small','','예시 보고 쓰기'),$r('strong','',q.copyModel));questionBox.append(cm)}
 else if(useHand&&q.writeHint){const wh=$r('div','raidWriteHintBadge',q.writeHint);wh.dataset.writeHint='1';questionBox.append(wh)}
 if(q.typeKey==='math:clock'&&q.clockHour){const cw=$r('div','raidClockWrap');cw.innerHTML=buildClockSvg(q.clockHour,q.clockMinute||0);questionBox.append(cw)}
 if(q.svgVisual){const sw=$r('div','raidSvgCue');sw.innerHTML=q.svgVisual;questionBox.append(sw)}
 if(q.emoji)questionBox.append($r('div','raidEmojiCue',q.emoji));
 let updateInput;
 if(q.memory&&!p.memoryRevealed&&!inTrace){questionBox.append(renderVisualCue(q.visual),tap('기억했어요!',()=>{if(!p.locked){p.memoryRevealed=true;refreshPlayer(role)}},'raidPrimary'));work.append(questionBox);const footer=$r('div','raidPlayerFooter');footer.append(tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'));card.append(footer);return card}
 const inlineInk=(useHand&&role==='minhu'&&!!q.task)||(inTrace&&!!q.task);
 if(inTrace&&q.task){
  const v=drawJamoWord(q,p,handwritingPad(role,p,traceChars));questionBox.append(v.wrap);updateInput=()=>{};
 }else if(q.task){
  const v=drawJamoWord(q,p,inlineInk?handwritingPad(role,p):null);questionBox.append(v.wrap);updateInput=v.update;
 }else if(q.sizes&&!useHand&&!inTrace){
  if(q.visual)questionBox.append($r('div','raidVisual raidVisualSub',q.visual));
  const cells=$r('div','raidSyllables'),nodes=q.sizes.map(()=>{const n=$r('div','raidSyllable');cells.append(n);return n});questionBox.append(cells);
  updateInput=()=>displaySyllables(p.input,q.sizes).forEach((v,i)=>{nodes[i].textContent=v;nodes[i].classList.toggle('hasInput',!!v)});updateInput();
 }else if(q.fullWord&&!useHand&&!inTrace){
  if(q.visual)questionBox.append($r('div','raidVisual raidVisualSub',q.visual));
  const cells=$r('div','raidSyllables raidWordSlots'),nodes=[...String(q.answer)].map(()=>{const n=$r('div','raidSyllable');cells.append(n);return n});questionBox.append(cells);
  updateInput=()=>nodes.forEach((n,i)=>{const ch=p.input[i]||'';n.textContent=ch?ch.toUpperCase():'□';n.classList.toggle('hasInput',!!ch)});updateInput();
 }else if(useHand||inTrace){
  if(q.visual)questionBox.append(renderVisualCue(q.visual));
  if(q.sizes&&useHand)questionBox.append($r('small','','한 칸에 한 글자씩 써요'));
  updateInput=()=>{};
 }else{
  const visNode=renderVisualCue(q.memory?'어떤 순서였나요?':q.visual);if(q.caseCue)visNode.classList.add('raidCaseCue');questionBox.append(visNode);
  const answer=$r('div','raidAnswer',p.input||'?');questionBox.append(answer);updateInput=()=>answer.textContent=p.input||'?';
 }
 work.append(questionBox);
 if(useHand||inTrace){
  if(useHand)questionTop.firstChild.textContent+=' · 손글씨';
  if(!inlineInk){const ink=handwritingPad(role,p,inTrace?traceChars:null);work.append(ink)}
  const footer=$r('div','raidPlayerFooter'),actions=$r('div','raidActions raidHandActions');
  const undoBtn=tap('↩ 획취소',()=>undoInkStroke(role)),eraseBtn=tap('⌫ 지우기',()=>{if(!p.locked){clearInkState(p);p.input='';p.feedback='';refreshPlayer(role)}}),skipBtn=tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'),attackBtn=tap(p.checking?'⏳ 확인 중…':'⚔ 공격',()=>submit(role),'raidPrimary');
  if(p.checking){undoBtn.disabled=eraseBtn.disabled=skipBtn.disabled=attackBtn.disabled=true}
  actions.append(undoBtn,eraseBtn,skipBtn,attackBtn);
  footer.append(feedbackNode(p.feedback||(wait?wait.feedback:' ')),actions);card.append(footer);if(wait)card.append(buildWaitOverlay(wait));return card;
 }
 const keyboard=$r('div','raidKeyboard'),keypad=$r('div','raidKeys'+(q.keyboard?' raidQwerty':q.choiceOnly?' raidChoiceKeys':q.keys.length<=10?' raidKeysCompact':''));
 function inputKey(key){if(p.locked||battle.phase!=='battle')return;if(q.fullWord){if(p.input.length<q.answer.length)p.input+=key}else if(q.keyboard==='ko'&&(q.task||q.jamoPool)){p.input=q.answer.length===1?key:(p.input.length<q.answer.length?p.input+key:key)}else if(q.task||(!q.sizes&&q.keys!==NKEY))p.input=key;else if(p.input.length<(q.sizes?q.sizes.reduce((a,b)=>a+b,0):2))p.input+=key;updateInput();if(p.shift){p.shift=false;renderKeys()}}
 function renderKeys(){keypad.replaceChildren();if(q.keyboard){const rows=q.keyboard==='en'?EN_ROWS:p.shift?KO_SHIFT:KO_ROWS;rows.forEach((row,i)=>{const line=$r('div','raidQwertyRow');if(q.keyboard==='ko'&&i===2){const shift=tap('⇧',()=>{p.shift=!p.shift;renderKeys()},'raidShift raidKey');shift.setAttribute('aria-label','쌍자음과 ㅒ·ㅖ');shift.setAttribute('aria-pressed',String(!!p.shift));line.append(shift)}for(const key of row)line.append(tap(key,()=>inputKey(key),'raidKey'));keypad.append(line)})}else{const keys=q.groups?q.groups[p.keyGroup||0].keys:q.keys;for(const key of keys)keypad.append(tap(key,()=>inputKey(key),'raidKey'))}keypad.scrollTop=0}
 if(q.groups&&!q.keyboard){const tabs=$r('div','raidKeyTabs');q.groups.forEach((g,i)=>{const t=tap(g.name,()=>{p.keyGroup=i;for(const [j,b] of [...tabs.children].entries())b.classList.toggle('active',j===i);renderKeys()});t.classList.toggle('active',i===(p.keyGroup||0));tabs.append(t)});keyboard.append(tabs)}keyboard.append(keypad);renderKeys();work.append(keyboard);
 const footer=$r('div','raidPlayerFooter'),actions=$r('div','raidActions');actions.append(tap('⌫ 지우기',()=>{if(!p.locked){p.input=q.choiceOnly?'':p.input.slice(0,-1);updateInput()}}),tap('↪ 넘기기',()=>skipRaidQuestion(role),'raidSkip'),tap('⚔ 공격',()=>submit(role),'raidPrimary'));footer.append(feedbackNode(p.feedback||(wait?wait.feedback:' ')),actions);card.append(footer);if(wait)card.append(buildWaitOverlay(wait));return card
}
function skipRaidQuestion(role,automatic=false){if(!battle||battle.phase!=='battle')return;const p=battle.players[role];if(!p||p.locked)return;stopRaidAiChecks(role);recordStudyAttempt(battle,role,p,{skipped:true,autoSkip:automatic});stopRaidSpeech(role,p.q);p.q=freshQuestion(role,p.q,undefined,true);p.tracePhase=false;p.traceChars=null;p.traceUsed=false;p.tracePassed=false;p.memoryRevealed=false;p.qAt=Date.now();clearInkState(p);p.input='';p.wrong=0;p.recogFail=0;p.recogUncertain=0;p.keyGroup=0;p.shift=false;p.feedback=automatic?'다음 문제로 넘어갔어요.':'새 문제!';refreshPlayer(role)}
function refreshPlayer(role,attack=false){const old=root?.querySelector('[data-player="'+role+'"]');if(old)old.replaceWith(playerPanel(role));const boss=root?.querySelector('.raidBoss');if(boss&&attack){boss.querySelector('.raidBossHP>div').style.width=(battle.hp/battle.boss.hp*100)+'%';boss.querySelector('.raidBossHP+strong').textContent=battle.hp+' / '+battle.boss.hp;boss.querySelector('.raidBossEffect').textContent=battle.effect||'';boss.classList.remove('raidHit','raidCounter');void boss.offsetWidth;boss.classList.add('raidHit');if(battle.counter)boss.classList.add('raidCounter');boss.dataset.hit=battle.hitType||'normal'}}
function renderBattle(){if(!root||!battle)return;const body=shell('협동 전투');if(battle.secretRoom)body.classList.add('raidSecretBattle');const layout=$r('div','raidBattle');const boss=$r('div','raidBoss'+(battle.secretRoom?' raidSecretBoss':'')),stars=battle.boss.stars||perceivedBossStars(battle.boss,battle.mode,battle.modeBal),rare=battle.secretRoom?'🗝️ 비밀 전설의 방':bossRarityTag(battle.boss.tier);boss.append($r('small','',starLabel(stars)+(rare?' · '+rare:'')),$r('h2','',battle.boss.name),art(battle.boss,{lazy:false}));const meter=$r('div','raidBossHP'),fill=$r('div');fill.style.width=(battle.hp/battle.boss.hp*100)+'%';meter.append(fill);boss.append(meter,$r('strong','',battle.hp+' / '+battle.boss.hp),$r('p','','타입 '+battle.boss.types.map(t=>types[t]||t).join(' · ')));const fx=$r('div','raidBossEffect',battle.effect||(battle.secretRoom?'✨ 두 명이 힘을 합쳐 비밀 전설을 이겨 내요!':battleRoles().length===1?'문제를 풀고 공격해요!':'두 아이 모두 문제를 풀어요!'));boss.append(fx,$r('div','raidBossClock','⚠ 다음 반격 '+Math.ceil(battle.untilAttack/1000)+'초'));if(battle.effect){boss.classList.add('raidHit');boss.dataset.hit=battle.hitType||'normal'}if(battleRoles().length===1)layout.append(boss,playerPanel(battleRoles()[0]));else layout.append(playerPanel('dohu'),boss,playerPanel('minhu'));body.append(layout);root.append(body)}
function inkAnswerToInput(q,result){return q.sizes?(q.keyboard==='ko'?expandKeys(jamo(result)):jamo(result)):(q.task||q.jamoPool)&&q.keyboard==='ko'?expandKeys(result):result}
function answersEqual(q,input){return q.caseSensitive?input===q.answer:String(input).toLowerCase()===String(q.answer).toLowerCase()}
function finalizeSubmit(role,useHand){if(!battle||battle.phase!=='battle')return;const roles=battleRoles(),p=battle.players[role];if(!p||!roles.includes(role)||p.locked)return;if(!p.tracePassed&&!p.input){p.feedback='먼저 입력해요.';refreshPlayer(role);return}if(!p.tracePassed&&!answersEqual(p.q,p.input)){p.streak=0;p.energy=0;p.wrong=(p.wrong||0)+1;if(useHand){const rText=String(p.inkRead||'');if(!rText||rText.includes('?'))p.recogFail=(p.recogFail||0)+1;else p.recogUncertain=(p.recogUncertain||0)+1}if(p.wrong>=3){skipRaidQuestion(role,true);return}if(useHand){const expected=handwritingExpected(p.q,p),readChars=[...(p.inkRead||'')];if(expected.length>1&&Array.isArray(p.ink)&&p.ink.length===expected.length){if(!p.inkReview||p.inkReview.length!==expected.length)p.inkReview=expected.map(()=>null);if(!p.inkOk||p.inkOk.length!==expected.length)p.inkOk=expected.map(()=>null);const retry=[];for(let i=0;i<expected.length;i++){const ok=(readChars[i]||'').toLowerCase()===expected[i].toLowerCase();if(ok){p.inkReview[i]='ok';p.inkOk[i]=expected[i]}else{p.inkReview[i]='wrong';p.inkOk[i]=null;p.ink[i]=[];retry.push(i+1)}}p.inkHistory=(p.inkHistory||[]).filter(idx=>!retry.includes(idx+1));p.feedback='인식: '+(p.inkRead||'?')+' · '+(retry.length?retry.join(', ')+'번째 칸만 다시 써요':'다시 해 볼까요?')+' ('+p.wrong+'/3)'}else{clearInkState(p);p.ink=expected.map(()=>[]);p.inkReview=expected.map(()=>'wrong');p.feedback=(p.inkRead==='?'?'조금 더 또렷하게 써 볼까요? ':'인식: '+p.inkRead+' · 다시 해 볼까요? ')+'('+p.wrong+'/3)'}}else{p.feedback='다시 해 볼까요? ('+p.wrong+'/3)'}p.input='';p.keyGroup=0;p.shift=false;refreshPlayer(role);return}
 if(!p.tracePassed&&p.q.link&&!p.q.linkStage){const link=p.q.link;stopRaidSpeech(role,p.q);p.q={...p.q,linkStage:2,title:'첫 알파벳은?',visual:link.emoji+' '+link.word.toUpperCase(),answer:link.word[0].toUpperCase(),keys:smallKeys(link.word[0].toUpperCase(),EKEY.map(x=>x.toUpperCase()),4),prompt:'방금 고른 영어 단어의 첫 알파벳을 골라요.',caseSensitive:true,choiceOnly:true};p.input='';p.feedback='1단계 정답! 첫 글자까지 맞히면 추가 공격!';refreshPlayer(role);sound('special');return}
 if(!p.tracePassed&&p.q.trace&&!p.q.directTrace&&!p.tracePhase&&traceTarget(p.q)){
  stopRaidSpeech(role,p.q);
  p.tracePhase=true;p.traceChars=traceTarget(p.q);p.traceUsed=true;clearInkState(p);p.input='';
  p.feedback='잘 골랐어요! 회색 글자를 따라 써 보세요!';
  refreshPlayer(role);sound('special');maybeAutoSpeak(role);return;
 }
 p.tracePassed=false;p.tracePhase=false;p.traceChars=null;
 const current=battle;stopRaidSpeech(role,p.q);recordStudyAttempt(current,role,p,{solved:true});p.traceUsed=false;
 const answerText=p.q.sizes?p.q.word:p.q.task?p.q.task.expected:p.q.answer;
 p.locked=true;p.feedback='정답! 공격 중…';
 const m=activeMon(role);if(m){m.attacked=true;m.attacks=(m.attacks||0)+1}
 p.energy=Math.min(100,p.energy+34);const charged=p.energy===100;if(charged)p.energy=0;
 const move=m.moves[charged&&m.moves.length>1?1:0],otherRecent=roles.length>1&&battle.last&&battle.last.role!==role&&Date.now()-battle.last.at<3500;
 const modeBal=battle.modeBal||effectiveRaidBalance(battle.mode||(roles.length===1?'solo':'cooperative'),roles);
 const affinity=effectiveness(move.type,battle.boss.types),base=raidAttackPower(profile(role).level,m.power,m.strength,m.monLevel,roleTuning(role).attackScale*(modeBal.playerAttackScale||1),m.tier)*Math.max(.8,Math.min(1.2,move.power/60));
 const dmg=Math.round(damageFor(base,affinity,charged,otherRecent)*(p.q.linkStage===2?1.25:1));
 const immText=affinity===0?immunityReason(move.type,battle.boss.types):'';
 battle.last={role,at:Date.now()};
 const need=battle.minCorrect||3;
 const impact=color=>{
  p.correct++;p.streak++;p.locked=false;
  const min=roles.length===1||roles.every(r=>battle.players[r].correct>=need);
  battle.hp=Math.max(0,battle.hp-dmg);
  floatHit(bossImage(),color,dmg?'−'+dmg:'면역 0');
  battle.effect=(otherRecent?'협동 필살기! · ':charged?'강화 기술! · ':'')+move.name+' −'+dmg+' · ×'+affinity+(immText?' ('+immText+')':affinity>1?' 효과적!':'');
  battle.hitType=move.type;
  p.feedback=immText?immText:'정답! '+move.name;
  clearInkState(p);p.input='';p.wrong=0;p.recogFail=0;p.recogUncertain=0;p.keyGroup=0;p.shift=false;
  p.q=freshQuestion(role,p.q);p.memoryRevealed=false;p.qAt=Date.now();
  sound(charged||otherRecent?'special':'hit');
  if(battle.hp===0&&!min){battle.finishing=true;stopAttacks();battle.effect='보스 체력 0! 마지막 협동 문제 · '+roles.map(r=>NAMES[r]+' '+Math.min(need,battle.players[r].correct)+'/'+need).join(' · ');updateAttackClock()}
  if(battle.hp===0&&min){
   refreshPlayer(role,true);battle.phase='capture';stopRaidAiChecks();stopRaidSpeech();stopAttacks();flushStudy(current);awardTraining(true);
   const winXp=battle.secretRoom?70:(roles.length===1?35:50);
   for(const r of roles){battle.players[r].winXp=winXp;try{awardTrainerXp(r,'win',{xp:winXp},battle.id+'-win')}catch(e){alert('경험치를 저장하지 못했어요: '+e.message)}}
   setTimeout(()=>{if(battle===current&&current.phase==='capture')renderCapture()},450);return;
  }
  battle.counter=false;refreshPlayer(role,true);
  const otherRole=roles.find(r=>r!==role);
  if(otherRole){const oldOther=root?.querySelector('[data-player="'+otherRole+'"]'),prevWait=oldOther?.dataset.waiting||'',nextWait=raidWaitState(otherRole);if(prevWait!==(nextWait?.kind||'')||nextWait)refreshPlayer(otherRole,false)}
  maybeAutoSpeak(role);
 };
 if(current.hp===0){impact(FX_COLORS[move.type]||FX_COLORS.normal);return}
 const effect=root?.querySelector('.raidBossEffect');if(effect)effect.textContent=NAMES[role]+' · '+move.name;
 flyAttack(playerImage(role),bossImage(),answerText,move.name,move.type,charged||otherRecent,impact,monVisualTier(m.monLevel||1)>=10);
}
function submit(role){if(!battle||battle.phase!=='battle')return;const roles=battleRoles(),p=battle.players[role];if(!p||!roles.includes(role)||p.locked)return;const wait=raidWaitState(role);if(wait){p.feedback=wait.feedback;refreshPlayer(role);return}
 const directTrace=!!p.q.directTrace&&!!traceTarget(p.q);
 if(p.tracePhase||directTrace){
  const chars=(p.tracePhase&&p.traceChars)||traceTarget(p.q)||[];
  p.traceChars=chars;p.traceUsed=true;
  if(!Array.isArray(p.ink)||p.ink.length!==chars.length){p.feedback='회색 글자 위를 따라 써 보세요!';refreshPlayer(role);return}
  const failed=[];if(!p.inkReview||p.inkReview.length!==chars.length)p.inkReview=chars.map(()=>null);if(!p.inkOk||p.inkOk.length!==chars.length)p.inkOk=chars.map(()=>null);
  for(let i=0;i<chars.length;i++){
   if(p.inkOk[i])continue;
   const ev=evaluateTrace(p.ink[i],chars[i]);
   if(ev.ok){p.inkReview[i]='ok';p.inkOk[i]=chars[i]}
   else{p.inkReview[i]='wrong';p.ink[i]=[];failed.push({idx:i,reason:ev.reason})}
  }
  if(failed.length){
   p.inkHistory=(p.inkHistory||[]).filter(idx=>!failed.some(f=>f.idx===idx));
   const hasTap=failed.some(f=>f.reason==='tap'||f.reason==='small');
   p.feedback=hasTap?'톡 누르지 말고 회색 글자를 길게 따라 써 보세요!':'회색 글자 위를 천천히 끝까지 따라 써 보세요!';
   refreshPlayer(role);return;
  }
  p.tracePassed=true;p.input=chars.join('');finalizeSubmit(role,true);return;
 }
 const useHand=!!p.q.hand&&roles.length>1&&battle.mode!=='solo';if(useHand){const offline=readInkDetail(p);if(!offline){p.feedback='빈칸에 글자를 써 주세요.';refreshPlayer(role);return}p.inkRead=offline.text;p.input=inkAnswerToInput(p.q,offline.text);if(answersEqual(p.q,p.input)){finalizeSubmit(role,true);return}const online=typeof navigator==='undefined'||navigator.onLine!==false;if(raidAiToken()&&online){const current=battle,q=p.q,inkSnapshot=p.ink.map(cell=>cell.map(s=>s.map(pt=>[pt[0],pt[1]]))),lockedCells=[...(p.inkOk||[])],ac=typeof AbortController!=='undefined'?new AbortController():null,timer=ac?setTimeout(()=>ac.abort(),RAID_AI_TIMEOUT_MS):0;p.locked=true;p.checking=true;p.aiAbort=ac;p.feedback='🤖 손글씨를 다시 확인하고 있어요…';refreshPlayer(role);updateAttackClock();return recognizeInkWithAI(q,inkSnapshot,ac?.signal).catch(()=>null).then(ai=>{if(timer)clearTimeout(timer);if(battle!==current||current.phase!=='battle'||p.q!==q)return;p.checking=false;p.locked=false;p.aiAbort=null;updateAttackClock();if(ai&&ai.cells.length===inkSnapshot.length){const merged=ai.cells.map((ch,i)=>lockedCells[i]||ch).join('');p.inkRead=merged;p.input=inkAnswerToInput(q,merged)}else{p.inkRead=offline.text;p.input=inkAnswerToInput(q,offline.text)}finalizeSubmit(role,true)})}}finalizeSubmit(role,useHand)}

function raidCaptureBall(boss){const ball=typeof randomCatchBall==='function'?randomCatchBall():pick([{key:'monster',name:'몬스터볼',chance:.55},{key:'great',name:'슈퍼볼',chance:.75},{key:'ultra',name:'하이퍼볼',chance:.9}]);return typeof catchBallForEvolution==='function'?catchBallForEvolution(ball,boss.evolutionDepth||0,boss.gmax===true||['legendary','mythical'].includes(boss.tier)):ball}
function raidCaptureMax(role,p){
 const mode=battle?(battle.mode||(battleRoles().length===1?'solo':'cooperative')):raidMode();
 const modeBal=battle?.modeBal||effectiveRaidBalance(mode,battle?battleRoles():raidRoles());
 const bonus=(modeBal.catchBonus||0)+(battle?.secretRoom?0.10:0);
 const capMax=(p.ball.chance>=1&&bonus===0)?1:0.95;
 const base=Math.max(0.05,Math.min(capMax,p.ball.chance+trainerBenefits(profile(role).level).catchBonus+bonus));
 return p.boost?(typeof boostedCatchChance==='function'?Math.min(capMax,Math.max(base,boostedCatchChance(base))):Math.min(capMax,base+.2)):base;
}
function raidAimChance(max,near){const angle=(1-Math.max(0,Math.min(1,near)))*55;return typeof catchAimChance==='function'?catchAimChance(max,angle):Math.min(1,max*(.5+.5*near)+(near>.96?.1:0))}
function captureDone(p){return !!(p&&(p.caught||p.fled))}
function captureCard(role){
 const p=battle.players[role],card=$r('div','raidCapture raidCaptureLane'+(battle.secretRoom?' raidSecretCapture':''));card.dataset.captureRole=role;p.ball||=raidCaptureBall(battle.boss);
 card.append($r('h2','',NAMES[role]+' · '+battle.boss.name));
 const levelUp=levelUpCard(role,p);if(levelUp)card.append(levelUp);
 const xpBits=[];if(p.winXp)xpBits.push('승리 +'+p.winXp);if(p.captureXp)xpBits.push('포획 +'+p.captureXp);if(p.trainingXp)xpBits.push('훈련 +'+p.trainingXp);
 if(xpBits.length)card.append($r('small','raidCaptureXp',xpBits.join(' · ')+' XP'));
 const stage=$r('div','raidCaptureScene');stage.append(art(battle.boss,{lazy:false}));
 if(p.caught)stage.classList.add('raidCaught');else if(p.fled)stage.classList.add('raidCaptureFled');else if(p.capturing)stage.classList.add('raidCaptureInBall');else if(p.capture>0)stage.classList.add('raidCaptureEscaped');
 if(p.caught){
  stage.append($r('div','raidCaptureWin',p.caughtSpecial?'✨ 특별 외형 포획 성공!':'✓ 포획 성공!'));
  card.append(stage,$r('strong','','통합 목록에 저장했어요!'));
  if(p.caughtSpecial)card.append($r('div','raidLoot',battle.secretRoom?'✦ 비밀 성소 15% 특별 외형 개체를 잡았어요!':'✦ 5% 확률 특별 외형 개체를 잡았어요!'));
  if(p.caughtKey)card.append($r('div','raidLoot raidLootKey','🗝️ 비밀 열쇠 +1! (함께 '+teamKeys()+'/'+SECRET_ROOM_KEY_COST+'개)'));
  if(p.reward)card.append($r('div','raidLoot','💎 행운 결정 +1'));
  return card;
 }
 if(p.fled){
  stage.append($r('div','raidCaptureFledLabel','💨 도망갔어요!'));
  card.append(stage,$r('strong','','다음 기회에 다시 도전해요!'));
  if(p.captureFeedback)card.append($r('p','raidCaptureFeedback',p.captureFeedback));
  return card;
 }
 const orb=$r('button','raidCaptureOrb');orb.dataset.ball=p.ball.key;orb.type='button';orb.setAttribute('aria-label',p.ball.name+' 조준');stage.append(orb);
 const max=raidCaptureMax(role,p),remaining=battle.boss.tries-p.capture;
 card.append(stage,$r('p','raidBallSummary',p.ball.name+' · 남은 '+remaining+'회 · 최대 '+Math.round(max*100)+'%'));
 const item=button((p.boost?'✓ ':'')+'💎 행운 결정 '+itemsFor(role)+'개 · +20%p',()=>{if(!p.capturing&&itemsFor(role)>0){p.boost=!p.boost;refreshCapture(role)}},'raidBoostButton');
 item.disabled=p.capturing||itemsFor(role)<1;item.setAttribute('aria-pressed',String(!!p.boost));card.append(item);
 const gauge=$r('div','raidAim raidAimFan'),target=$r('div','raidAimCenter'),needle=$r('div','raidNeedle');gauge.append(target,needle);card.append(gauge);
 const chance=$r('strong','raidAimChance','포획 확률 '+Math.round(raidAimChance(max,0)*100)+'%');card.append(chance);
 let started=0,press=null,raf=0;const sweep=typeof catchAimSweep==='function'?catchAimSweep(battle.boss.evolutionDepth||0,['legendary','mythical'].includes(battle.boss.tier)):1200;
 const pos=elapsed=>{if(typeof catchAimAngle==='function')return catchAimAngle(elapsed,sweep)/55;const t=(elapsed%(2*sweep))/sweep;return -1+2*(t<=1?t:2-t)},tick=()=>{if(press===null||!card.isConnected)return;const x=pos(performance.now()-started);needle.style.transform='translateX(-50%) rotate('+(x*55)+'deg)';const prob=raidAimChance(max,1-Math.abs(x));chance.textContent=(Math.abs(x)<=2/55?'✨ 완벽! ':'포획 확률 ')+Math.round(prob*100)+'%';raf=requestAnimationFrame(tick)};
 const fire=$r('button','raidPrimary','길게 누르고 중앙에서 놓기');fire.type='button';
 function wire(el){el.onpointerdown=e=>{if(captureDone(p)||p.capturing||press!==null)return;press=e.pointerId;started=performance.now();item.disabled=true;try{el.setPointerCapture(press)}catch{}e.preventDefault();tick()};el.onpointercancel=e=>{if(press!==e.pointerId)return;press=null;cancelAnimationFrame(raf);item.disabled=itemsFor(role)<1};el.onpointerup=e=>{if(press!==e.pointerId)return;press=null;cancelAnimationFrame(raf);capture(role,1-Math.abs(pos(performance.now()-started)))};el.onlostpointercapture=el.onpointercancel;el.oncontextmenu=e=>e.preventDefault();el.onclick=e=>{if(e.detail===0&&!p.capturing&&!captureDone(p))capture(role,.5)}}
 wire(fire);wire(orb);
 if(p.capturing){fire.disabled=true;orb.disabled=true;card.classList.add('raidShaking')}
 card.append(fire,$r('p','raidCaptureFeedback',p.captureFeedback||'가운데에 맞춰 던져요!'));return card;
}
function refreshCapture(role){if(!root||!battle)return;const old=root?.querySelector('[data-capture-role="'+role+'"]');if(old)old.replaceWith(captureCard(role));if(battleRoles().every(r=>captureDone(battle.players[r]))&&!root.querySelector('.raidEnd'))root.querySelector('.raidContent').append(button('레이드 결과 · 다시 출전',()=>{battle=null;previewBoss=null;bossOptions=[];selected={};ready={};raidSelecting=false;renderLobby()},'raidPrimary raidEnd'))}
function renderCapture(){stopAttacks();clearFxArtifacts();const body=shell('레이드 승리 · 각자 포획');body.classList.add('raidCaptureScreen');if(battle?.secretRoom)body.classList.add('raidSecretRoomTheme');const layout=$r('div','raidRosterGrid raidCaptureGrid');for(const role of battleRoles())layout.append(captureCard(role));body.append(layout);root.append(body)}
function capture(role,near){
 if(!battle||battle.phase!=='capture')return;
 const roles=battleRoles(),mode=battle.mode||(roles.length===1?'solo':'cooperative');
 if(battle.boss?.gmax===true&&(!battle.secretRoom||!battle.boss.secretRoom||roles.length<2||mode!=='cooperative'))return;
 if(mode!=='cooperative'&&(['legendary','mythical'].includes(battle.boss?.tier)||battle.boss?.secretRoom||battle.secretRoom))return;
 const p=battle.players[role];if(!p||!roles.includes(role)||captureDone(p)||p.capturing)return;
 const current=battle;p.ball||=raidCaptureBall(current.boss);
 const chance=raidAimChance(raidCaptureMax(role,p),near);
 if(p.boost&&!spendFor(role)){p.boost=false;p.captureFeedback='행운 결정이 부족해요.';refreshCapture(role);return}
 p.boost=false;p.capturing=true;p.capture++;
 const ticket=session;
 p.captureFeedback=p.ball.name+' · '+Math.round(chance*100)+'% · 흔들리고 있어요…';
 sound('hit');refreshCapture(role);
 setTimeout(()=>{
  if(battle!==current||session!==ticket)return;
  const success=Math.random()<chance;
  if(success){
   try{
    p.reward=Math.random()<.125+trainerBenefits(profile(role).level).lootBonus;
    const isSpecial=Math.random()<(battle.secretRoom?0.15:0.05);
    const gotKey=!battle.secretRoom&&Math.random()<SECRET_KEY_DROP_RAID;
    const capXp=battle.secretRoom?50:(roles.length===1?20:35);
    awardTrainerXp(role,'caught',{mon:cleanMon(battle.boss),route:'raid',xp:capXp,reward:p.reward,...(isSpecial?{special:true}:{}),...(gotKey?{key:true}:{})},battle.id+'-capture');
    p.caught=true;p.caughtSpecial=isSpecial;p.caughtKey=gotKey;p.captureXp=capXp;p.captureFeedback='포획 성공!';sound('special');
   }catch(e){p.capture--;p.captureFeedback='저장 공간을 확인하고 다시 시도해 주세요.'}
  }else{
   const left=battle.boss.tries-p.capture;
   if(left<=0){p.fled=true;p.captureFeedback='아쉽게 도망갔어요! 승리 경험치는 그대로 받았어요.'}
   else p.captureFeedback='빠져나왔어요! 남은 기회 '+left+'회';
   sound('hit');
  }
  p.capturing=false;refreshCapture(role);
 },1250);
}
const accountMain=document.querySelector('#familyAccount');if(accountMain)accountMain.onclick=openSettings;applyDeviceMode();
window.FamilyRaid={deviceMode,deviceKind,raidTitle,activeRole,parentMode,openSettings,open,openCollection,offerLegacy,collectionFor,itemsFor,keysFor,teamKeys,captureFor,spendFor,legacyCaught,legacyEvolved,project,validEvent,question,effectiveness};
})();
