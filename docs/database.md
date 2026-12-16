# DB 스키마 관리

팀 Supabase의 `public` 스키마를 기준으로 관리합니다. `supabase/migrations/`의 기존 실행 파일은 변경하지 않습니다. `supabase/schema/public_schema.sql`에는 2026-12-16 운영 스키마를 데이터 없이 보관합니다. 이 파일은 자동 마이그레이션 대상이 아닙니다.

## 현재 DB 구성

| 구분 | 테이블 |
| --- | --- |
| 교과 | `courses`, `course_prerequisites`, `course_tags` |
| 졸업요건 | `graduation_requirements`, `graduation_summary` |
| 비교과 | `activity_categories`, `activity_programs` |
| 강의계획서 | `syllabi`, `syllabus_chunks` |
| 사용자 | `user_state`, `plans`, `user_preferences` |
| AI | `recommendation_runs`, `recommendation_steps`, `chat_logs`, `document_chunks` |

16개 테이블 모두 RLS가 활성화되어 있습니다. 현재 DB에 남아 있는 레거시 테이블도 변경 없이 보존합니다. 강의계획서 상세 구조는 [강의계획서 DB](강의계획서_DB.md)를 참고하세요.

## 스키마 스냅샷 갱신

[배포 안내](deployment.md)와 동일하게 Supabase CLI 3.5.0을 사용합니다. Docker가 실행 중이어야 하며 팀 프로젝트의 DB 조회 권한이 필요합니다. 기존 저장소의 CLI 연결 설정을 변경하지 않도록 별도 임시 폴더에서 실행합니다.

```bash
# 저장소 루트에서 시작
repo=$(pwd)
work=$(mktemp -d)
cd "$work"
npx --yes supabase@3.5.0 init
npx --yes supabase@3.5.0 login
npx --yes supabase@3.5.0 link --project-ref hpyjjdsvccxwgefklizj
npx --yes supabase@3.5.0 db dump --remote --schema public --file "$work/public_schema.sql"
```

명령이 성공한 후 데이터나 비밀 정보가 포함되지 않았는지 검토하고 `supabase/schema/public_schema.sql`을 갱신합니다. 스냅샷은 스키마 전용이며 `--data-only`는 사용하지 않습니다. 파일의 앞뒤 빈 줄은 정리할 수 있지만 SQL 정의 자체는 수정하지 않습니다.

## 빈 로컬 Supabase에서 스키마 복원

운영 DB가 아닌 별도의 빈 로컬 Supabase에서만 실행합니다. 기존 마이그레이션과 중복 적용하지 않습니다. 운영 환경의 PostgreSQL은 17.12, `vector`는 0.8.2입니다. Supabase가 제공하는 Auth·역할 및 기본 환경은 그대로 사용하며 `ensure_rls` 이벤트 트리거는 별도로 생성하지 않습니다.

```bash
# 저장소 루트에서 시작. 포트 충돌이 없는 환경에서 실행
repo=$(pwd)
testdir=$(mktemp -d)
cd "$testdir"
npx --yes supabase@3.5.0 init
npx --yes supabase@3.5.0 start
db="supabase_db_$(basename "$testdir")"
snapshot="$repo/supabase/schema/public_schema.sql"

# 로컬 DB 컨테이너 및 빈 public 스키마 확인
docker ps --filter "name=$db" --format '{{.Names}}'
docker exec -i "$db" psql -X -U postgres -d postgres -c "SELECT tablename FROM pg_tables WHERE schemaname='public';"
```

컨테이너 이름이 일치하고 `public` 테이블이 0개인 경우에만 다음을 실행합니다. 실패하면 진행을 중단합니다.

```bash
docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c 'CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;'

docker exec -i "$db" psql -X -U postgres -d postgres \
  -v ON_ERROR_STOP=1 --single-transaction -f - < "$snapshot"
```

로컬 Supabase의 기본 권한은 운영 환경보다 넓을 수 있습니다. 따라서 이 별도의 로컬 DB에서 `public` 객체의 API 역할 권한을 초기화한 뒤 스냅샷의 객체별 GRANT/REVOKE를 다시 적용합니다. 현재 권한을 재현하는 것이며 운영 권한을 변경하거나 보안 개선을 수행하는 절차가 아닙니다.

```bash
# 현재 스냅샷에는 객체별 권한 SQL이 52개 있습니다.
# 갱신된 스냅샷에서는 추출 내용 및 개수를 다시 검토하세요.
grep -E '^(GRANT|REVOKE) .* ON (TABLE|SEQUENCE|FUNCTION) ' \
  "$snapshot" > "$testdir/object_grants.sql"

if [ "$PWD" = "$testdir" ] && [ "$db" = "supabase_db_$(basename "$testdir")" ] && \
   [ "$(wc -l < "$testdir/object_grants.sql")" -eq 52 ]; then
  {
    cat <<'SQL'
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, service_role;
SQL
    cat "$testdir/object_grants.sql"
  } | docker exec -i "$db" psql -X -U postgres -d postgres \
      -v ON_ERROR_STOP=1 --single-transaction -f -
else
  echo '로컬 환경 또는 권한 SQL 확인 실패: 실행 중단' >&2
fi
```

