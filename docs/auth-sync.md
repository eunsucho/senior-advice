# 로그인 및 데이터 동기화 개선

## 문서의 목적

이 문서는 개발 과정에서 발생했던 로그인 및 상태 동기화 장애의 원인과 해결 과정을 기록한 문서이다.

DB 구조 및 마이그레이션 관리 방식은 [Supabase README](../supabase/README.md)를 참고한다.

## 당시 장애 원인: DB 권한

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

## 원인과 수정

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

## 검증 이력

```sh
node scripts/test-auth-sync.cjs
npm test
npm run build
```

가짜 서버로 로그인, 저장 거부 후 복구, 오프라인 새로 고침, 로그아웃 후 재로그인을 확인했다.
이 문서의 작성 당시에는 팀 Supabase의 실제 계정 검증을 수행하지 않았다.
