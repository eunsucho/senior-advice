# 강의계획서를 화면과 DB에 넣는 방법

초기에는 26-2 강의계획서 묶음에서 **운영체제 SWE3004-41(신동군)** 하나를 꺼내 화면까지 만들어 보고 정리했다. 화면은 `#/course/os`, 초기 정리 값은 `src/data/syllabus.ts`에 있다.
현재는 Supabase의 정형 강의계획서와 검색용 조각을 연동했다. 2026-12-13 확인 기준 10과목 12개 분반(12개 모두 검수 완료), 검색용 조각 46개가 저장되어 있다.

## 한 줄 결론

강의계획서 하나를 **두 벌**로 저장한다. 화면에 그대로 뿌릴 값은 칸으로 나눈 표에, 선배 채팅에서 찾을 글은 조각으로 나눠 pgvector에 넣는다.

| | `syllabi` (칸) | `syllabus_chunks` (pgvector) |
|---|---|---|
| 답하는 질문 | "몇 주차에 뭘 배워?", "언제 어디서?" | "동시성이 실제로 어디에 쓰여?", "이 개념은 어느 과목에서 배워?" |
| 쓰는 곳 | 과목 상세 화면 | 선배 채팅 |
| 찾는 방법 | 학수번호·학기 기준으로 분반 조회 | 의미 검색 (`match_syllabus`) |

상세 화면까지 벡터 검색으로 채우지 않는다. 같은 과목인데 열 때마다 내용이 달라질 수 있기 때문이다.

## 화면에 무엇을 보여 주나 (초기 설계)

| 순서 | 화면 | 원문에서 가져오는 곳 |
|---|---|---|
| 1 | 선배가 고른 이유 | 강의계획서가 아니라 추천 결과 |
| 2 | 무엇을 배우나요 | 수업 개요 한두 문장, 수업 목표 |
| 3 | 한 학기 흐름 | 주차별 계획. 같은 주제는 묶고 막대 길이로 몇 주인지 표시 |
| 4 | 먼저 알고 가면 좋은 것 | 선이수 과목. 이미 들은 과목은 칠한다 |
| 5 | 수업 정보 | 교수, 시간, 강의실, 방식, 언어, 교재 |

넣지 않는 것: 성적 반영 비율, 과제와 시험 부담, 모든 계획서에 똑같이 들어가는 학교 공통 안내문.
원문에 없는 값은 만들지 않고 그 줄을 뺀다.

## 표 설계

같은 과목도 분반마다 교수와 내용이 다르므로 한 줄은 **과목 하나가 아니라 분반 하나**다.

아래는 2026-12-13 팀 Supabase에서 확인한 실제 표 구조와 정책을 정리한 것이다. 설명용 SQL이며 그대로 실행하는 설치 스크립트는 아니다. 현재 저장소의 마이그레이션에는 이 두 표와 검색 함수의 생성 SQL이 포함되어 있지 않다.

```sql
create table public.syllabi (
  id          uuid primary key default gen_random_uuid(),
  course_id   bigint not null references public.courses(id) on delete cascade,
  section     text not null,            -- 'SWE3004-41'
  term        text not null,            -- '2026-2'
  professor   text,
  language    text,
  credits     numeric(3,1),
  format      text,
  schedule    text,
  room        text,
  textbook    text,
  summary     text,                     -- 우리말 한두 문장
  goals       text[] not null default '{}',
  prereq_text text[] not null default '{}',
  weeks       jsonb not null default '[]',  -- [{"from":3,"to":4,"topic":"스케줄링"}]
  source_file text not null,
  source_url  text,
  collected_at timestamptz,
  reviewed    boolean not null default false, -- 사람이 원문과 맞춰 봤는지
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (section, term),
  check (jsonb_typeof(weeks) = 'array'),
  check (not reviewed or reviewed_at is not null)
);

create table public.syllabus_chunks (
  id          bigint generated always as identity primary key,
  syllabus_id uuid not null references public.syllabi(id) on delete cascade,
  kind        text not null check (kind in ('overview', 'weeks', 'prereq')),
  chunk_index int not null check (chunk_index >= 0),
  content     text not null,            -- 검색하고 LLM에 넘길 글
  embedding   vector(1536) not null,
  embedding_model text not null default 'text-embedding-3-small',
  created_at  timestamptz not null default now(),
  unique (syllabus_id, chunk_index, embedding_model)
);

create index syllabi_course_idx on public.syllabi(course_id);

alter table public.syllabi enable row level security;
alter table public.syllabus_chunks enable row level security;
create policy "syllabi_read" on public.syllabi for select to authenticated using (reviewed);
```

`course_id`는 `courses.id`(숫자 DB ID)이며 웹 카탈로그의 문자열 ID와 다르다. 조각은 `syllabus_id`로 분반에 연결하므로 `course_id`를 별도로 저장하지 않는다.

