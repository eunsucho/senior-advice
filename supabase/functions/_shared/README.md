# Edge Functions 공통 모듈 구조 및 설계 근거

이 문서는 `supabase/functions/_shared/`의 추적 파일 **47개**를 대상으로 진행한 정적 코드리뷰 결과를 정리한다. 각 파일의 역할과 모듈 간 의존 관계, 핵심 설계 결정, 생성 데이터 관리 방법, 검증 범위와 남은 과제를 설명한다.

> **검토 범위:** GitHub `main` 브랜치의 소스코드를 읽어 역할과 연결 구조를 확인했다. 이번 검토 자체에서는 Edge Functions 배포, OpenAI API 실호출, 원격 Supabase 입출력, 브라우저 E2E 테스트를 수행하지 않았으며, 소스 코드의 실행 동작을 변경하지 않았다.

## 1. 디렉터리 구성 및 실행 흐름

`_shared/`는 여러 Edge Function이 재사용하는 공통 구현이다. HTTP 진입점, 입력 검증, AI 추천 파이프라인, 저장소, AI 공급자, 채팅·강의계획서 검색, 생성 데이터, 테스트 지원 코드가 분리되어 있다.

```text
HTTP 요청
  └─ serve.ts                 HTTP 메서드·인증, 의존성 준비
       └─ handler.ts          입력 검증·단계 분기·응답
            └─ pipeline.ts    select → plan(industry/grad) → explain(학기별)
                 ├─ adapter.ts / terms.ts / catalog.ts
                 ├─ rules.ts
                 ├─ ai/prepare.mjs / ai/context.mjs
                 ├─ ai/index.mjs
                 │    ├─ ai/request.mjs → prompts.generated.mjs / examples.generated.mjs
                 │    ├─ ai/contracts.mjs / ai/gate.mjs
                 │    └─ ai/activities.mjs
                 └─ store.ts (RunStore) → supabase-store.ts (PostgreSQL)

선배 상담
  └─ chat-core.ts             상담 문맥·요청 스키마·교체 제안 확인
       ├─ chat-policy.generated.ts / typeGuide.ts
       └─ syllabus-rag.ts     별도 검색 흐름에서 교과·분반 근거 구성
```

위 그림은 **모듈 책임 관계를 요약**한 것이며 실제 모든 런타임 호출 경로를 나타내는 호출 추적도는 아니다. `notices.ts`는 웹·Edge가 재사용하는 공통 안내 문구 모듈로, 위 추천 실행 경로에서 `pipeline.ts`가 직접 호출하는 단계는 아니다. `chat-core.ts`는 웹 채팅 요청을 위한 별도 코어이고, `ai/index.mjs`에도 독립적인 `chat()` 공급자 구현이 존재한다. 두 채팅 경로를 동일한 실행 경로로 혼동하지 않는다.

## 2. 파일별 역할 — 루트 27개

