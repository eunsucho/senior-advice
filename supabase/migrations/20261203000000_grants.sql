-- 테이블 권한. RLS 정책만 있고 GRANT 가 없으면 로그인한 사용자도 42501(permission denied)로 막힌다.
-- 여러 번 실행해도 된다. 누가 어떤 행을 볼 수 있는지는 기존 RLS 정책이 그대로 정한다.
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on public.user_state to authenticated;
grant select, insert on public.plans to authenticated;
grant select on public.chat_logs, public.recommendation_runs, public.recommendation_steps to authenticated;

grant select, insert, update, delete
  on public.user_state, public.plans, public.chat_logs, public.recommendation_runs, public.recommendation_steps
  to service_role;
grant usage, select on all sequences in schema public to service_role;
