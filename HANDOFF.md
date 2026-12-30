# 도후·민후 포켓몬도감 개발 인수인계

## 현재 버전: V117 (2026-12-30)

- GitHub: `WiHG65/kids-pokedex`, main
- 웹: https://wihg65.github.io/kids-pokedex/
- 기존 Cloudflare Worker: `pokedex-backup.khg1077.workers.dev`
- APK: 기존 수동 GitHub Actions 빌드 유지. 별도 APK를 자동 빌드하거나 배포하지 않는다.
- 사용자 목표: 도후(상급 학습), 민후(기초 학습)의 개인 포획과 대형 가로 태블릿 2인 협동 레이드. 스마트폰 기본 도감 및 기존 게임도 유지. 현재 가족용 프로젝트이며 기존 게임의 이미지 사용 권한은 별도로 확인해야 한다.

## 파일 구조

| 파일 | 역할 |
|---|---|
| index.html | 도감, AI/카메라, 퀴즈, 기존 손글씨·그림자 포획, 게임 메뉴, 버전 |
| raid.js | 아이별 이벤트 로그, 통합 포획, 성장/진화, 레이드 보스·전투·포획, 학습, 계정 및 동기화 |
| raid.css | 레이드/로그인 및 반응형 레이아웃 |
| cloud-backup/worker.js | 기존 KV 백업/레이드 이벤트 및 V117 D1 간편 로그인 API |
| cloud-backup/account-schema.sql | 로그인 D1 테이블 초기화 |
| tests/v117.cjs | Node 24+ SQLite 및 KV 모의 테스트 |
| AGENTS.md | 업데이트마다 이 문서를 갱신하는 개발 지침 |

## V117 변경 사항

- 정답 글자/숫자가 보스에게 날아가며 속성 색상·아이콘, 공격 기술명, 출전 몬스터 돌진, 명중 표시 및 피해 숫자를 표시. 피해는 약 620ms의 이동 이후 반영.
- 보스 반격도 각각의 몬스터에게 투사체를 발사하고 명중 시 각 체력을 감소. 저체력 경고. 보스 HP가 0이 되면 반격 중단, 남은 협동 정답 완료 후 포획.
- 레이드 학습에 기존 키보드 방식과 오프라인 손글씨 문제 혼합. 도후 한글 단어 전체(칸별), 민후 빈 자모, 수학 숫자 및 영어 빈 글자. 브라우저 캔버스의 모양과 글꼴 템플릿을 비교하는 휴리스틱이며 AI 서버 호출 없음. 판독이 불확실하면 인식 결과 표시/재입력/넘기기. 기존 이름 쓰고 잡기 게임의 AI 판독은 그대로 유지.
- 메인 로그인 버튼: 개인/공용 모드 선택, 개인 기기는 선택 프로필의 게임·목록으로 연결; 공용은 개인용 게임 메뉴 숨김, 도감·통합 목록·협동 레이드 유지.
- 신규 계정은 원래 기기에서 영문/숫자 아이디와 6자리 코드로 한 번 등록. 다른 기기에서 동일 아이디·코드로 로그인하면 기존 긴 연결 키를 자동 복원. 개인 및 공용 모드 모두 사용.
- 자동 동기화: 앱 실행, 포획·진화·강화·경험치 등 이벤트 저장 시, 화면 재활성화/재연결, 열린 화면에서 60초마다. 동일 이벤트 ID 병합, 기존 로컬 원본 보존. 로그인 성공 시 기존 연결 키가 다른 경우 사용자에게 병합 확인.
- Cloudflare 로그인에 D1의 계정 유일성 및 15분 구간별 시도 제한, 서버 비밀값 기반 PIN 검증, AES-GCM 연결 키 암호화 적용. PIN/서버 비밀값을 소스에 저장하지 않음. 6자리 PIN만으로 KV 키를 생성하지 않음.
- 기존 `/v1/save`, `/v1/load`, `/v2/raid/push`, `/v2/raid/pull` 및 KV 데이터 그대로 유지. 신규 로그인만 `/v3/account/register`, `/v3/account/login` 사용.

## 배포 현황 및 설정 (중요)

GitHub 웹 소스와 Worker 소스는 함께 갱신한다. **Cloudflare 실제 Worker는 자동 배포하지 않는다.** 기존 연결된 기기들은 기존 API로 양방향 동기화 가능. 신규 아이디/PIN 로그인은 아래 설정과 Worker 재배포를 해야 작동한다.

