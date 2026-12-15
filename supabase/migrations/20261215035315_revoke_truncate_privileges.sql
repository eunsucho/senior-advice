-- RLS는 TRUNCATE 작업을 제한하지 않는다.
-- 최소 권한 원칙에 따라 일반 사용자 역할의 TRUNCATE 권한을 회수한다.
-- 2026-12-15 운영 DB에 직접 적용한 보안 변경을 재현하기 위한 마이그레이션.
-- 기존 데이터, 테이블 구조 및 RLS 정책은 변경하지 않는다.

revoke truncate on all tables in schema public
from anon, authenticated;
