# 선배의 조언

성균관대 소프트웨어학과 학생이 짧은 검사로 자기 성향을 알아보고, 과목과 활동을 고른 뒤, 두 선배(현직자·대학원생)와 이야기하며 학기별 플랜을 만드는 모바일 웹이에요.

- 주소: https://eunsucho.github.io/senior-advice/
- 화면: Vite + React + TypeScript, GitHub Pages
- 로그인·저장·AI: 팀 Supabase (Auth, Postgres, Edge Function). OpenAI 키는 서버에만 있어요.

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

채팅 답변을 고치고 싶으면 `seniorFacts.ts` 의 `GUIDE` 를 바꾸고 화면만 다시 배포하면 돼요. 서버 함수는 이전 버전(kingozeta-web)과 같이 쓰고 있어서 이 저장소에서 바꾸지 않았어요.

## 배포

```bash
VITE_BASE=/senior-advice/ npm run build   # Git Bash 에서는 앞에 MSYS_NO_PATHCONV=1
```

`dist/` 를 `gh-pages` 브랜치에 올려요.

## 참고

- 테스트 참가자는 `?p=P01` 을 붙인 주소로 들어오면 채팅과 추천 기록에 참가자 코드가 남아요.
- 비교과 활동은 아직 예시 데이터예요.
- 개설 정보는 2026년 2학기 기준이에요.
