# Taken Preference API

## 1. 구현 목적

이수 여부(Taken)와 이수 교과목에 대한 선호도(Taken Preference)를 분리하여 관리할 수 있도록 백엔드 저장 구조 및 추천 API를 구현했다.

## 2. 데이터 규격

- 필드명: `takenPreference`
- 저장 위치: `user_state.state.takenPreference`
- API 입력: `ai-select`의 `body.input.takenPreference`

```json
{
  "taken": ["ds", "algo", "arch"],
  "takenPreference": {
    "ds": "like",
    "algo": "dislike"
  }
}
```

| 값 | 의미 |
|---|---|
| `like` | 좋아요 |
| `neutral` | 보통 |
| `dislike` | 별로예요 |
| 키 없음 | 미입력 |

- 기존 교과목 ID를 사용한다.
- `taken`에 포함된 실제 이수 완료 교과목에 대해서만 선호도를 입력할 수 있다. `taking`에만 있는 수강 중 교과목과 졸업요건 ID는 입력할 수 없다.
- 기존 사용자 데이터에 해당 필드가 없는 경우 빈 객체(`{}`)로 처리한다.
- 이수 여부 및 기존 마음함(`courseReact`)과 독립적으로 관리한다.

## 3. 백엔드 구현 내용

- `AppState` 및 `AiInput`에 `takenPreference` 필드 추가
- 기존 `user_state` 저장 및 복원 구조 활용
- `handler.ts`와 `takenPreference.ts`에서 추천 API 입력 형식, 교과목 ID 및 선호도 값 검증 (최대 200개, ID 길이 최대 40자)
- 유효하지 않은 추천 요청에 대해 `400 BAD_REQUEST` 반환
- 검증된 선호도를 `recommendation_runs.input`에 저장
- `pipeline.ts`의 입력 해시(`inputHash`)에 교과목 ID순으로 정렬한 선호도 반영
- 기존 사용자 데이터와의 하위 호환성 유지

선호도를 변경하거나 삭제하면 입력 해시가 달라지므로 변경 전 입력의 추천 결과를 그대로 재사용하지 않는다. 단, 같은 사용자에게 변경 후 입력과 일치하는 기존 실행이 있으면 재사용하고, 없으면 새 실행을 생성한다. `fresh: true`는 기존 실행을 재사용하지 않는다. 기존 실행이나 단계 기록을 삭제하는 방식은 아니다. 필드 미입력과 빈 객체는 같은 해시로 처리하지만, 명시적인 `neutral`은 입력에 포함된다.

기존 DB 스키마와 마음함 기능은 변경하지 않았다.

## 4. Verification

아래는 [PR #6](https://github.com/eunsucho/senior-advice/pull/6)(2026-12-07 병합) 당시 기록한 검증 결과다. 최신 main의 전체 테스트 결과를 의미하지 않는다.

| 검증 항목 | 결과 |
|---|---|
| 신규 Taken Preference 테스트 | 13/13 PASS |
| 전체 회귀 테스트 | 171/171 PASS |
| Edge Function 타입 검사 | PASS |
| 프로덕션 빌드 | PASS |
| 계정 동기화 테스트 A~L | PASS |
| Git diff 검사 | PASS |

### 저장 및 복원 검증 (PASS L)

- 선호도 저장, 수정 및 삭제
- 다른 기기에서 데이터 복원
- 사용자 계정별 데이터 분리
- 기존 사용자 데이터 하위 호환성
- 이수 여부 및 기존 마음함과의 독립성

저장 및 복원 검증은 모의 Supabase 환경에서 수행했다.

## 5. 구현 범위

백엔드 API에 이어 이수 과목 선택 화면의 학습 선호 입력과 AI 연동을 추가했다. 웹은 이수 완료 교과의 선호만 전송하며, 이수 취소·수강 중 전환 시 해당 선호를 전송에서 제외한다. Stage 1, 두 선배의 Stage 2, 최종 설명에 과목 개요와 선호를 함께 전달한다. `neutral`과 미입력은 추천에서 중립으로 취급하지만 저장·입력 해시에서는 구분한다. 선호를 성적·능력·난이도로 해석하지 않는다. 실제 모델 품질 평가는 모의 API 검증과 구분하며 배포 절차는 `deployment.md`를 따른다.
