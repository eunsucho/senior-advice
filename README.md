# 선배의 조언

성균관대 소프트웨어학과 학생이 짧은 검사로 자기 성향을 알아보고, 과목과 활동을 고른 뒤, 두 선배(현직자·대학원생)와 이야기하며 학기별 플랜을 만드는 모바일 웹 서비스이다.

- 주소: https://eunsucho.github.io/senior-advice/
- 화면: Vite + React + TypeScript, GitHub Pages
- 로그인·저장·AI: 팀 Supabase (Auth, Postgres, Edge Function). OpenAI API 키는 서버에서만 관리한다.

## 실행

```bash
npm install
npm run dev
npm test
node scripts/test-auth-sync.cjs   # 로그인·저장 흐름
```

`.env` 에 `VITE_SUPABASE_URL` 과 `VITE_SUPABASE_ANON_KEY`(공개용 키)를 넣으면 AI에 연결돼요. 없으면 데모 모드로 돌아가고 선배 답변은 예시로 나와요.

## AI가 하는 일과 코드가 하는 일

| 하는 일 | 누가 | 어디 |
| --- | --- | --- |
| 과목 후보와 두 선배의 학기 경로, 추천 이유 | AI | Edge Function `ai-select`, `ai-plan`, `ai-explain` |
| 빠진 기초필수 넣기, 하트·넘기기 반영, 선이수 순서 맞추기 | 코드 | `src/logic/aiPlan.ts` `finishPath` |
| 남은 졸업요건, 선이수, 2026-2 개설 자료 만들기 | 코드 | `src/lib/seniorFacts.ts` |
| 선배 채팅 답변 | AI | Edge Function `senior-chat` + 위 자료와 답하는 법(`GUIDE`) |

채팅에는 `seniorFacts.ts`의 학사 자료와 `GUIDE`, 서버의 `chat-core.ts` 및 공통 상담 정책이 함께 쓰입니다. 프런트 자료를 바꾸면 웹을, 서버 정책·RAG를 바꾸면 `senior-chat` 함수를 배포합니다. 팀 프로젝트에 배포된 함수가 다른 웹에서도 사용되는지 함께 확인합니다.

## 배포

`main`은 소스, `gh-pages`는 웹 빌드 결과입니다. PR 병합만으로 Supabase 함수나 웹이 배포되지는 않습니다.

### 서버

팀 프로젝트의 Edge Function 배포 권한으로 CLI에 로그인한 뒤, 검증한 최신 `main`에서 실행합니다. 아래 명령은 Supabase CLI 3.5.0 기준입니다.

```bash
npx --yes supabase@3.5.0 login
npx --yes supabase@3.5.0 functions list --remote=hpyjjdsvccxwgefklizj
npx --yes supabase@3.5.0 functions deploy ai-select ai-plan ai-explain senior-chat --remote=hpyjjdsvccxwgefklizj --use-api --no-verify-jwt --yes
```

네 함수는 모두 함수 내부에서 `auth.getUser`로 로그인 사용자를 검증합니다. 기존 서비스와 동일하게 게이트웨이의 `verify_jwt=false` 설정을 유지하며, 인증을 제거하지 않습니다. 기존 시크릿·DB·다른 함수는 변경하지 않습니다. 배포 전 소스는 별도 폴더에서 `functions download --use-api`로 백업할 수 있습니다.

### 웹

같은 소스 커밋에서 `.env.production.local`에 팀 프로젝트의 `VITE_SUPABASE_URL`, 공개용 `VITE_SUPABASE_ANON_KEY`를 설정합니다. 공개 publishable key도 이 변수에 사용할 수 있습니다. 서비스 역할 키나 비밀 키를 넣으면 안 됩니다. 이 파일은 Git에서 제외됩니다.

```bash
VITE_BASE=/senior-advice/ npm run build
# Windows Git Bash에서는 앞에 MSYS_NO_PATHCONV=1 추가
npx --yes gh-pages@6.3.0 -d dist --nojekyll
```

빌드가 성공한 뒤에만 게시합니다. 설정이 없으면 데모 모드로 빌드되므로 배포 전에 연결 설정을 확인합니다.

### 검증

- `npm test`, `npm run check:edge`, `node scripts/test-auth-sync.cjs`를 통과해야 합니다.
- `npm run preview:ai-inputs`로 선호 입력 전후 Stage 1·두 선배의 Stage 2·설명 생성의 실제 요청 형태를 점검합니다. 이 명령은 합성 데이터와 모의 응답을 사용하며 실제 모델 응답 품질 평가는 아닙니다.
- 현재 학기를 2-2로 입력하면 계획은 3-1부터 시작해야 합니다. 서버가 현재 학기를 반환하면 브라우저는 그 결과를 잘못된 계획으로 표시하지 않고 버전 불일치를 알립니다.
- 배포 후 함수 버전·인증 거절·CORS 응답 및 웹의 실제 번들 파일을 확인합니다. 운영 계정의 전체 추천 생성은 로그인한 사용자 세션으로 별도 확인합니다.

