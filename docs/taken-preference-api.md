# Taken Preference API 계약 (takenPreference)

기준: `eunsucho/senior-advice` main `063e0626a575362a53f8c321f9ee923e16f4ea07`.

## 데이터

`user_state.state.takenPreference`와 `ai-select`의 `body.input.takenPreference`는 같은 JSON 객체를 사용한다.

```json
{
  "taken": ["ds", "algo", "arch"],
  "takenPreference": { "ds": "like", "algo": "dislike" }
}
```

- 키는 웹 카탈로그의 교과 ID(slug). `taken`에 있고 실제 교과인 ID만 허용. 졸업요건 표시 ID는 제외.
- 값: `like`(좋아요), `neutral`(보통), `dislike`(별로예요). 키 없음은 미입력. `null`이나 `pass`는 이 계약에 포함하지 않는다.
- 기존 상태에 필드가 없으면 `{}`. `taken` 변경으로 이수 목록에서 과목이 빠지면 해당 takenPreference 키도 제거한다.
- 이수 여부, 신규 학습 선호, 기존 `courseReact`(추천 결과 반응)는 별개다. 선호를 변경해도 이수 여부는 변경하지 않는다.

## 백엔드 (규성)

기존 `user_state` 전체 JSONB snapshot 및 기존 사용자 소유권 정책을 재사용한다. 새 테이블/RPC/마이그레이션 없음. `AppState.takenPreference`와 기본 빈 객체를 추가했으므로 UI에서 `setState`로 기록하면 기존 snapshot 저장 경로가 포함한다. 기존 `flushUserState()`로 저장 성공을 확인할 수 있다. 단, 이 패치는 UI를 만들거나 기존 JSONB 전체 저장 API에 DB 레벨 검증을 추가하지 않는다. API의 엄격한 검증은 추천 요청 `parseInput()`에서 시행한다.

`ai-select`는 기존 `body.input`에 선택적 `takenPreference`를 수신한다. 허용되지 않은 형태/값/ID는 `400 BAD_REQUEST`. 기존 `startRun`은 검증된 입력 전체를 `recommendation_runs.input`에 저장하고, `ai-plan`/`ai-explain`은 동일 실행 기록을 사용한다. 서버 해시에 선호를 포함하여 변경 시 기존 실행의 부적절한 재사용을 막는다. 빈 객체와 생략은 기존 무선호 해시와 동일하다.

## 은수님: UI 및 저장 연결 (후속)

- 이수 교과 입력 화면에 3단계 선호 + 미입력(취소) 제공. 입력할 때 `setState`로 `takenPreference`를 갱신하며 기존 `taken`은 유지한다. 이수 목록과 선호를 함께 변경할 때 삭제된 교과의 키를 정리한다.
- 예전 데이터는 `s.takenPreference ?? {}`로 읽는다. 계정 저장은 기존 `flushUserState` 흐름 사용. `courseReact`, 마음함, 기존 로드맵 보정은 유지한다.

## 지원님: 추천 입력 및 AI 연결 (후속)

- `src/lib/aiPlan.ts`의 `buildAiInput`에서 `takenPreference: s.takenPreference ?? {}` 전달. 타입에도 필드를 추가. `keyOf`에 정렬한 takenPreference 항목을 포함(브라우저 캐시 및 진행 중 입력 변경 검증). 이 두 수정은 본 백엔드 패치에 포함되지 않는다.
- `supabase/functions/_shared/adapter.ts`의 `slugToAi` 매핑 및 AI context/prompt를 활용해 선호를 모델 요청(select/plan/explain)에 연결한다. 이수 자체를 선호로 추론하지 않고, 비선호를 필수 과목의 무조건 제외 근거로 삼지 않는다. 미입력과 보통을 구분한다. AI 입력 계약·프롬프트 변경에 맞춰 캐시 버전 갱신 여부를 결정한다. 특히 백엔드만 먼저 배포하여 선호가 포함된 요청을 만들었다면 AI 연결 배포 때 서버와 브라우저 캐시를 무효화해야 한다.
- 이미 생성된 로드맵은 기존 `courseReact`와 `refreshLikes()`로 보정. 완전히 새로운 AI 요청을 생성할 때에는 저장된 학습 선호도 함께 전달한다.

## 검증

```bash
npm ci
npm test -- supabase/functions/_shared/takenPreference.test.ts
npm test
npm run check:edge
npm run build
node scripts/test-auth-sync.cjs
```

통합 후 확인: 저장·다른 기기 복원·계정 분리, 미입력/보통/비선호 구분, 최초 추천 요청의 takenPreference 확인, 추천 기록과 캐시, 모델 실제 요청과 추천 이유, 기존 마음함 및 다음 학기 로드맵 회귀 검증. 본 패치에는 테스트 코드만 포함하며 전체 프로젝트 실행 결과를 별도로 기록한다. 운영 배포는 통합 후 팀과 조율한다.
