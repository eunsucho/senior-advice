# 데이터 디렉터리

학교의 실제 자료를 기반으로 구축한 교과·비교과 데이터와 팀의 추천 설계값, 개발 과정의 검증 기록을 관리한다. 현재 빌드는 저장소에 보존된 스냅샷을 사용한다. 실제 자료 기반이라는 표현은 원문과 모든 필드를 독립적으로 대조했다는 뜻은 아니다.

## 분류

| 분류 | 의미 |
|---|---|
| USING | 현재 실행·빌드에 사용 |
| RAW | 가공하지 않은 수집 원본 |
| INPUT | 정리·가공된 입력 |
| AUTO | 스크립트 자동 생성 결과 |
| ARCHIVE | 개발 과정 보존 자료 |
| LOG | 실행 및 검증 기록 |
| TEST | 테스트·실험 전용 |
| CONFIG | 환경·빌드·배포 설정 |
| DOCS | 설명 문서 |
| GROUND | 실제 자료·공고 기반 |
| VERIFIED | 사람이 검토·판단한 정보 |
| RULE | 팀이 설계한 규칙·분류·가중치 |
| MOCK | 가상 테스트 입력·모의 데이터 |

분류는 중복 가능하다. 현재 이 폴더의 데이터는 이미 수집·가공 또는 추출되었으므로 RAW로 표시하지 않는다. 확인된 원본 구축 및 저장소 통합 이력만 기록한다.

## 파일별 역할 및 기여 이력

| 파일 | 분류 | 역할 | 구축 / 통합 근거 |
|---|---|---|---|
| `ai-source/courses.json` | USING INPUT GROUND | 초기 AI 교과 정보 및 내부 ID 매핑 | 지원의 AI 원본 / 은수 `8cbf2c7` |
| `ai-source/interest-definitions.json` | USING INPUT RULE | 관심 분야별 페르소나 관점 정의 | AI 원본 / 은수 `8cbf2c7` |
| `ai-source/survey.json` | USING INPUT RULE | 설문 정의 및 채점 기준(실제 응답 아님) | AI 원본 / 은수 `8cbf2c7` |
| `build-summary.json` | AUTO LOG | 교과 통합 결과 | 생성 스크립트 / 은수 `8cbf2c7` |
| `prereqs_2026_mapping.csv` | ARCHIVE LOG GROUND VERIFIED | 선수과목 연결·제외 판단 기록 | 규성 `367e079` / 은수 `8cbf2c7` |
| `roadmap_2026_with_homepage.json` | ARCHIVE GROUND | 초기 교과 수집·가공 자료 | 규성 `330918c` 등 / 은수 `8cbf2c7` |
| `supabase_courses.json` | USING INPUT AUTO GROUND | 교과 DB 스냅샷 76행 | 규성 `0b731ef` / 은수 `8cbf2c7` |
| `supabase_course_prerequisites.json` | USING INPUT AUTO GROUND VERIFIED | 선수과목 관계 30쌍 | 규성 `0b731ef` / 은수 `8cbf2c7` |
| `supabase_graduation_summary.json` | USING INPUT AUTO GROUND RULE | 학번별 졸업요건 요약 4행 | 최초 작성자 미확인 |
| `supabase_activity_categories.json` | USING INPUT AUTO RULE | 비교과 활동 분류 5개 | 수진 PR #11 `f5eba3f` |
| `supabase_activity_programs.json` | USING INPUT AUTO GROUND RULE | 실제 공고 기반 프로그램 17개 | 수진 PR #11 `f5eba3f` |
| `web-extra.json` | USING INPUT RULE | 기존 웹 ID, 추천 설명 및 보충 태그 | 은수 `8cbf2c7` |

확인된 기여 이력만 기록하며 불명확한 담당자는 추정하지 않는다. 수진의 교과 데이터 중간 검토 여부는 확인된 Git 이력만으로 확정하지 않는다.

## 교과 데이터의 출처와 사용