## 로그인 및 데이터 동기화 개선

### 문서의 목적

이 문서는 개발 과정에서 발생했던 로그인 및 상태 동기화 장애의 원인과 해결 과정을 기록한 문서이다.

DB 구조 및 마이그레이션 관리 방식은 [Supabase README](supabase/README.md)를 참고한다.

### 당시 장애 원인: DB 권한

당시에는 `supabase/migrations/20261203000000_grants.sql`을 실행하여 필요한 테이블 접근 권한을 부여했다.

RLS 정책이 존재하더라도 필요한 테이블 접근 권한이 없으면 저장에 실패할 수 있다. PostgreSQL 오류 코드 `42501`은 권한 부족을 의미한다.

아래 SQL은 현재 권한을 확인하기 위한 읽기 전용 쿼리이다.

확인용 (모두 true 여야 한다):

```sql
select has_table_privilege('authenticated', 'public.user_state', 'select') as state_read,
       has_table_privilege('authenticated', 'public.user_state', 'insert') as state_insert,
       has_table_privilege('authenticated', 'public.user_state', 'update') as state_update,
       has_table_privilege('authenticated', 'public.plans', 'insert') as plan_insert;
```

### 원인과 수정

| 증상 | 원인 | 수정 |
| --- | --- | --- |
| 비밀번호가 맞아도 로그인 실패 | `user_state` 를 못 읽으면 로그인까지 실패로 처리 | 로그인은 되고, 저장 문제는 화면 위에 따로 안내 |
| 새로 고치면 로그아웃되고 답이 사라짐 | 연결이 끊겨 세션을 못 받은 것을 로그아웃으로 처리 | 연결 실패와 로그아웃을 구분, 다시 연결되면 저장 |
| 세션 만료 시 저장 안 된 답이 사라짐 | 세션이 없으면 무조건 비움 | 같은 계정으로 들어오면 이어짐. 다른 계정에는 보이지 않음 |
| 다른 기기에서 한 내용이 옛 답으로 덮임 | 기기에 남은 답을 항상 우선 | 저장 시각과 미저장 여부로 판단 |
| 확정한 플랜이 저장되지 않아도 모름 | `plans` 저장 오류를 무시 | 오류를 안내하고 다시 보냄 |
| 저장이 실패하면 AI 추천도 멈춤 | 저장 성공을 AI 호출 조건으로 둠 | 저장은 최대 5초만 기다리고 AI 는 진행 |
| AI 호출이 401 로 끝남 | 만료된 토큰을 그대로 사용 | 토큰을 한 번 갱신하고 다시 호출 |
| 선배 준비 화면이 끝나지 않음 | 결과 화면이 먼저 시작한 추천을 이어받으면 완료 신호를 못 받음 | 저장된 추천 상태를 보고 넘어감 |
| 학교 계정 버튼이 항상 오류 | 서버에 Google 로그인이 꺼져 있음 | 켜져 있을 때만 버튼 표시 |
| 모든 로그인 오류가 비밀번호 오류로 나옴 | 오류 종류를 구분하지 않음 | 비밀번호·네트워크·중복 가입 등을 구분 |

### 검증 이력

```sh
node scripts/test-auth-sync.cjs
npm test
npm run build
```

가짜 서버로 로그인, 저장 거부 후 복구, 오프라인 새로 고침, 로그아웃 후 재로그인을 확인했다.
이 문서의 작성 당시에는 팀 Supabase의 실제 계정 검증을 수행하지 않았다.

## 참고

- 테스트 참가자는 `?p=P01` 을 붙인 주소로 들어오면 채팅과 추천 기록에 참가자 코드가 남아요.
- 비교과 활동 추천에는 실제 과거 공고를 기반으로 정리한 17개 프로그램과 활동 유형별 추천 정보를 활용한다. 과거 공고는 현재 모집 중인 공고를 의미하지 않는다.
- 교과목 개설 정보는 2026년 2학기 기준이다.

## 개발 및 유지보수 문서

| 문서 | 주요 내용 |
| --- | --- |
| [scripts/README.md](scripts/README.md) | 데이터 생성 및 검증 스크립트 |
| [scripts/data/README.md](scripts/data/README.md) | 데이터 출처 및 관리 방식 |
| [supabase/README.md](supabase/README.md) | DB 설계, 마이그레이션 및 데이터 통합 |
| [docs/prompt-development.md](docs/prompt-development.md) | AI 프롬프트 개발 및 검증 이력 |
