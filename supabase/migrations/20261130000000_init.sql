-- 선배의 조언 (SW-MBTI) 초기 스키마
-- 모든 사용자 데이터는 RLS로 "내 것만" 읽고 쓴다.

-- 앱 상태 스냅샷 (검사 답 · 결과 · 초안 플랜 · 채팅). 기기를 바꿔도 이어서 하기용
create table if not exists public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 저장(export)한 최종 플랜. 저장할 때마다 한 줄씩 쌓인다
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type_code text,
  persona text not null check (persona in ('industry', 'grad')),
  plan jsonb not null,
  changes jsonb not null default '[]'::jsonb,
  saved_at timestamptz not null default now()
);
create index if not exists plans_user_idx on public.plans (user_id, saved_at desc);

-- 선배 채팅 기록 (Edge Function이 남긴다. 품질 확인·재현용)
create table if not exists public.chat_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  persona text not null,
  question text not null,
  ref_key text,
  answer text,
  proposal jsonb,
  created_at timestamptz not null default now()
);

alter table public.user_state enable row level security;
alter table public.plans enable row level security;
alter table public.chat_logs enable row level security;

create policy "user_state: 내 것만" on public.user_state
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "plans: 내 것만 읽기" on public.plans
  for select using (auth.uid() = user_id);
create policy "plans: 내 것만 쓰기" on public.plans
  for insert with check (auth.uid() = user_id);

create policy "chat_logs: 내 것만 읽기" on public.chat_logs
  for select using (auth.uid() = user_id);
-- chat_logs 쓰기는 Edge Function이 서비스 키로만 한다