`syllabi`는 로그인한 사용자가 검수된 행만 조회할 수 있다. `syllabus_chunks`에는 일반 사용자용 조회 정책이나 권한이 없고, 서버의 `service_role`로 조회한다. 두 표 모두 RLS가 활성화되어 있다.

## 벡터 검색 함수

현재 DB의 `match_syllabus` 규격은 다음과 같다.

```sql
create or replace function public.match_syllabus(
  q vector,
  only_courses bigint[] default null,
  n integer default 4,
  min_score double precision default 0.0
)
returns table (
  course_id bigint, syllabus_id uuid, kind text, content text,
  section text, term text, source_file text, source_url text,
  score double precision
)
language sql stable
set search_path to public, extensions, pg_catalog
as $$
  select s.course_id, s.id, c.kind, c.content, s.section, s.term,
         s.source_file, s.source_url, 1 - (c.embedding <=> q)
  from public.syllabus_chunks c
  join public.syllabi s on s.id = c.syllabus_id
  where s.reviewed = true
    and c.embedding_model = 'text-embedding-3-small'
    and (only_courses is null or s.course_id = any(only_courses))
    and 1 - (c.embedding <=> q) >= min_score
  order by c.embedding <=> q, c.id
  limit least(greatest(coalesce(n, 4), 1), 4);
$$;
```

함수는 검수된 분반의 지정 임베딩 모델 조각만 코사인 유사도로 검색한다. `only_courses`는 숫자 DB ID 배열이며 `NULL`이면 과목 제한을 두지 않는다. `min_score`로 최소 유사도를 제한한다. DB는 요청한 `n`을 1~4 범위로 제한한다. 조건에 맞는 조각이 없으면 0개이며, `n`을 크게 요청해도 최대 4개를 반환한다. `SECURITY INVOKER`(기본값) 함수이며 일반 사용자(`anon`, `authenticated`)에게 실행 권한이 없고 `service_role`에 실행 권한이 있다.

현재 벡터 색인(HNSW 등)은 만들지 않았다. 검색용 조각이 46개이며 지금은 검색 조건에 맞는 조각의 거리를 비교하는 방식이다. 데이터가 크게 늘어나면 색인 도입을 검토한다.

## 조각 나누기 (운영체제 예)

글자 수로 자르지 않고 **뜻 단위로** 자른다. 조각마다 맨 앞에 과목 이름과 분반을 붙여야 다른 과목과 섞이지 않는다.

| kind | 내용 |
|---|---|
| overview | 운영체제(SWE3004-41). 개요와 목표 4개 |
| weeks | 운영체제 1~7주: 개요·구조, 프로세스, 스케줄링, 동기화, 교착상태 |
| weeks | 운영체제 9~15주: 파일 시스템, 주기억장치, 가상 메모리, 임베디드·분산 |
| prereq | 운영체제 선이수: 컴퓨터구조, 시스템소프트웨어. 교재와 수업 방식 |

학생은 우리말로 묻고 계획서는 영어가 많으므로, 우리말 요약 뒤에 영어 용어를 같이 적는다. 예: `교착상태 (deadlock)`

## 넣는 순서

1. PDF에서 글을 뽑고 학교 공통 안내문을 지운다.
2. LLM이 위 칸에 맞춘 JSON으로 바꾼다. 원문에 없는 칸은 비우라고 지시한다.
3. 사람이 원문과 맞춰 보고 `reviewed`를 켜고 `reviewed_at`을 기록한다. 특히 **주차와 선이수 과목**을 본다.
4. JSON으로 조각 글을 만들고 임베딩해 넣는다.
5. 새 학기에는 `term`이 다른 줄을 추가한다. 지난 학기 줄은 지우지 않는다.

## 어디에 쓰나

- **선배 채팅**: `senior-chat`에서 과목 코드를 DB ID로 매핑하고, 질문을 임베딩하여 `match_syllabus`로 검색한다. 벡터 검색에서 반환되는 조각은 최대 4개다. 분반 비교는 검수된 정형 강의계획서를 조회하는 경로도 사용한다. 관련 근거가 없거나 조회에 실패하면 확인되지 않은 강의계획서 사실을 추측하지 않도록 안내한다.
- **되짚어 보기(초기 활용 구상)**: 들은 과목의 weeks 조각으로 개념과 질문을 미리 만들어 저장한다는 계획이며, 현재 강의계획서 DB 연동의 구현 범위로 확인된 기능은 아니다.
- **교과목 추천**: 지금처럼 규칙과 로드맵으로 고른다. 벡터 점수로 순위를 바꾸지 않는다.

## 초기 설계에서 확인이 필요했던 사항

1. 한 과목에 분반이 여럿이면 상세 화면에 어느 것을 먼저 보여 줄지. 제안: 이번 학기 분반 중 첫 번째를 보여 주고 교수 이름으로 바꿔 보게 한다.
2. 강의계획서 원문을 서비스에 저장해도 되는지 학과에 확인해야 한다. 확인 전에는 요약과 출처만 저장한다.
