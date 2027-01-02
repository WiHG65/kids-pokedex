# 도후·민후 포켓몬도감 — 코드 구조 및 아키텍처 가이드 (V134)

ChatGPT와 Antigravity를 번갈아 사용해도 중복 구현 없이 일관된 구조와 성능을 유지하기 위한 공통 아키텍처 문서입니다.
학습 문제 출제 기준은 [`CURRICULUM.md`](CURRICULUM.md), 개발·배포 원칙은 [`AGENTS.md`](AGENTS.md), 버전별 변경 이력은 [`HANDOFF.md`](HANDOFF.md)를 참고하세요.

---

## 1. 파일 및 모듈 지도

| 파일 | 역할 | 로딩 시점 |
|---|---|---|
| `index.html` | 기본 도감, 검색·음성, AI 질문, 카메라 스캔, 퀴즈, 손글씨·그림자 포획, 게임 메뉴, 전역 헬퍼(`get`, `catchImage`, `getDexToken`, `ko`, `types`, `attackChart` 등) | 초기 로드 |
| `raid.css` | 레이드·분리 패널·출전 카드·3마리 파티·비밀 전설의 방 포털·부모 설정(8영역 아코디언·미리보기)·AI 일일 분석 모달·V133 비전체화면 대응 반응형 스타일 | 초기 로드 (`?v=134`) |
| `raid.js` | 레이드 핵심 엔진 (`<script defer src="raid.js?v=135">`) | HTML 파싱 직후 지연 실행 |
| `js/ai-analysis.js` | Gemini AI 일일 맞춤 학습 분석 UMD 모듈 (`window.PokedexAiAnalysis` / Node `module.exports`) | **엄빠 설정 진입 시 동적 로드** (`?v=134`) |
| `mobile/prepare.mjs` | 수동 Android APK 빌드용 웹 자산 번들링 (`js/ai-analysis.js` 포함) | 수동 APK 빌드 시 |
| `cloud-backup/worker.js` | 기존 Cloudflare KV 백업/레이드 이벤트 및 D1 간편 로그인 API | 서버 (V134 무변경) |
| `cloud-backup/account-schema.sql` | D1 계정 테이블 스키마 | 서버 (V134 무변경) |
| `CURRICULUM.md` | 8영역·65유형·18단계(`3-1`~`8-3`)·민후 6단계 쓰기 사다리 공통 출제 기준 | 문서 |
| `ARCHITECTURE.md` | 본 문서 (모듈 지도, 전역 계약, 캐시·보호 정책, 재사용 점검표) | 문서 |
| `tests/v117.cjs` ~ `tests/v134.cjs` | Node 회귀·모의 DOM·Worker/KV 병합·V134 최적화 검증 (총 17개 스위트) | 테스트 |

### `raid.js` 내부 논리 구역
1. **버전·시간·교육과정 정의**: `APP_VERSION`, `kstParts`/`formatKstDateTime`, `CURRICULUM_STAGES`(18단계), `DEFAULT_CHILD_CONFIG`, `CHILD_BIRTH`, `recommendedAgeStage`.
2. **8영역 65유형 카탈로그 및 레거시 호환**: `SUBJECT_NAMES`(8영역), `QUESTION_CATALOG`(65유형), `LEGACY_TYPE_ALIASES`(`life:*` 무손실 매핑), `normalizeTypeKey`, `effectiveTypeConfig`.
3. **이벤트 저장소·메모이제이션 캐시·병합**: `eventsSnapshotFor`/`eventsFor`, `parsedEventCache`, `profileCache`, `roleConfigCache`, `raidBalanceCache`, `project()`(내부 `study.byTypeStage` 집계 포함), `merge()`, `addEvent()`.
4. **동기화 및 Cloudflare 절약 (V126)**: `readSyncMeta`/`saveSyncMeta`, `sync()`(15분×페이지수 풀링, 변경분만 `push`, 숨김 시 `pushOnly`, 429/503 지수 백오프).
5. **시각 단서·문제 생성 엔진·민후 6단계 쓰기 사다리**: `buildClockSvg`/`buildMeasureSvg`/`buildMathShapeSvg`/`buildArtSvg`, `question()`, `previewQuestion()`(실제 출제와 동일 로직), `freshQuestion()`(비중 선택, 8영역 비율 보정, 대소문자 정규화 중복 방지, `3-1` `directTrace`~`4-3` `wordWrite`).
6. **학습통계·승인 전용 추천·TTS**: `recordStudyAttempt`, `flushStudy`, `recommendTypeStage`(O(1) `byTypeStage` 조회), `studyExportData`/`studyCsv`, `raidQuestionSpeech`, `maybeAutoSpeak`, `say`.
7. **공용 태블릿 분리 패널·캐릭터·보물상자·비밀의 방**: `openCollection`/`buildCollectionBody`(단계 렌더링), `renderSplitPane`, `playSecretRoomEntrance`(10열쇠 포털), 거다이맥스 검증 로더.
8. **부모 설정·지연 아코디언·AI 분석 모달**: `loadAiAnalysisModule`, `buildAiAnalysisContext`, `buildAiBatchPatch`, `openAiAnalysisModal`(`root` 마운트), `triggerDailyAiAnalysis`, `renderSettings`(8영역 `.raidSubjectAccordion` 지연 생성, KST 마지막 플레이 시간 `lastPlayTimestamp`).
9. **전투·FX 정리·오프라인/하이브리드 손글씨·포획**: `fxTimers`/`scheduleFxTimer`/`clearFxArtifacts`, `floatHit`/`flyAttack`, `evaluateTrace`(관대한 따라 쓰기), `inkTemplates`(220개 상한), `handwritingPad`(O(1) 점/선분 증분 드로잉), `renderBattle`, `renderCapture`/`capture`.