- `supabase_courses.json`: 2026 교과 로드맵, 교과목 커버리지, 학과 학부·대학원 교육과정 홈페이지, GLS 수업계획서 목록 및 직접 조회 기반. `source`, `description_source`, `offered_source`에 근거가 기록된다. 76개 학수번호·학점, 73개 과목 설명이 존재한다. 개설 여부는 2026-2 기준이며 실시간 조회가 아니다.
- `prereqs_2026_mapping.csv`: GLS 2026-1·2 수업계획서 원문 및 분반 정보를 비교하고 모호한 연결은 사람이 검토했다. 연결 30건, 제외 13건. `decision`, `review`, `reason`에 근거를 남겼다. 현재 생성 스크립트의 직접 입력은 아니며 검증 이력으로 보존한다.
- `supabase_course_prerequisites.json`: 검토한 30쌍을 DB에서 추출한 스냅샷이다. `source`에 원문 및 분반이 기록된다. `build-catalog.mjs`가 웹 ID 기반 `pre`로 변환하고 `src/logic/plan.ts`, `src/logic/aiPlan.ts` 및 AI 카탈로그 생성에 사용한다. 권장 선수과목도 포함하므로 학교의 강제 수강신청 조건과 동일시하지 않는다.
- `supabase_graduation_summary.json`: GLS, 학점이수표, 졸업평가 지침에 근거한 팀의 과목 수 환산 기준이다. 자료 간 불일치와 학과 확인 필요 사항은 `notes`에 보존한다. 공식 졸업 판정을 대체하지 않는다.
- `roadmap_2026_with_homepage.json`: DB 구축 과정의 초기 정리 자료이며 현재 카탈로그 생성은 DB 스냅샷을 사용한다.

원본 구축 이력: [선수과목 검토 367e079](https://github.com/skkuse/2026fall_41class_team1/commit/367e079), [개설 정보 보완 330918c](https://github.com/skkuse/2026fall_41class_team1/commit/330918c), [DB 추출 0b731ef](https://github.com/skkuse/2026fall_41class_team1/commit/0b731ef), [서비스 통합 8cbf2c7](https://github.com/eunsucho/senior-advice/commit/8cbf2c7).

## 비교과: 실제 프로그램 기반 추천 데이터

[PR #11](https://github.com/eunsucho/senior-advice/pull/11)에서 예시 활동을 실제 학교 공고 사례 17개, 활동 유형 5개로 대체하고 웹·AI의 프로그램 ID를 통일했다. 프로그램명·설명·자격·참가 방식은 실제 공고에 근거하여 구조화한 정보이며, 확인되지 않은 값은 추측해 채우지 않는다. `source_board`, `source_url`로 출처를 추적한다(학과 게시판 12개, 학생성공센터 4개, 소프트웨어융합대학 게시판 1개). 공고 원문 전체를 이 문서 작성 시 다시 대조한 것은 아니다.

분류, 관심 분야 태그와 `industry_weight` / `grad_weight`는 팀이 추천에 맞게 가공·설계한 정보다. 가중치는 1~3의 휴리스틱 우선순위이며 공고 수집값이나 학습·최적화 결과가 아니다. 프로그램 적합성, 자격, 결과물과 함께 참고한다. 신청 단위와 수행 단위를 구분한다. 과거 공고 사례이므로 현재 모집 여부는 보장하지 않으며 공고일 미확인 값은 null로 유지한다.

관련 프롬프트 개선과 평가: [프롬프트 개발 기록](../../docs/prompt-development.md).

## AI 원본과 웹 보충 정보

AI 원본은 초기 개발 시점의 가공된 입력이며, 내부 `course_id`의 호환성을 위해 보존한다. 기준 main `f03bdfe`에서 DB와 76과목을 비교한 결과 공식 학수번호·학점 각각 20개가 AI 원본에서 null이었다(나머지 56개는 일치). 과목명은 모두 일치했다. 이후 데이터 통합 개선 과정에서 공식 학수번호·과목명·학점을 DB 스냅샷 기준으로 웹 및 AI 생성 데이터에 반영하였다. 기존 AI 내부 ID와 팀 추천 규칙은 호환성을 위해 보존하였다. 76개 과목의 과목명·학수번호·학점 일관성은 `supabase/functions/_shared/data.test.ts`에서 검증한다. 다만 기존 내부 ID와 추천 부가 정보에 대한 의존성이 남아 있으므로 완전한 SSOT는 아직 적용되지 않았다.

`web-extra.json`은 기존 웹 ID, 세부 관심 분야, 추천 이유 등 보충 정보를 제공한다. 설문 JSON은 문항 및 채점 정의이며 실제 학생 응답을 수록하지 않는다.

## 생성 및 관리

`pull-supabase-data.mjs` → DB 스냅샷 5개 → `build-catalog.mjs` → 웹 카탈로그·졸업요건·Seed SQL·통합 보고서 → `build-ai-data.mjs` → Edge용 모듈.

`build-summary.json`은 교과 매핑(정확 일치 42, 별칭 20, 기존 웹에 없던 과목 14)과 선수과목 연결 등을 기록하는 자동 생성 로그이며 런타임 입력이 아니다. 직접 수정하지 않는다. 스냅샷은 추출 시점의 정보이고 운영 DB 최신 상태와 동일함을 보장하지 않는다. 파일의 경로와 원본은 보존하며 생성 후 diff를 검토한다. [스크립트 안내](../README.md).