| 파일 | 역할 및 검토 사항 |
| --- | --- |
| `activity-chat.test.ts` | 비교과 상담 범위·모집 정보 표현·기존 교과 상담과의 호환성 확인용 테스트 |
| `adapter.test.ts` | 웹 검사 결과의 AI 입력 변환, 분야·장면 태그·과목 ID·학기 대응 테스트 |
| `adapter.ts` | 웹 v6 검사 결과를 AI `record`로 변환; 점수를 재판정하지 않고 웹 결과를 매핑 |
| `catalog.ts` | 웹 과목 slug와 AI `course_id`의 양방향 식별자 매핑 및 카탈로그 조회 |
| `chat-core.test.ts` | 채팅 요청·응답 구조, 상담 정책, 교체 후보 확인 및 오류 처리 테스트 |
| `chat-core.ts` | 선배 페르소나·학생 문맥·최근 대화·상담 정책을 조립하고 응답/교체 제안을 검증 |
| `chat-policy.generated.ts` | `chat-scope.txt` 정책을 런타임에서 사용하는 생성 상수; 직접 수정하지 않음 |
| `data.test.ts` | 웹·AI 76과목의 일관성, 매핑 유일성, DB 스냅샷·생성 파일과의 대응 검사 |
| `fake-openai.ts` | OpenAI Responses API 응답의 모의 구현; 오류·계약 위반 재현을 위한 테스트 전용 파일 |
| `handler.ts` | AI 추천 입력 정규화·검증, 실행 조회/단계 처리, 사용자 소유 실행 확인, 응답 구성 |
| `notices.ts` | 개설 불확실성 및 선수과목에 관한 웹·Edge 공통 안내 문구 |
| `pipeline.test.ts` | select/plan/explain 정상 흐름, 캐싱, 저장·재시도, 실패 기록, 후처리 및 소유권 검증 테스트 |
| `pipeline.ts` | 추천 단계 오케스트레이션, 입력 해시, 단계별 실행·저장·재사용, 화면용 결과 변환 |
| `recommendation-context.test.ts` | 이수/수강 중 과목과 학습 선호가 추천 요청 및 캐시에 반영되는지 테스트 |
| `rules.test.ts` | 웹과 Edge의 학기 배치 규칙, 제외·보정 사유, 졸업요건 안내와 관련된 테스트 |
| `rules.ts` | AI 후보 사전 필터링, 계획 사후 보정, 학기당 과목 상한, 졸업요건 참고 맥락 구성 |
| `serve.ts` | Deno HTTP 래퍼; OPTIONS/POST 처리, 사용자 인증, OpenAI 공급자·Supabase 저장소 주입 |
| `store.ts` | `RunStore` 인터페이스 및 테스트용 `MemoryStore`; run/step 데이터 계약 |
| `supabase-store.ts` | `RunStore`의 Supabase(PostgreSQL) 구현; run/step 조회·삽입·upsert |
| `syllabus-rag.test.ts` | 강의계획서 검색, 후속 질문 과목 식별, 분반 비교·자료 누락·조회 실패 처리 테스트 |
| `syllabus-rag.ts` | 과목/학수번호 추출, 검색 대상 선정, 분반별 균형 검색 결과 및 상담 근거 구성 |
| `takenPreference.test.ts` | 이수 교과의 학습 선호 검증, 입력 호환성, 해시·캐시 반영 테스트 |
| `takenPreference.ts` | `like`/`neutral`/`dislike` 선호를 실제 이수한 교과에 한정해 검증 |
| `terms.ts` | 현재 학기·계획 학기·다음 학기 시작 추천 기간 계산 |
| `testkit.ts` | 실제 웹 설문 판정 로직을 이용해 테스트용 `AiInput` 생성 |
| `typeGuide.ts` | 선배 상담 프롬프트에 넣는 유형·분야·직무·선명도 해설 |
| `types.ts` | 웹·AI 요청/결과, 학기, 진로 페르소나, 추천 오류 등 런타임 중립 공용 타입 |

## 3. 파일별 역할 — `ai/` 18개

| 파일 | 역할 및 검토 사항 |
| --- | --- |
| `ai/activities.mjs` | 비교과 활동 목록을 담은 자동 생성 모듈; 생성 스크립트로 갱신 |
| `ai/context.mjs` | 설문·학적·이수/수강 중 과목·선호·목표를 학생 근거(evidence) 맥락으로 변환 |
| `ai/contracts.mjs` | select/plan/explain/chat의 JSON Schema와 내용 검증 함수 |
| `ai/decision-examples.json` | 수작업 결정 예시 원본; 합성 사례 기반이며 평가 정답·성능 측정값이 아님 |
| `ai/examples.generated.mjs` | Few-shot 예시를 담은 자동 생성 모듈 |
| `ai/gate.mjs` | 한 실행 환경에서 동시 모델 요청 수를 2개로 제한하는 슬롯 관리 |
| `ai/index.d.mts` | JS 기반 AI Provider에 대한 TypeScript 선언 |
| `ai/index.mjs` | OpenAI Responses API 공급자, 단계별 요청·응답·계약 검증, 사용량 기록 |
| `ai/prepare.mjs` | AI 학생 맥락과 후보 과목 구성 및 계획 기간 검증 |
| `ai/prompts.generated.mjs` | 실행용 프롬프트 문자열을 담은 자동 생성 모듈 |
| `ai/prompts/chat-scope.txt` | 상담 가능 범위, 학교별 사실 근거, 범위 밖 질문 처리 정책 원본 |
| `ai/prompts/chat.txt` | 선배 상담 답변 및 명시적 교과 교체 제안 지침 |
| `ai/prompts/explain.txt` | 학기별 두 관점의 교과 추천 이유와 비교과 제안 지침 |
| `ai/prompts/plan-grad.txt` | 연구 질문·가정·검증 역량을 중시하는 대학원생 관점 계획 지침 |
| `ai/prompts/plan-industry.txt` | 구현·테스트·운영 및 결과물 역량을 중시하는 현직자 관점 계획 지침 |
| `ai/prompts/plan.txt` | 이전 공통 계획 프롬프트의 보관본; 현재 실행은 persona별 파일을 사용 |
| `ai/prompts/select.txt` | 두 관점에 공통으로 전달할 중립적 후보 과목 선별 지침 |
| `ai/request.mjs` | 생성된 프롬프트·예시·학생 입력·JSON Schema를 모델 요청으로 조립 |

