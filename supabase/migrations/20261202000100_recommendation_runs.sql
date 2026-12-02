-- AI 추천 실행(run)과 단계(step) 저장. 단계 결과를 남겨 두었다가 실패한 단계만 다시 하고, UT 로그로도 쓴다.
-- 쓰기는 Edge Function(service role)만 한다. 본인 것만 읽을 수 있다.
create table if not exists public.recommendation_runs (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  participant_code text,
  input_hash text not null,
  input jsonb not null,
  model text,
  effort text,
  created_at timestamptz not null default now()
);
create index if not exists recommendation_runs_user_hash_idx on public.recommendation_runs (user_id, input_hash, created_at desc);
create index if not exists recommendation_runs_participant_idx on public.recommendation_runs (participant_code, created_at);

create table if not exists public.recommendation_steps (
  run_id uuid not null references public.recommendation_runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  participant_code text,
  stage text not null,                       -- select | plan:industry | plan:grad | explain:<학기>
  status text not null check (status in ('ok', 'failed')),
  output jsonb,
  error jsonb,
  usage jsonb not null default '[]'::jsonb,   -- 토큰·경과 시간·prompt_sha256 (모델 호출마다)
  latency_ms integer,
  attempt integer not null default 1,
  model text,
  effort text,
  updated_at timestamptz not null default now(),
  primary key (run_id, stage)
);
create index if not exists recommendation_steps_participant_idx on public.recommendation_steps (participant_code, updated_at);

alter table public.recommendation_runs enable row level security;
alter table public.recommendation_steps enable row level security;
create policy "recommendation_runs: 내 것만 읽기" on public.recommendation_runs for select using (auth.uid() = user_id);
create policy "recommendation_steps: 내 것만 읽기" on public.recommendation_steps for select using (auth.uid() = user_id);
-- 쓰기는 service role(Edge Function)만 한다.
