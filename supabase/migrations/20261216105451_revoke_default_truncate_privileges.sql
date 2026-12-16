-- 향후 postgres 역할이 생성하는 public 테이블의
-- 불필요한 TRUNCATE 기본 권한을 회수한다.
-- 2026-12-16 운영 DB에 적용 및 권한 조회 검증 완료.
-- 플랫폼 관리 역할인 supabase_admin의 권한은 유지한다.

ALTER DEFAULT PRIVILEGES
FOR ROLE postgres
IN SCHEMA public
REVOKE TRUNCATE ON TABLES
FROM anon, authenticated;