---

## 2. 전역 계약 및 스크립트 로딩 순서

1. `index.html` 인라인 스타일/스크립트 실행
   - 제공 전역: `get`, `catchImage`, `getDexToken`, `ko`, `types`, `attackChart`, `CATCH_JAMO_INITIAL/VOWEL/FINAL`, `CATCH_BALLS`, `boostedCatchChance`, `catchAimSweep`, `catchAimAngle`, `getCatchCollection`, `getCatchItems`, `getCatchEvolutionChoices`, `getCatchEvolutionDepth`, `formLabel`, `openLegacyBackupSettings`, `load`.
2. `raid.js` (`defer` 적용)
   - HTML 파싱 직후 실행되며 `window.FamilyRaid` (`deviceMode`, `deviceKind`, `raidTitle`, `activeRole`, `parentMode`, `openSettings`, `open`, `openCollection`, `offerLegacy`, `collectionFor`, `itemsFor`, `keysFor`, `teamKeys`, `captureFor`, `spendFor`, `legacyCaught`, `legacyEvolved`, `project`, `validEvent`, `question`, `effectiveness`)를 등록하고 `#familyAccount` 클릭을 연결.
3. `js/ai-analysis.js` (지연 로드)
   - 엄빠 설정(`renderSettings`)을 열었을 때만 `loadAiAnalysisModule()`이 `<script async src="js/ai-analysis.js?v=135">`를 주입.
   - 제공 전역: `window.PokedexAiAnalysis` (`kstParts`, `getCachedAnalysis`, `markPopupShown`, `buildAiAnalysisPayload`, `validateAiAnalysisResponse`, `runDailyAnalysis`, `_resetInFlightForTest`).

---

## 3. 지연 로딩 및 캐싱 계층

| 계층 | 키 / 구조 | 용량 / 만료 | 무효화 조건 |
|---|---|---|---|
| 한국어 종명 CSV 인덱스 | `localStorage['dexKoreanIndexV1']` | 1025종, **7일** | 만료, 파싱 실패, `items.length < 1000` |
| PokéAPI JSON 응답 | `dexApiCache` + `dexApiInFlight` | **400개** FIFO, 동시 요청 병합 | 실패 응답은 미캐시, `.finally()`에서 in-flight 해제 |
| 레이드 이벤트 파싱 | `parsedEventCache` | **2,500개** | `localStorage` 원문 문자열 비교(`hit.raw === raw`) |
| 아이별 이벤트 스냅샷 | `eventsSnapshotFor(role)` | 역할별 1개 | `STORE` 및 `STORE:<role>:*` 원문 변경 감지(직접 수정 포함) |
| 프로필 / 통계 / 추천 | `profileCache[role]` (내부 `study.byTypeStage`) | 역할별 1개 | `snap.rev` 불일치 |
| 아이별 학습 설정 | `roleConfigCache[role]` | 역할별 1개 | `settingsRaw`, `snap.rev`, 또는 `recommendedAgeStage(role)`(생일 변경) 불일치 |
| 1인·2인 레이드 밸런스 | `raidBalanceCache` | 모드+역할 리비전 키, 별 등급별 별도 키 | `invalidateRoleCache()` 시 초기화 |
| 손글씨 벡터 템플릿 | `inkTemplateCache` | **220개** FIFO | 상한 초과 시 가장 오래된 키 제거 |
| 실패한 이미지 URL | `failedArtUrls` | 세션 메모리 | 공식 일러스트 ↔ 96×96 스프라이트 폴백 후 중복 재요청 차단 |
| 부모 설정 아코디언 | `.raidSubjectAccordion` | 펼칠 때만 DOM 생성 | `acc.open && acc.dataset.populated !== '1'` |
| 통합 포획 목록 | `buildCollectionBody` | 48종 이하 즉시 / 초과 시 36장 `DocumentFragment` + `rAF` | `session !== ticket || !list.isConnected` 시 중단 |
| 전투 FX 타이머/노드 | `fxTimers` + `clearFxArtifacts()` | 활성 연출만 | `close()`, `renderCapture()`, `renderFailure()` 호출 시 일괄 해제 |

---

## 4. Cloudflare KV & Gemini AI 보호 원칙