### TRUNCATE 기본 권한 정규화

2026-12-15~16 운영 DB에서 기존 테이블과 향후 postgres 역할이 생성할
public 테이블의 anon, authenticated TRUNCATE 권한을 회수했습니다.

스냅샷의 GRANT 문은 로컬 환경에 이미 존재하는 기본 권한을
자동으로 회수하지 않습니다. 따라서 객체별 권한 재적용 후
별도의 로컬 검증 DB에서 다음 명령을 실행합니다.

```bash
if [ "$PWD" = "$testdir" ] && [ "$db" = "supabase_db_$(basename "$testdir")" ]; then
  docker exec -i "$db" psql -X -U postgres -d postgres \
    -v ON_ERROR_STOP=1 \
    -c 'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM anon, authenticated;'
else
  echo '로컬 환경 확인 실패: 실행 중단' >&2
fi
```

기본 권한은 다음 쿼리로 확인합니다.

```sql
SELECT
    pg_get_userbyid(d.defaclrole) AS creator,
    COALESCE(n.nspname, '(global)') AS schema,
    pg_get_userbyid(a.grantee) AS grantee,
    a.privilege_type
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE d.defaclobjtype = 'r'
  AND (n.nspname = 'public' OR d.defaclnamespace = 0)
  AND a.privilege_type = 'TRUNCATE'
ORDER BY 1, 2, 3;
```

2026-12-16 검증 결과:

| 생성 역할 | 정규화 전 | 정규화 후 | 운영 DB |
| --- | ---: | ---: | ---: |
| postgres | 4 | 2 | 2 |
| supabase_admin | 4 | 4 | 4 |
| 합계 | 8 | 6 | 6 |

postgres의 anon, authenticated TRUNCATE 기본 권한이 제거되었으며,
supabase_admin의 플랫폼 관리 권한은 유지되었습니다.

이 검증은 TRUNCATE 기본 권한에 한정됩니다.
모든 기본 권한이나 신규 테이블 생성 동작까지 검증한 것은 아닙니다.

## 검증 결과

2026-12-13 최초 복원 검증에 이어, 2026-12-16 갱신된 스키마의 로컬 복원과 객체별 권한 및 TRUNCATE 기본 권한 정규화를 완료했습니다. PostgreSQL 17.12 및 vector 0.8.2 환경에서 다음 메타데이터 비교 결과가 운영 DB와 일치했습니다.

| 항목 | 비교 건수 |
| --- | ---: |
| 컬럼·자료형·DEFAULT | 181 |
| PK·FK·UNIQUE·CHECK | 69 |
| 인덱스 | 31 |
| RLS 정책 | 18 |
| RLS 활성화 상태 | 16 |
| 함수 EXECUTE 권한 | 12 |
| 시퀀스 권한 | 36 |
| 테이블 권한 | 384 |

테이블 16개, 함수 4개, 시퀀스 4개도 확인했습니다. 위 8개 항목의 fingerprint가 모두 일치했습니다. 권한 비교는 `anon`, `authenticated`, `service_role`의 유효 권한을 대상으로 합니다. 함수 본문·트리거 정의의 별도 해시 비교, 전체 플랫폼 설정, 실제 데이터, 사용자 인증 정보, 함수 동작 및 서비스 통합 테스트는 이 비교의 범위가 아닙니다. 스키마 복원은 빈 DB를 대상으로 하며 데이터 백업을 대체하지 않습니다. 운영 데이터나 학사·비교과·강의계획서 시드 데이터는 포함하지 않습니다. 따라서 이 절차만으로 실제 서비스 전체를 실행할 수 있다는 뜻은 아닙니다. 현재 운영 권한을 그대로 재현하므로 권한의 보안 적절성까지 검증한 것은 아닙니다.

### 검증 쿼리

복원 및 객체별 권한 재적용 후 같은 로컬 컨테이너에서 실행합니다. 아래 기준값은 2026-12-16 운영 DB에서 조회한 값이며, 스키마를 갱신하면 기준값도 다시 확인합니다.

