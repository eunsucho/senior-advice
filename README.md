# 선배의 조언

성균관대 소프트웨어학과 학생이 짧은 검사로 자기 성향을 알아보고, 과목과 활동을 고른 뒤, 두 선배(현직자·대학원생)와 이야기하며 학기별 플랜을 만드는 모바일 웹이에요.

- 주소: https://eunsucho.github.io/senior-advice/
- 화면: Vite + React + TypeScript, GitHub Pages
- 로그인·저장·AI: 팀 Supabase (Auth, Postgres, Edge Function). OpenAI 키는 서버에만 있어요.

## 실행

```bash
npm ci
npm run dev
```

`.env` 에 `VITE_SUPABASE_URL` 과 `VITE_SUPABASE_ANON_KEY`(공개용 키)를 넣으면 팀 Supabase에 연결돼요. AI 추천·채팅은 서버에 배포된 Edge Function과 서버의 API 키를 사용해요. 설정이 없으면 데모 모드로 돌아가고 선배 답변은 예시로 나와요. `service_role` 키와 OpenAI 키는 웹 환경변수에 넣지 않습니다.

## 백엔드

- 인증은 Supabase Auth를 사용해요. `src/lib/supabase.ts`에서 세션과 토큰 갱신, 계정별 저장·복원을 처리합니다. Edge Function은 요청의 사용자 토큰을 `auth.getUser`로 검증합니다.
- 설문 결과, 이수 이력, 마음함 등의 상태는 `user_state.state`(JSONB), 저장한 학기 플랜은 `plans`에 보관해요. 두 표는 RLS(Row Level Security)로 사용자 본인의 데이터만 읽고 쓸 수 있도록 제한합니다.
- 이수 교과목 선호도는 `user_state.state.takenPreference`에 저장하고, 추천 API에서 이수 완료 교과목의 ID와 선호도 값을 검증합니다. 기존 마음함과는 별개예요. 자세한 규격은 [Taken Preference API](docs/taken-preference-api.md)를 참고하세요.
- 강의계획서는 정형 데이터(`syllabi`)와 의미 검색용 조각(`syllabus_chunks`)으로 관리해요. [강의계획서 DB](docs/강의계획서_DB.md)에 표와 검색 함수의 구조가 정리되어 있습니다.

## 학사 데이터 갱신

교과목·선수과목·졸업요건 요약·비교과 분류 및 프로그램 데이터의 기준은 Supabase입니다. 웹과 AI는 추천용 카탈로그를 만들 때 이 데이터를 사용해요.

팀 Supabase의 데이터가 바뀌면 `.env`에 위 공개용 연결 정보를 설정하고, `--env-file`을 지원하는 Node.js 환경에서 실행합니다.

```bash
npm run data:refresh
```

`pull:data` → `build:catalog` → `build:ai-data` 순서로 실행돼요. 공개 학사 데이터 5개 표(`courses`, `course_prerequisites`, `graduation_summary`, `activity_categories`, `activity_programs`)를 `scripts/data/supabase_*.json`으로 받아 웹 카탈로그와 AI용 생성 데이터를 갱신합니다. 이 명령은 홈페이지 크롤링이나 운영 DB 변경을 수행하지 않습니다. 결과와 변경 내용을 검토하고 검증한 뒤 반영합니다.

## 검증

```bash
npm test                         # 회귀 테스트
npm run check:edge               # Edge Function 타입 검사
npm run build                    # 웹 타입 검사·빌드
node scripts/test-auth-sync.cjs  # 모의 Supabase 로그인·저장·복원
npm run preview:ai-inputs        # 합성 입력 및 모의 AI 응답으로 요청 형태 점검
```

모의 테스트는 실제 운영 DB와 모델을 사용한 전체 서비스 검증과 구분합니다.

## AI가 하는 일과 코드가 하는 일

| 하는 일 | 누가 | 어디 |
| --- | --- | --- |
| 과목 후보와 두 선배의 학기 경로, 추천 이유 | AI | Edge Function `ai-select`, `ai-plan`, `ai-explain` |
| 빠진 기초필수 넣기, 하트·넘기기 반영, 선이수 순서 맞추기 | 코드 | `src/logic/aiPlan.ts` `finishPath` |
| 남은 졸업요건, 선이수, 2026-2 개설 자료 만들기 | 코드 | `src/lib/seniorFacts.ts` |
| 선배 채팅 답변 | AI | Edge Function `senior-chat` + 위 자료와 답하는 법(`GUIDE`) |

채팅에는 `seniorFacts.ts`의 학사 자료와 `GUIDE`, 서버의 `chat-core.ts` 및 공통 상담 정책이 함께 쓰입니다. 프런트 자료를 바꾸면 웹을, 서버 정책·RAG를 바꾸면 `senior-chat` 함수를 배포합니다. 팀 프로젝트에 배포된 함수가 다른 웹에서도 사용되는지 함께 확인합니다.

## 배포

```bash
VITE_BASE=/senior-advice/ npm run build   # Git Bash 에서는 앞에 MSYS_NO_PATHCONV=1
```

`dist/` 를 `gh-pages` 브랜치에 올려요.

추천·프롬프트 변경은 `main` 병합과 별도로 Edge Function 배포가 필요합니다. 서버 배포가 끝난 뒤 같은 `main` 커밋으로 웹을 빌드·배포합니다. 절차와 검증 범위는 [배포 안내](docs/deployment.md)를 참고하세요.

## 참고

- 테스트 참가자는 `?p=P01` 을 붙인 주소로 들어오면 채팅과 추천 기록에 참가자 코드가 남아요.
- 비교과 활동은 아직 예시 데이터예요.
- 개설 정보는 2026년 2학기 기준이에요.
