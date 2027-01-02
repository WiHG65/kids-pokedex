/* Lazy-loaded Gemini AI daily learning analysis module (V134).
 * Uses ONLY anonymized aggregate statistics (no names, birthdates, account IDs,
 * backup codes, tokens, or handwriting images). Never mutates child configs
 * automatically — recommendations require explicit parent approval.
 */
(() => {
 'use strict';
 const AI_STORAGE_KEY='familyRaidAiAnalysisV1';
 const AI_URL='https://pokedex-ai.khg1077.workers.dev';
 const AI_TIMEOUT_MS=20000;
 const MIN_VALID_SAMPLES=20;
 const WEIGHT_OPTIONS=[50,100,150,200,300];
 const ANON_MAP={dohu:'learner_A',minhu:'learner_B'};
 const REV_ANON={learner_A:'dohu',learner_B:'minhu'};
 let inFlightPromise=null;

 function kstParts(ts=Date.now()){
  const d=new Date(Number(ts)+9*3600000);
  const pad=n=>String(n).padStart(2,'0');
  const year=d.getUTCFullYear(),month=d.getUTCMonth()+1,day=d.getUTCDate();
  const hour=d.getUTCHours(),minute=d.getUTCMinutes();
  return {
   year,month,day,hour,minute,
   dateKey:year+'-'+pad(month)+'-'+pad(day),
   short:pad(month)+'/'+pad(day)+' '+pad(hour)+':'+pad(minute)
  };
 }

 function safeReadStore(storage){
  try{
   const raw=storage?.getItem(AI_STORAGE_KEY);
   const parsed=raw?JSON.parse(raw):null;
   if(parsed&&typeof parsed==='object'&&parsed.byDate&&typeof parsed.byDate==='object')return parsed;
  }catch{}
  return {byDate:{},latestDate:null};
 }

 function safeSaveStore(storage,store){
  try{
   const keys=Object.keys(store.byDate||{}).sort().slice(-14);
   const trimmed={};for(const k of keys)trimmed[k]=store.byDate[k];
   const out={byDate:trimmed,latestDate:keys.includes(store.latestDate)?store.latestDate:(keys.at(-1)||null)};
   storage?.setItem(AI_STORAGE_KEY,JSON.stringify(out));
   return true;
  }catch{return false}
 }

 function getCachedAnalysis(storage,dateKey=kstParts().dateKey){
  const store=safeReadStore(storage);
  return store.byDate?.[dateKey]||null;
 }

 function markPopupShown(storage,dateKey=kstParts().dateKey){
  const store=safeReadStore(storage);
  if(!store.byDate?.[dateKey])return false;
  store.byDate[dateKey].popupShown=true;
  return safeSaveStore(storage,store);
 }

 function nearestWeight(v){
  const n=Number(v);if(!Number.isFinite(n))return 100;
  return WEIGHT_OPTIONS.reduce((best,cur)=>Math.abs(cur-n)<Math.abs(best-n)?cur:best,100);
 }

 function clampInt(v,min,max,fallback){
  const n=Math.round(Number(v));
  return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;
 }

 function normalizeKey(k,ctx){
  return typeof ctx.normalizeTypeKey==='function'?ctx.normalizeTypeKey(k):k;
 }

 function collectRoleStats(role,ctx,nowMs){
  const p=ctx.profile(role),cfg=ctx.roleConfig(role),todayKey=kstParts(nowMs).dateKey;
  const sevenDaysAgo=nowMs-7*86400000;
  const allEvents=(p.study?.allEvents||[]);
  const recentV131=allEvents.filter(ev=>Number(ev.v)>=131&&ev.at>=sevenDaysAgo);
  const todayEvents=allEvents.filter(ev=>kstParts(ev.at).dateKey===todayKey);
  const todayValidEvents=todayEvents.filter(ev=>Number(ev.v)>=131||!Number.isInteger(ev.v));
  const empty=()=>({n:0,ok:0,sk:0,w:0,re:0,eu:0,ms:0});
  const add=(o,x)=>{o.n+=x.n||0;o.ok+=x.ok||0;o.sk+=x.sk||0;o.w+=x.w||0;o.re+=x.re||0;o.eu+=x.eu||0;o.ms+=x.ms||0};

  const todaySummary=empty(),weekSummary=empty();
  const bySubject={},byType={},byInput={choice:empty(),hand:empty(),trace:empty()};
  const currentStageStats={};

  for(const ev of todayEvents){
   for(const raw of ev.stats||[]){
    if(Number.isInteger(ev.v)&&ev.v<128)continue;
    add(todaySummary,raw);
   }
  }
  const sourceEvents=allEvents.filter(ev=>Number(ev.v)>=131);
  for(const ev of recentV131){
   for(const raw of ev.stats||[]){
    add(weekSummary,raw);
   }
  }
  for(const ev of sourceEvents){
   const isRecent=ev.at>=sevenDaysAgo;
   for(const raw of ev.stats||[]){
    const nk=normalizeKey(raw.k,ctx),spec=ctx.QUESTION_CATALOG[nk];
    if(!spec)continue;
    const sub=spec.subject;
    bySubject[sub]||=empty();
    add(bySubject[sub],raw);
    const mk=raw.h===2?'trace':raw.h===1?'hand':'choice';
    add(byInput[mk],raw);
    byType[nk]||={...empty(),subject:sub,stage:raw.st||cfg.stage,recentN:0};
    add(byType[nk],raw);
    if(isRecent)byType[nk].recentN+=(raw.n||0);
    const eff=ctx.effectiveTypeConfig(role,nk,cfg);
    if(eff&&raw.st===eff.stage){
     currentStageStats[nk]||=empty();
     add(currentStageStats[nk],raw);
    }
   }
  }
  const fmtBucket=o=>{
   const valid=Math.max(0,o.n-o.sk),realW=Math.max(0,o.w-o.re-o.eu);
   return {
    attempts:o.n,valid,correct:o.ok,skipped:o.sk,
    accuracy:valid?Math.round(o.ok*100/valid):null,
    avgSec:valid?Number((o.ms/valid/1000).toFixed(1)):null,
    wrong:o.w,realWrong:realW,recogFail:o.re,recogUncertain:o.eu
   };
  };
  const typesPayload={};
  const candidateKeys=new Set([...Object.keys(byType),...(cfg.questionTypes||[]).map(k=>normalizeKey(k,ctx))]);
  for(const nk of candidateKeys){
   const spec=ctx.QUESTION_CATALOG[nk];if(!spec)continue;
   const eff=ctx.effectiveTypeConfig(role,nk,cfg);if(!eff)continue;
   const curB=currentStageStats[nk]||empty();
   const totB=byType[nk]||empty();
   if(totB.n===0&&curB.n===0)continue;
   typesPayload[nk]={
    subject:spec.subject,
    currentStage:eff.stage,
    minStage:spec.minStage,
    maxStage:spec.maxStage,
    weight:eff.weight,
    currentStageStats:fmtBucket(curB),
    v131Total:fmtBucket(totB),
    recent7dAttempts:totB.recentN||0
   };
  }
  const subjectsPayload={};
  for(const [sub,o] of Object.entries(bySubject))subjectsPayload[sub]=fmtBucket(o);
  const inputPayload={};
  for(const [mk,o] of Object.entries(byInput))inputPayload[mk]=fmtBucket(o);
  return {
   hasToday:todayValidEvents.length>0||todaySummary.n>0,
   anon:{
    stage:cfg.stage,
    handRatio:cfg.handRatio,
    traceRatio:cfg.traceRatio,
    today:fmtBucket(todaySummary),
    recent7d:fmtBucket(weekSummary),
    subjects:subjectsPayload,
    inputModes:inputPayload,
    types:typesPayload
   },
   meta:{stage:cfg.stage,handRatio:cfg.handRatio,traceRatio:cfg.traceRatio,currentStageStats,byType}
  };
 }

 function buildAiAnalysisPayload(ctx,nowMs=Date.now()){
  const learners={},metas={};
  let hasTodayAny=false;
  for(const role of ['dohu','minhu']){
   const collected=collectRoleStats(role,ctx,nowMs);
   if(collected.hasToday)hasTodayAny=true;
   learners[ANON_MAP[role]]=collected.anon;
   metas[role]=collected.meta;
  }
  return {
   hasTodayAny,
   dateKey:kstParts(nowMs).dateKey,
   payload:{
    schema:'kids_study_agg_v1',
    dateKst:kstParts(nowMs).dateKey,
    minValidSamplesForStageChange:MIN_VALID_SAMPLES,
    note:'Anonymous aggregate stats only. Pre-V128 low-recognition records excluded from stage decisions. Suggest at most +/-1 stage step per type.',
    learners
   },
   metas
  };
 }

 function buildPrompt(payload){
  return [
   '당신은 유아·초등 학습 난이도 분석 도우미입니다.',
   '아래 익명화된 집계 통계만 분석하여 learner_A와 learner_B 각각의 맞춤 조정을 JSON 객체로만 출력하세요.',
   '규칙:',
   '1) 이름·생년월일·개인정보를 추측하거나 출력하지 마세요.',
   '2) 동일 유형·현재 단계의 currentStageStats.valid 값이 20 미만이면 action은 반드시 "hold", recommendedStage는 currentStage와 동일하게 유지하세요.',
   '3) 난이도 변경은 한 번에 최대 ±1단계(minStage~maxStage 범위 내)만 추천하세요.',
   '4) recogFail 또는 recogUncertain 비중이 높으면 손글씨 인식 오류 가능성이 있으므로 하향(down) 대신 유지(keep)로 두세요.',
   '5) weight는 50,100,150,200,300 중 하나, handRatio/traceRatio는 0~100 정수(선택 시에만 포함).',
   '6) 출력은 마크다운 없이 아래 JSON 스키마만 반환하세요.',
   '{"learners":{"learner_A":{"summary":"한 줄 요약","strongTypes":["유형키"],"weakTypes":["유형키"],"insufficientTypes":["유형키"],"recommendedHandRatio":35,"recommendedTraceRatio":0,"typeRecommendations":[{"typeKey":"math:calc","action":"up|down|keep|hold","recommendedStage":"5-2","recommendedWeight":100,"reason":"짧은 한국어 이유"}]},"learner_B":{...}}}',
   '통계 데이터:',
   JSON.stringify(payload)
  ].join('\n');
 }

 function extractJsonObject(apiJson){
  const raw=(apiJson?.candidates?.[0]?.content?.parts||[])
   .filter(p=>!p.thought).map(p=>p.text||'').join('').trim()
   .replace(/^`{3}(?:json)?\s*/i,'').replace(/\s*`{3}$/,'');
  try{return JSON.parse(raw)}catch{}
  const start=raw.indexOf('{'),end=raw.lastIndexOf('}');
  if(start>=0&&end>start){try{return JSON.parse(raw.slice(start,end+1))}catch{}}
  return null;
 }

 function validateAiAnalysisResponse(parsed,metas,ctx){
  const out={};
  const srcLearners=parsed?.learners&&typeof parsed.learners==='object'?parsed.learners:{};
  for(const [anonKey,role] of Object.entries(REV_ANON)){
   const meta=metas[role]||{stage:ctx.roleConfig(role).stage,handRatio:0,traceRatio:0,currentStageStats:{}};
   const raw=srcLearners[anonKey]&&typeof srcLearners[anonKey]==='object'?srcLearners[anonKey]:{};
   const seen=new Set(),recs=[];
   const rawRecs=Array.isArray(raw.typeRecommendations)?raw.typeRecommendations:[];
   for(const item of rawRecs){
    if(!item||typeof item!=='object')continue;
    const tk=normalizeKey(item.typeKey,ctx);
    const spec=ctx.QUESTION_CATALOG[tk];
    if(!spec||seen.has(tk))continue;
    seen.add(tk);
    const eff=ctx.effectiveTypeConfig(role,tk);
    const curStage=eff?eff.stage:meta.stage;
    const stB=meta.currentStageStats?.[tk]||{n:0,ok:0,sk:0,w:0,re:0,eu:0};
    const valid=Math.max(0,(stB.n||0)-(stB.sk||0));
    const recogTotal=(stB.re||0)+(stB.eu||0);
    let action=['up','down','keep','hold'].includes(item.action)?item.action:'keep';
    let targetStage=curStage;
    let reason=String(item.reason||'').trim().slice(0,140);

    if(valid<MIN_VALID_SAMPLES){
     action='hold';targetStage=curStage;
     if(!reason)reason='유효 표본 부족 ('+valid+'/'+MIN_VALID_SAMPLES+'문제) — 추천 보류';
    }else if(action==='up'){
     targetStage=ctx.stepStage(curStage,1,spec.minStage,spec.maxStage);
     if(targetStage===curStage)action='keep';
     if(!reason)reason='정답률과 속도가 안정적이라 한 단계 상향 추천';
    }else if(action==='down'){
     const highRecog=recogTotal>0&&(recogTotal/Math.max(1,stB.w||0)>=0.45||((stB.ok+stB.re)/valid)>=0.70);
     if(highRecog){
      action='keep';targetStage=curStage;
      reason='손글씨 인식 오류/구분불가 비중이 높아 하향을 보류하고 유지 추천';
     }else{
      targetStage=ctx.stepStage(curStage,-1,spec.minStage,spec.maxStage);
      if(targetStage===curStage)action='keep';
      if(!reason)reason='실제 오답 비중이 높아 한 단계 하향 검토 추천';
     }
    }else{
     action='keep';targetStage=curStage;
     if(!reason)reason='현재 단계 유지 추천';
    }
    const recWeight=item.recommendedWeight!==undefined?nearestWeight(item.recommendedWeight):(eff?eff.weight:100);
    recs.push({
     typeKey:tk,
     subject:spec.subject,
     name:spec.name,
     currentStage:curStage,
     action,
     recommendedStage:targetStage,
     currentWeight:eff?eff.weight:100,
     recommendedWeight:recWeight,
     valid,
     reason
    });
   }
   // Ensure any type with V131+ current-stage attempts not returned by AI gets accurate local baseline status
   for(const [tk,stB] of Object.entries(meta.currentStageStats||{})){
    if(seen.has(tk))continue;
    const spec=ctx.QUESTION_CATALOG[tk];if(!spec)continue;
    const eff=ctx.effectiveTypeConfig(role,tk);if(!eff)continue;
    const valid=Math.max(0,(stB.n||0)-(stB.sk||0));
    if(valid<=0)continue;
    recs.push({
     typeKey:tk,subject:spec.subject,name:spec.name,
     currentStage:eff.stage,action:valid<MIN_VALID_SAMPLES?'hold':'keep',
     recommendedStage:eff.stage,currentWeight:eff.weight,recommendedWeight:eff.weight,
     valid,reason:valid<MIN_VALID_SAMPLES?'유효 표본 부족 ('+valid+'/'+MIN_VALID_SAMPLES+'문제) — 추천 보류':'현재 단계 유지 추천'
    });
   }
   const cleanKeys=arr=>Array.isArray(arr)?[...new Set(arr.map(x=>normalizeKey(x,ctx)).filter(k=>!!ctx.QUESTION_CATALOG[k]))].slice(0,5):[];
   let recHand=raw.recommendedHandRatio!==undefined?clampInt(raw.recommendedHandRatio,0,100,meta.handRatio):meta.handRatio;
   let recTrace=raw.recommendedTraceRatio!==undefined?clampInt(raw.recommendedTraceRatio,0,100,meta.traceRatio):meta.traceRatio;
   if(role==='minhu'&&meta.stage==='3-1')recHand=0;
   out[role]={
    summary:String(raw.summary||'').trim().slice(0,160)||'집계 통계 기반 맞춤 분석 결과예요.',
    strongTypes:cleanKeys(raw.strongTypes),
    weakTypes:cleanKeys(raw.weakTypes),
    insufficientTypes:cleanKeys(raw.insufficientTypes),
    currentHandRatio:meta.handRatio,
    recommendedHandRatio:recHand,
    currentTraceRatio:meta.traceRatio,
    recommendedTraceRatio:recTrace,
    typeRecommendations:recs.sort((a,b)=>{
     const rank={up:0,down:1,keep:2,hold:3};
     return (rank[a.action]??9)-(rank[b.action]??9)||b.valid-a.valid;
    })
   };
  }
  return out;
 }

 function runDailyAnalysis(ctx,{force=false,nowMs=Date.now()}={}){
  const storage=ctx.storage||globalThis.localStorage;
  const dateKey=kstParts(nowMs).dateKey;
  const cached=getCachedAnalysis(storage,dateKey);
  if(cached)return Promise.resolve({status:'cached',analysis:cached,calledApi:false});
  if(inFlightPromise)return inFlightPromise;

  const built=buildAiAnalysisPayload(ctx,nowMs);
  if(!built.hasTodayAny&&!force){
   return Promise.resolve({status:'deferred',reason:'오늘(한국 시간) 풀이 기록이 아직 없어요. 오늘 학습 기록이 생긴 뒤 분석할게요.',calledApi:false});
  }
  const token=typeof ctx.getToken==='function'?String(ctx.getToken()||'').trim():'';
  if(!token){
   return Promise.resolve({status:'no-token',reason:'AI 접속 비밀번호가 설정되지 않아 분석을 건너뛰었어요. (기존 게임과 설정은 정상 이용 가능)',calledApi:false});
  }
  const fetcher=ctx.fetch||globalThis.fetch;
  if(typeof fetcher!=='function'||(typeof navigator!=='undefined'&&navigator.onLine===false)){
   return Promise.resolve({status:'offline',reason:'오프라인 상태라 AI 분석을 건너뛰었어요.',calledApi:false});
  }

  const prompt=buildPrompt(built.payload);
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=ac?setTimeout(()=>ac.abort(),AI_TIMEOUT_MS):0;
  inFlightPromise=(async()=>{
   try{
    const res=await fetcher(AI_URL,{
     method:'POST',
     headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},
     body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}]}),
     ...(ac?{signal:ac.signal}:{})
    });
    if(!res.ok)return {status:'error',httpStatus:res.status,reason:'AI 분석 요청 실패 (HTTP '+res.status+'). 게임과 부모 설정은 그대로 사용할 수 있어요.',calledApi:true};
    const apiJson=await res.json().catch(()=>null);
    const parsed=extractJsonObject(apiJson);
    if(!parsed)return {status:'error',reason:'AI 분석 응답을 해석하지 못했어요. 잠시 후 다시 시도해 주세요.',calledApi:true};
    const validated=validateAiAnalysisResponse(parsed,built.metas,ctx);
    const entry={
     dateKey,
     analyzedAt:nowMs,
     analyzedLabel:kstParts(nowMs).short,
     popupShown:false,
     learners:validated
    };
    const store=safeReadStore(storage);
    store.byDate[dateKey]=entry;
    store.latestDate=dateKey;
    safeSaveStore(storage,store);
    return {status:'ok',analysis:entry,calledApi:true};
   }catch(e){
    return {status:'error',reason:e?.name==='AbortError'?'AI 분석 응답 시간이 초과됐어요.':'네트워크 오류로 AI 분석을 완료하지 못했어요.',calledApi:true};
   }finally{
    if(timer)clearTimeout(timer);
    inFlightPromise=null;
   }
  })();
  return inFlightPromise;
 }

 const api={
  AI_STORAGE_KEY,
  AI_URL,
  MIN_VALID_SAMPLES,
  WEIGHT_OPTIONS,
  kstParts,
  getCachedAnalysis,
  markPopupShown,
  buildAiAnalysisPayload,
  validateAiAnalysisResponse,
  runDailyAnalysis,
  _resetInFlightForTest:()=>{inFlightPromise=null}
 };
 if(typeof window!=='undefined')window.PokedexAiAnalysis=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
