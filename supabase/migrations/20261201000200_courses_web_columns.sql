-- 웹 앱 전용 과목 정보 열. 백엔드 수집 데이터에는 없는 값이다. 여러 번 실행해도 안전하다.
-- 백엔드의 upsert(courses_2026_upsert.sql)는 이 열을 건드리지 않으므로 다시 실행해도 값이 남는다.
do $$
begin
  if to_regclass('public.courses') is null then
    return;
  end if;
  alter table public.courses add column if not exists lean       text check (lean in ('J', 'G')); -- J 현업 / G 연구 쪽에 가까운 과목
  alter table public.courses add column if not exists ten_k      boolean not null default false;  -- 1만라인프로젝트 지정 과목
  alter table public.courses add column if not exists subs       text[];                          -- 팀 분야 매핑표의 하위 태그 ('공통' 포함)
  alter table public.courses add column if not exists why        text;                            -- 추천 이유 한 문장
  alter table public.courses add column if not exists short_text text;                            -- 교과 가이드의 짧은 한 줄
end $$;
