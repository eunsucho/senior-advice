-- 분야 코드를 명세서 기준 A/S/W/X로 통일한다 (E 시스템·임베디드 -> S, C 보안 -> X).
-- 문제 접근 축의 S(Solve)와는 별개다. 결과 코드 '{진로}{문제접근}-{분야}{직무}'에서 하이픈 뒤 글자만 바꾼다.
-- 분야 값에 check 제약이나 enum은 없어서 제약 교체는 필요 없고, 저장된 값만 변환한다. 여러 번 실행해도 결과가 같다.

-- 저장한 플랜의 유형 코드 (예: JM-EK -> JM-SK, GS-CP -> GS-XP)
update public.plans
set type_code = regexp_replace(type_code, '^([JG][MS]-)E([PUK])$', '\1S\2')
where type_code ~ '^[JG][MS]-E[PUK]$';
update public.plans
set type_code = regexp_replace(type_code, '^([JG][MS]-)C([PUK])$', '\1X\2')
where type_code ~ '^[JG][MS]-C[PUK]$';

-- jsonb 안의 분야 값 ("field"/"fieldPick") 과 결과 코드 ("code")
create or replace function pg_temp.fix_field_codes(j jsonb) returns jsonb language sql immutable as $$
  select regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(j::text, '("(?:field|fieldPick)": ?)"E"', '\1"S"', 'g'),
        '("(?:field|fieldPick)": ?)"C"', '\1"X"', 'g'),
      '("code": ?"[JG][MS]-)E([PUK]")', '\1S\2', 'g'),
    '("code": ?"[JG][MS]-)C([PUK]")', '\1X\2', 'g')::jsonb
$$;

update public.user_state
set state = pg_temp.fix_field_codes(state)
where state::text ~ '"(field|fieldPick)": ?"[EC]"' or state::text ~ '"code": ?"[JG][MS]-[EC][PUK]"';

update public.plans
set plan = pg_temp.fix_field_codes(plan),
    changes = pg_temp.fix_field_codes(changes)
where plan::text ~ '"(field|fieldPick)": ?"[EC]"' or plan::text ~ '"code": ?"[JG][MS]-[EC][PUK]"'
   or changes::text ~ '"(field|fieldPick)": ?"[EC]"';