- **Cloudflare KV (`pokedex-backup.khg1077.workers.dev`)**
  - V126 정책 유지: 전체 자동 조회는 `15분 × 마지막 페이지 수` 이상 간격, 평소 변경 이벤트만 `push`, 앱 숨김/종료 시 `pushOnly`(keepalive), 429/503 시 15분→60분 지수 백오프.
  - 엄빠 페이지 **마지막 플레이 시간(KST)**은 기존 로컬·동기화된 이벤트(`study`, `win`, `train`, `route==='raid'`인 `caught`)와 `familyRaidStudyLogV1`만 읽으며 **추가 서버 요청 0회**.
  - AI 일일 학습 분석 및 설정 모달 조회도 추가 KV 요청을 만들지 않음.
- **Gemini AI (`pokedex-ai.khg1077.workers.dev`, 기존 `dexGeminiToken` 사용)**
  - **손글씨 보조 판독**(`recognizeInkWithAI`)과 **일일 학습 분석**(`js/ai-analysis.js`)은 요청 경로와 목적이 명확히 분리.
  - 일일 학습 분석은 **한국 시간(KST) 기준 하루 1회**, 도후(`learner_A`)·민후(`learner_B`)를 **단일 익명 요청**으로 전송(이름·생년월일·계정·인증 코드·원본 필기 이미지 미전송).
  - 당일 학습 기록이 없으면 API 호출을 보류(`deferred`), 동일 날짜 재접속·버튼 재오픈 시 로컬 캐시(`familyRaidAiAnalysisV1`) 재사용(추가 호출 0회), 동시 실행 중복 방지(`inFlight`), 오류 시 무한 재시도 금지 및 게임 정상 이용 보장.
  - **안전 가드**: 동일 유형·단계 유효 표본 20개 미만은 `hold`, 난이도 변동 `±1단계` 제한, 손글씨 인식 오류 비중 높음 시 하향 차단(`keep`), **부모 승인 버튼 클릭 전까지 실제 설정 자동 변경 금지**.

---

## 5. GitHub Pages 및 수동 Android APK 호환성

- 모든 웹 자산 버전은 5곳을 일치시킨다: `index.html`의 `data-layout-version="135"`, `raid.css?v=135`, `raid.js?v=135`, `raid.js`의 `APP_VERSION=135`, 동적 로드 `js/ai-analysis.js?v=135`.
- `js/` 아래 신규 스크립트를 추가할 때는 `mobile/prepare.mjs`의 번들 복사 목록에도 함께 추가한다.
- GitHub Pages는 `main` push 시 자동 배포(`pages-build-deployment`)되며, Android APK는 기존 수동 GitHub Actions 워크플로를 유지한다.

---

### V135 전투 난이도 계약

- `computeRaidBossStats(boss, mode, roles, modeBal)`: 보스 자체·별 등급·트레이너/팀 레벨·관리자 설정만으로 HP 및 기본 반격 공격력 결정, 출전 개체 정보 입력 금지. `raidBattleTiming`은 기존 아이별 반격 간격과 별 등급 조합. 전투 시작 시 `fixedBossStats` 고정. `baseHp/baseAttack`으로 재도전 시 중복 보정 금지.
- `raidStarBalance`: `{solo:{3:{bossHpScale:1.3}}, cooperative:{2:{counterScale:1.15}}}` 모드·별·필드 단위 LWW 병합. 기존 `raidBalance` 공통 설정과 결합, 상한/하한 검증. 비밀 방은 기존 공통 설정만 사용. 엄빠 저장은 아이별 기존 동기화 이벤트, 추가 자동 조회 없음.

## 6. 새 기능 추가 전 기존 모듈 재사용 점검 체크리스트

1. **문제 유형 추가**: `CURRICULUM.md`를 먼저 갱신하고, `QUESTION_CATALOG`에 데이터만 추가할 수 있는지 확인(새 전역 테이블·중복 생성기 금지).
2. **시각 단서**: 기존 `buildClockSvg`, `buildMeasureSvg`, `buildSizeOrderSvg`, `buildGridSvg`, `buildSpatialSvg`, `buildMathShapeSvg`, `buildArtSvg` 재사용 여부 확인.
3. **이미지 렌더링**: `art(m, {thumb: true})` 또는 `art(m, {lazy: false})` 재사용(`new Image()` 직접 생성 전 `failedArtUrls` 고려).
4. **저장·설정 조회**: `events()` 대신 단일 역할 조회 `eventsFor(role)` 사용, 변경 시 `setRoleConfig(role, patch)`로 단일 이벤트 배치 저장.
5. **AI·외부 요청**: 기존 `get()`(캐시+중복제거), `raidAiToken()`, `js/ai-analysis.js` 재사용. 상시 백그라운드 폴링이나 문제별 서버 전송 금지.
6. **타이머·이펙트·모달**: `scheduleFxTimer()`/`clearFxArtifacts()`에 등록해 `close()` 시 누수 방지. `.raidContent` 마지막 자식의 `↩ 돌아가기` 불변식(V133) 유지를 위해 오버레이 모달은 `root`에 마운트.
7. **CSS 추가**: `raid.css` 기존 클래스 및 `/* V133:` 이후 반응형/독립 스크롤 규칙을 먼저 확인하고, 불필요한 덮어쓰기 규칙이나 죽은 클래스를 남기지 않는다.