1. 기존 Cloudflare Worker의 `BACKUPS` KV binding 및 namespace `family-dex-backups`를 그대로 둔다. 삭제/교체 금지.
2. Storage & databases → D1 SQL Database에서 로그인 전용 DB (예: `family-dex-accounts`)를 만든다.
3. D1 콘솔에서 `cloud-backup/account-schema.sql`을 실행한다.
4. 기존 Worker → Bindings → Add binding → D1 Database → 변수 이름 `ACCOUNT_DB`로 새 D1 DB 연결.
5. 기존 Worker Settings → Variables and Secrets에 Secret 유형 `ACCOUNT_SECRET` 추가. 암호 관리자에서 무작위 32자 이상(권장 48자 이상) 값을 생성한다. 채팅/저장소에 공유하지 않고 안전하게 보관한다. **설정 후 임의 변경 금지** (기존 로그인 정보 복호화에 필요).
6. Worker의 코드만 `cloud-backup/worker.js` 최신 버전으로 교체하고 Deploy. 기존 Worker URL, KV binding은 유지한다.
7. 기존 포획 기록이 있는 도후/민후 개인 기기부터 각각 로그인 버튼 → 개인 기기 및 본인 선택 → 아이디/6자리 코드 → 처음 등록. 큰 태블릿에서 공용 모드 → 각각 같은 아이디·코드로 로그인. 기존 연결 키가 있으면 그대로 사용한다.
8. 각 기기에서 보유 수를 확인하고, 한 기기에서 포획 후 다른 기기에서 약 1분 이후 확인. Cloudflare KV는 지역 간 반영에 지연이 있을 수 있으며 브라우저 종료 상태에서는 자동 실행되지 않는다. 앱을 다시 열면 동기화한다.

D1 가이드: https://developers.cloudflare.com/d1/best-practices/remote-development/
기존 긴 코드 및 6자리 기기 승인 방식은 복구 항목에 남겨 두었다. 개인 기기에서 기존 공용 기록을 가져올 때 원본은 삭제하지 않는다. 동일 아이디 변경/다른 아이 계정 연결은 보호를 위해 제한된다.

## 저장 및 동기화 불변 조건

- localStorage `familyRaidEventsV1` 및 `familyRaidEventsV1:<role>:<eventId>`와 `familyRaidSettingsV1` 유지.
- `project`는 import, itemImport, caught, itemSpend, win, train, evolve, raidEvolve, upgrade를 시간 및 이벤트 ID 기준으로 투영. 중복 이벤트 ID는 한 번만 처리. 기존 import 스냅샷은 경로별 최대값으로 병합, 포획 경로 표시 유지.
- 코드에서 SHA-256으로 KV lookup 및 AES-GCM 암호화 키를 독립 도출. 기존 12/20자리 코드가 계정의 실질 연결키이다.
- Worker KV 레이드 데이터 `raid:v1:<lookup>:<eventId>`, 기존 백업 `backup:<lookup>`. D1은 계정 매핑과 로그인의 시도 제한만 담당.
- 여러 기기의 포획·진화·훈련 기록은 동일 ID를 공유해 재전송을 중복 저장하지 않음. 오프라인은 로컬 보존. 각 포켓몬의 중복 개체는 종 단위 레벨을 공유하고 진화 시 경험치 승계.
- PIN은 부모가 관리. 계정 아이디도 가족 전용으로 고유하게 지정. 공개 서비스용으로 확대할 때 OTP·계정 복구·세션 폐기·추가 방어 등의 인증 설계 재검토 필요. 현재 PIN 변경/로그아웃을 통한 다른 가족 계정 전환은 구현하지 않음.

## 테스트 및 남은 검증

- `node --check raid.js`, Worker JS 문법 및 index inline script 파싱 확인.
- `node tests/v117.cjs`: Node 24 내장 SQLite로 계정 등록/정확한 로그인/오류/시도 제한, 기존 KV 백업, 두 기기 양방향 암호화 이벤트 동기화, 중복 포획 방지, 아이별 분리, 레벨업, 한글 조합, 학습 모드, 명중 시점 및 HP 0 협동 로직 확인.
- 실제 대형 태블릿/S22/S26, 멀티터치 및 실제 아이 손글씨 판독률은 아직 미검증. 디바이스에서 글씨 인식 오답이 나오면 판독 결과를 확인하고 샘플로 보정할 것. 글꼴 기반 판독은 필기체 인식 모델보다 제한적이다.
- 본 작업 환경 Chromium 실행 파일이 없어 화면 렌더 테스트 못 함. 실제 Cloudflare D1 및 Worker 배포 후 동기화 검증 필수. APK 수동 빌드는 미실행.
- 기능 업데이트마다 문서 상단 현재 버전, 변경 내역, 테스트/배포 상태 갱신.

## 이전 주요 버전 V116

도전 가능한 보스 3마리, 일반/강력/최상급/전설/환상 성장 구간, 두 아이의 낮은 프로필 레벨 기준 해금, 개별 종 경험치 및 레벨, 타입 상성, 차등 체력과 반격, 한글·영어 단어 확대 및 반복 방지, 도후 QWERTY, 전체화면 및 HP 0 마무리. 기존 도감, AI, 카메라, 퀴즈 및 수동 APK 유지.
