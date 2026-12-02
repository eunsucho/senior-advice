-- UT 로그: chat_logs 에 참가자 코드·유형 코드·모델·응답 시간·오류 열을 더한다. (기존 행은 null)
alter table public.chat_logs add column if not exists participant_code text;
alter table public.chat_logs add column if not exists result_code text;
alter table public.chat_logs add column if not exists model text;
alter table public.chat_logs add column if not exists latency_ms integer;
alter table public.chat_logs add column if not exists error text;
create index if not exists chat_logs_participant_idx on public.chat_logs (participant_code, created_at);