```bash
docker exec -i "$db" psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <<'SQL'
SET search_path TO pg_catalog;
WITH tables AS (
  SELECT oid, relname, relrowsecurity, relforcerowsecurity
  FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'
), roles(role_name) AS (VALUES ('anon'), ('authenticated'), ('service_role')),
items AS (
  SELECT 'columns' AS category,
    jsonb_build_array(t.relname,a.attnum,a.attname,tn.nspname,ty.typname,
      a.atttypmod,a.attnotnull,a.attidentity,a.attgenerated,pg_get_expr(d.adbin,d.adrelid))::text AS item
  FROM tables t JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped
  JOIN pg_type ty ON ty.oid=a.atttypid JOIN pg_namespace tn ON tn.oid=ty.typnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid=t.oid AND d.adnum=a.attnum
  UNION ALL SELECT 'constraints',jsonb_build_array(t.relname,c.conname,c.contype,pg_get_constraintdef(c.oid))::text
  FROM tables t JOIN pg_constraint c ON c.conrelid=t.oid
  UNION ALL SELECT 'indexes',jsonb_build_array(tablename,indexname,indexdef)::text FROM pg_indexes WHERE schemaname='public'
  UNION ALL SELECT 'policies',jsonb_build_array(tablename,policyname,permissive,roles,cmd,qual,with_check)::text
  FROM pg_policies WHERE schemaname='public'
  UNION ALL SELECT 'rls',jsonb_build_array(relname,relrowsecurity,relforcerowsecurity)::text FROM tables
  UNION ALL SELECT 'table_grants',jsonb_build_array(t.relname,r.role_name,p,has_table_privilege(r.role_name,t.oid,p))::text
  FROM tables t CROSS JOIN roles r CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p
  UNION ALL SELECT 'function_grants',jsonb_build_array(f.proname,r.role_name,has_function_privilege(r.role_name,f.oid,'EXECUTE'))::text
  FROM pg_proc f CROSS JOIN roles r WHERE f.pronamespace='public'::regnamespace
  UNION ALL SELECT 'sequence_grants',jsonb_build_array(c.relname,r.role_name,p,has_sequence_privilege(r.role_name,c.oid,p))::text
  FROM pg_class c CROSS JOIN roles r CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) p
  WHERE c.relnamespace='public'::regnamespace AND c.relkind='S'
)
SELECT category,count(*) AS entries,md5(string_agg(item,E'\n' ORDER BY item COLLATE "C")) AS fingerprint
FROM items GROUP BY category ORDER BY category;
SQL
```

| 항목 | 기준 fingerprint |
| --- | --- |
| columns | `cc9f9288dc624edefded871a9e682f50` |
| constraints | `469ee69dca978b555c63602ba891fbc5` |
| function_grants | `2ee0ae72dd8b48fef50cf7f888444545` |
| indexes | `0f1d7f97f80a7039df279b3718d49935` |
| policies | `8c967a174068315bd98aa62cb379ec28` |
| rls | `97f96a89a9cbeee8ed91371b33fb7367` |
| sequence_grants | `880cfe71822accc1ed543d339e25dcd8` |
| table_grants | `e381c5864e9e0c3d3a9c0897dd2004e3` |

## 기존 마이그레이션 기록

2026-12-13 `main` (`2e8db63`)의 기존 SQL 파일 8개와 운영 DB 이력 11개를 비교했습니다. 공통 7개는 원본 SQL 내용도 일치합니다. 다음 4개는 운영 DB의 `supabase_migrations.schema_migrations`에 원본 SQL이 남아 있으나 저장소에는 없습니다. 과거 의존성과 삭제 구문이 있어 이번에는 저장소에 추가하지 않습니다.

| 버전 및 이름 | 운영 원본 MD5 |
| --- | --- |
| `20261203115937_user_preferences` | `21222acfa08cd6b3e57f59005193888e` |
| `20261209072204_create_activity_notices` | `6e083123a04937f7b8e2e3d898dcff5b` |
| `20261209084825_create_curated_activity_catalog` | `6e762da69905c418022b5416beb63103` |
| `20261209085140_remove_legacy_activity_catalog` | `7a854f247e1335f603a1f3f2993da023` |

기존 `20261203000000_grants.sql`은 저장소에 있으나 운영 마이그레이션 기록에는 없습니다. 기존 파일 및 운영 기록은 변경하지 않았습니다.

### 현재 한계와 적용 주의

기존 마이그레이션에는 기록되지 않은 선행 DDL·데이터 작업이 있습니다. 초기 `init`은 사용자 관련 테이블 3개만 생성하며 후속 파일은 `courses`를 전제로 합니다. 초기 교과목 DDL은 과제 저장소 `kyusung/crawler`의 `backend/db/schema_courses.sql`에 있습니다. `user_preferences` 원본은 이후 삭제된 `activity_types`를 참조하며, `remove_legacy_activity_catalog` 원본은 비교과 프로그램 17행과 분류 5행이 이미 입력된 것을 전제로 합니다. 강의계획서 DDL도 마이그레이션 이력에 없습니다.

이번 작업은 기존 마이그레이션을 수정하거나 삭제하지 않고 현재 스키마를 보관하는 작업입니다. 아직 `migrations/` 전체만으로 빈 DB를 재현할 수 없고, 저장소와 운영 DB의 실행 마이그레이션 이력 불일치도 남아 있습니다. 현재 검증된 초기 구축 방법은 위의 스키마 스냅샷 복원입니다. 누락된 과거 SQL의 추가, 전체 마이그레이션 재실행 및 기준선 전환은 이번 작업에서 제외하며 필요시 별도 팀 검토가 필요합니다. 이번 작업에서 `db push`, `db reset`, `migration repair`를 운영 DB에 실행하지 않습니다.