## 4. 파일별 역할 — `data/` 2개

| 파일 | 역할 및 검토 사항 |
| --- | --- |
| `data/ai-data.generated.ts` | 웹·AI 카탈로그, 과목 ID 매핑, 설문 정의·관심 태그 등 생성 데이터 |
| `data/graduation.generated.ts` | 학번별 졸업요건 참고 데이터 및 조회 함수; Supabase 원본을 가져온 시점에 주의 |

**집계:** 루트 27개 + `ai/` 18개 + `data/` 2개 = **47개**.

## 5. 추천 실행 설계

### 5.1 HTTP 경계 및 사용자 식별

`serve.ts`가 HTTP 요청 메서드와 CORS를 처리하고, 사용자 토큰을 검증한 뒤 `SupabaseStore`와 AI Provider를 생성한다. `handler.ts`는 입력 필드를 검증하고 `select` 단계에서 실행을 생성/재사용하며, `plan`과 `explain` 단계에서는 기존 실행을 조회한다.

운영 저장소는 서비스 역할 클라이언트를 사용하므로, `handler.ts`가 `run.user_id`와 검증된 사용자 ID의 일치를 명시적으로 확인한다. 이는 코드 상의 **역할 분리 설명**이며, 모든 인증 시나리오를 실제 배포 환경에서 검증했다는 뜻은 아니다.

### 5.2 단계별 추천 처리

1. **Select:** 웹 검사 결과를 AI 형식으로 변환하고, 이수·수강 중 과목을 제외한 후보 풀에서 중립적 관련 교과를 선별한다.
2. **Plan (industry/grad):** 같은 후보 풀을 현직자/대학원생 관점에서 각각 학기별로 배치한다. 두 결과가 반드시 달라야 하는 규칙은 없다.
3. **Explain:** 두 계획에서 선택된 과목에 대해 `why_course`, `why_you`, `why_now` 등의 설명과 비교과를 학기별로 생성한다.

`pipeline.ts`는 단계 실행을 `RunStore`에 기록한다. 동일 입력은 입력 해시를 이용해 기존 실행을 찾을 수 있고, 정상 완료된 단계는 캐시를 반환한다. 실패 시 성공 결과를 임의로 생성하지 않고 실패 상태와 오류 정보를 저장한다. 이전 단계가 완료되지 않았다면 후속 단계를 진행하지 않도록 확인한다.

### 5.3 규칙 엔진과 모델 응답의 관계

프롬프트의 지침과 코드의 강제 검증은 서로 다른 층위다.

- `ai/contracts.mjs`는 허용되는 과목 ID·학기·응답 수량·근거 형식 등을 검사한다.
- `rules.ts`는 실제 웹 카탈로그 기준으로 후보를 거르고, AI 계획의 권장 학기보다 이른 배치·이미 이수한 과목·제외 과목·학기당 수량 초과 등을 사후 보정한다.
- `MAX_COURSES_PER_SEMESTER`의 현재 코드 값은 **3**이다. 모델 요청의 JSON 형식에서 학기당 0~4개를 허용한다는 설명과 실제 최종 배치 상한 3개를 구분한다.
- `graduationContext()`는 졸업요건을 참고 정보로 제공하며, 졸업 충족 여부를 확정하지 않는다.

## 6. 선배 상담과 강의계획서 검색

`chat-core.ts`는 웹 채팅용 모델 요청 형식, 학생의 유형·계획·대화 이력, 상담 범위 정책을 조립한다. `chat-policy.generated.ts`와 `typeGuide.ts`를 이용하며, 호출 측에서 `syllabus-rag.ts`로 검색한 강의계획서 맥락을 `buildChatRequest()`의 `syllabus` 옵션으로 전달하면 프롬프트에 포함한다. `chat-core.ts`가 검색 자체를 실행하는 것은 아니다.

`syllabus-rag.ts`는 질문의 명시적 학수번호·과목명, 선택된 계획 항목, 최근 사용자 질문으로 검색 대상을 정한다. 분반 비교는 학기·분반·교수의 구조화된 조회 자료를 우선하고, 일반 교과 질문에서는 벡터 검색 결과를 사용한다. 검색 결과가 없거나 조회가 실패한 상황을 구분하고, 확인하지 못한 학교별 사실을 추측하지 않도록 프롬프트에 안내한다. 검색 실패가 소프트웨어 일반 개념·진로 상담 전체의 거절로 이어지지는 않도록 한다.

