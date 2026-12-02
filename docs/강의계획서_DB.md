# 강의계획서를 화면과 DB에 넣는 방법 (초안)

26-2 강의계획서 묶음에서 **운영체제 SWE3004-41(신동군)** 하나를 꺼내 화면까지 만들어 보고 정리했다.
화면은 `#/course/os`, 정리한 값은 `src/data/syllabus.ts`에 있다.

## 한 줄 결론

강의계획서 하나를 **두 벌**로 저장한다. 화면에 그대로 뿌릴 값은 칸으로 나눈 표에, 채팅과 질문 생성에서 찾을 글은 조각으로 나눠 pgvector에 넣는다.

| | `syllabi` (칸) | `syllabus_chunks` (pgvector) |
|---|---|---|
| 답하는 질문 | "몇 주차에 뭘 배워?", "언제 어디서?" | "동시성이 실제로 어디에 쓰여?", "이 개념은 어느 과목에서 배워?" |
| 쓰는 곳 | 과목 상세 화면 | 선배 채팅, 되짚어 보기 질문 |
| 찾는 방법 | 과목 id로 조회 | 의미 검색 |

상세 화면까지 벡터 검색으로 채우지 않는다. 같은 과목인데 열 때마다 내용이 달라질 수 있기 때문이다.

## 화면에 무엇을 보여 주나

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

아래는 초안이다. 아직 마이그레이션에 넣지 않았다.

```sql
create extension if not exists vector;

create table public.syllabi (
  id          uuid primary key default gen_random_uuid(),
  course_id   text not null,            -- catalog 의 과목 id ('os')
  section     text not null,            -- 'SWE3004-41'
  term        text not null,            -- '2026-2'
  professor   text not null,
  language    text,
  credits     int,
  format      text,
  schedule    text,
  room        text,
  textbook    text,
  summary     text,                     -- 우리말 한두 문장
  goals       text[] not null default '{}',
  prereq_text text[] not null default '{}',
  weeks       jsonb not null default '[]',  -- [{"from":3,"to":4,"topic":"스케줄링"}]
  source_file text not null,
  reviewed    boolean not null default false, -- 사람이 원문과 맞춰 봤는지
  unique (section, term)
);

create table public.syllabus_chunks (
  id          bigint generated always as identity primary key,
  syllabus_id uuid not null references public.syllabi (id) on delete cascade,
  course_id   text not null,
  kind        text not null check (kind in ('overview', 'weeks', 'prereq')),
  content     text not null,            -- 검색하고 LLM 에 넘길 글
  embedding   vector(1536) not null     -- text-embedding-3-small
);

alter table public.syllabi enable row level security;
alter table public.syllabus_chunks enable row level security;
create policy "syllabi_read" on public.syllabi for select to authenticated using (reviewed);
-- 조각은 Edge Function 만 읽는다 (정책 없음)

create function public.match_syllabus(q vector(1536), only_courses text[] default null, n int default 5)
returns table (course_id text, kind text, content text, score float)
language sql stable as $$
  select c.course_id, c.kind, c.content, 1 - (c.embedding <=> q)
  from public.syllabus_chunks c
  join public.syllabi s on s.id = c.syllabus_id and s.reviewed
  where only_courses is null or c.course_id = any (only_courses)
  order by c.embedding <=> q
  limit n;
$$;
```

벡터 색인은 만들지 않는다. 36개 계획서를 4조각씩 나누면 150줄 안팎이라 전부 비교해도 충분히 빠르다. 과목이 크게 늘면 그때 HNSW를 붙인다.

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
3. 사람이 원문과 맞춰 보고 `reviewed`를 켠다. 특히 **주차와 선이수 과목**을 본다.
4. JSON으로 조각 글을 만들고 임베딩해 넣는다.
5. 새 학기에는 `term`이 다른 줄을 추가한다. 지난 학기 줄은 지우지 않는다.

## 어디에 쓰나

- **선배 채팅**: 질문을 임베딩해서 지금 보는 과목과 플랜의 과목 안에서 먼저 찾고, 조각 3~5개를 답의 근거로 넘긴다. 찾은 점수가 낮으면 강의계획서를 근거로 말하지 않는다.
- **되짚어 보기**: 들은 과목의 weeks 조각으로 개념과 질문을 미리 만들어 저장한다. 볼 때마다 새로 만들지 않는다.
- **교과목 추천**: 지금처럼 규칙과 로드맵으로 고른다. 벡터 점수로 순위를 바꾸지 않는다.

## 정해야 할 것

1. 한 과목에 분반이 여럿이면 상세 화면에 어느 것을 먼저 보여 줄지. 제안: 이번 학기 분반 중 첫 번째를 보여 주고 교수 이름으로 바꿔 보게 한다.
2. 강의계획서 원문을 서비스에 저장해도 되는지 학과에 확인해야 한다. 확인 전에는 요약과 출처만 저장한다.