채팅의 `proposal`은 **변경 제안**이다. `resolveProposal()`은 제안한 출발 항목과 대체 후보가 실제 허용 목록에 있는지 확인하며, 이 함수 자체가 저장된 계획을 수정하지 않는다.

한편 `ai/index.mjs`에도 별도 `chat()` 메서드가 있으므로, 유지보수 시 호출하는 Edge Function의 실제 경로를 확인해야 한다. `chat-core.ts`의 `from_key` 형식과 AI Provider의 `from_id` 기반 계약을 동일하게 취급하지 않는다.

## 7. 생성 파일과 원본 관리

다음 파일은 소스 상단에 자동 생성 파일이라고 명시되어 있다.

- `ai/activities.mjs`
- `ai/examples.generated.mjs`
- `ai/prompts.generated.mjs`
- `chat-policy.generated.ts`
- `data/ai-data.generated.ts`
- `data/graduation.generated.ts`

생성 결과는 직접 수정하지 않고 `scripts/build-ai-data.mjs`를 중심으로 원본·생성 스크립트에서 변경 사항을 관리한다. 프롬프트 원본은 `ai/prompts/*.txt`, 결정 예시 원본은 `ai/decision-examples.json`이다. `ai/prompts/plan.txt`는 보관용이며 현재 계획 요청은 `plan-industry.txt`, `plan-grad.txt`를 사용한다.

`data/graduation.generated.ts`에는 Supabase 졸업요건 원본을 가져온 기준 시점이 주석으로 기록되어 있다. 따라서 이 파일을 최신 학칙의 자동 실시간 반영 자료로 설명하지 않는다. 파일의 사용 목적 및 데이터 출처와 최신성은 분리해서 안내한다.

## 8. 테스트 구조 및 검토 한계

테스트는 `Vitest` 기반 `*.test.ts` 파일과 `testkit.ts`, `fake-openai.ts`, `MemoryStore`를 조합한다. 코드에 정의된 주요 검증 의도는 다음과 같다.

- 웹·AI 과목 식별자 및 76개 카탈로그 데이터의 일관성
- 학기 계산과 추천 배치 규칙의 웹·Edge 간 대응
- `taken`, `taking`, `takenPreference`, 졸업요건 완료 입력의 처리
- 추천 단계의 순서, 성공 캐시, 실패 기록, 단계별 재시도
- AI 결과의 후보 ID·근거·학기·중복·출력 개수 검증
- 선배 상담 정책, 교과 교체 제안, 강의계획서 조회 및 분반 비교

**이 문서는 테스트가 존재한다는 사실과 테스트 코드의 검증 의도를 기술한다.** 이번 정적 코드리뷰 과정에서 테스트 명령을 직접 실행하여 통과 결과를 수집하지 않았다. 실제 모델 품질, 외부 서비스 가용성, 운영 DB의 데이터 상태나 배포 동작은 별도 검증 대상이다.

## 9. 유지보수 시 주의사항과 후속 과제

1. `RunStore` 인터페이스, 사용자 소유권 확인, AI 출력 계약 및 화면용 결과 변환 구조를 함께 이해한 뒤 수정한다.
2. 웹과 Edge에서 학기·교과 규칙이 중복 구현되어 있으므로, 정책 변경 시 관련 테스트와 양쪽 구현의 일치 여부를 함께 확인한다.
3. 웹 slug ↔ AI ID 변환 계층은 기존 저장 데이터와의 호환성이 연결되어 있어, 단순 삭제보다 데이터 전환 계획이 선행되어야 한다.
4. 프롬프트 정책과 코드 검증을 구분하고, 자동 생성 파일은 원본·생성 절차를 통해 변경한다.
5. 실제 강의 개설, 졸업요건, 비교과 모집 일정은 현재 자료의 기준 시점을 확인해 사용자에게 확정 사실로 오인되지 않도록 한다.
6. 채팅 경로별 교체 제안 스키마가 다르므로, 두 구현의 인터페이스를 동일하다고 가정하지 않는다.
7. 필요 시 별도 작업에서 실제 Edge 배포, API 요청, 저장소 연동 및 브라우저 전체 흐름을 검증한다.

---

**검토 결과:** `supabase/functions/_shared/`의 **47개 파일 정적 검토 완료**. 기존 코드 변경이나 리팩터링 없이 역할·설계 근거·연결 구조를 문서화하였다.

