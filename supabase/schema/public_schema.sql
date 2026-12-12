SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_count" integer DEFAULT 4, "filter_course_id" bigint DEFAULT NULL::bigint, "match_threshold" double precision DEFAULT 0.0) RETURNS TABLE("id" bigint, "course_id" bigint, "document_type" "text", "title" "text", "content" "text", "source_url" "text", "collected_at" timestamp with time zone, "year" integer, "semester" smallint, "section" "text", "similarity" double precision)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'extensions', 'pg_catalog'
    AS $$
    SELECT
        dc.id,
        dc.course_id,
        dc.document_type,
        dc.title,
        dc.content,
        dc.source_url,
        dc.collected_at,
        dc.year,
        dc.semester,
        dc.section,
        1 - (dc.embedding <=> query_embedding)
            AS similarity
    FROM public.document_chunks dc
    WHERE
        dc.embedding_model = 'text-embedding-3-small'
        AND (
            filter_course_id IS NULL
            OR dc.course_id = filter_course_id
        )
        AND 1 - (dc.embedding <=> query_embedding)
            >= match_threshold
    ORDER BY dc.embedding <=> query_embedding, dc.id
    LIMIT LEAST(GREATEST(COALESCE(match_count, 4), 1), 4);
$$;


ALTER FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_count" integer, "filter_course_id" bigint, "match_threshold" double precision) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."match_syllabus"("q" "extensions"."vector", "only_courses" bigint[] DEFAULT NULL::bigint[], "n" integer DEFAULT 4, "min_score" double precision DEFAULT 0.0) RETURNS TABLE("course_id" bigint, "syllabus_id" "uuid", "kind" "text", "content" "text", "section" "text", "term" "text", "source_file" "text", "source_url" "text", "score" double precision)
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'extensions', 'pg_catalog'
    AS $$
    SELECT
        s.course_id,
        s.id,
        c.kind,
        c.content,
        s.section,
        s.term,
        s.source_file,
        s.source_url,
        1 - (c.embedding <=> q)
    FROM public.syllabus_chunks c
    JOIN public.syllabi s
        ON s.id = c.syllabus_id
    WHERE s.reviewed = true
      AND c.embedding_model = 'text-embedding-3-small'
      AND (
          only_courses IS NULL
          OR s.course_id = ANY(only_courses)
      )
      AND 1 - (c.embedding <=> q) >= min_score
    ORDER BY c.embedding <=> q, c.id
    LIMIT LEAST(GREATEST(COALESCE(n, 4), 1), 4);
$$;


ALTER FUNCTION "public"."match_syllabus"("q" "extensions"."vector", "only_courses" bigint[], "n" integer, "min_score" double precision) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_preferences_set_timestamps"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;


ALTER FUNCTION "public"."user_preferences_set_timestamps"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."activity_categories" (
    "activity_type_id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text" NOT NULL,
    "industry_weight" smallint NOT NULL,
    "grad_weight" smallint NOT NULL,
    CONSTRAINT "activity_categories_grad_weight_check" CHECK ((("grad_weight" >= 1) AND ("grad_weight" <= 3))),
    CONSTRAINT "activity_categories_industry_weight_check" CHECK ((("industry_weight" >= 1) AND ("industry_weight" <= 3)))
);


ALTER TABLE "public"."activity_categories" OWNER TO "postgres";


COMMENT ON COLUMN "public"."activity_categories"."industry_weight" IS '3 높음, 2 보통, 1 낮음. 초기 휴리스틱.';



COMMENT ON COLUMN "public"."activity_categories"."grad_weight" IS '3 높음, 2 보통, 1 낮음. 초기 휴리스틱.';



CREATE TABLE IF NOT EXISTS "public"."activity_programs" (
    "program_id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "activity_type_id" "text" NOT NULL,
    "description" "text" NOT NULL,
    "eligibility" "text",
    "application_mode" "text" NOT NULL,
    "participation_mode" "text" NOT NULL,
    "participation_detail" "text",
    "industry_linked" boolean,
    "field_tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "deliverable" "text",
    "industry_weight" smallint NOT NULL,
    "grad_weight" smallint NOT NULL,
    "source_url" "text",
    "source_board" "text" NOT NULL,
    "posted_at" "date",
    CONSTRAINT "activity_programs_application_mode_check" CHECK (("application_mode" = ANY (ARRAY['individual'::"text", 'team'::"text", 'both'::"text", 'unknown'::"text"]))),
    CONSTRAINT "activity_programs_grad_weight_check" CHECK ((("grad_weight" >= 1) AND ("grad_weight" <= 3))),
    CONSTRAINT "activity_programs_industry_weight_check" CHECK ((("industry_weight" >= 1) AND ("industry_weight" <= 3))),
    CONSTRAINT "activity_programs_participation_mode_check" CHECK (("participation_mode" = ANY (ARRAY['individual'::"text", 'team'::"text", 'both'::"text", 'unknown'::"text", 'individual_inferred'::"text", 'both_inferred'::"text"]))),
    CONSTRAINT "activity_programs_source_url_check" CHECK (("source_url" ~~ 'https://%'::"text"))
);


ALTER TABLE "public"."activity_programs" OWNER TO "postgres";


COMMENT ON TABLE "public"."activity_programs" IS 'Curated historical program examples; no live recruitment status.';



COMMENT ON COLUMN "public"."activity_programs"."industry_weight" IS '현직자 페르소나 초기 휴리스틱: 3 높음(우선 추천), 2 보통(일반 추천), 1 낮음(보조 추천). 실증 최적화 수치 아님.';



COMMENT ON COLUMN "public"."activity_programs"."grad_weight" IS '대학원생 페르소나 초기 휴리스틱: 3 높음(우선 추천), 2 보통(일반 추천), 1 낮음(보조 추천). 실증 최적화 수치 아님.';



CREATE TABLE IF NOT EXISTS "public"."chat_logs" (
    "id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "persona" "text" NOT NULL,
    "question" "text" NOT NULL,
    "ref_key" "text",
    "answer" "text",
    "proposal" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "participant_code" "text",
    "result_code" "text",
    "model" "text",
    "latency_ms" integer,
    "error" "text"
);


ALTER TABLE "public"."chat_logs" OWNER TO "postgres";


ALTER TABLE "public"."chat_logs" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."chat_logs_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."course_prerequisites" (
    "course_id" bigint NOT NULL,
    "prereq_course_id" bigint NOT NULL,
    "source" "text" NOT NULL,
    "label" "text",
    "listed_sections" smallint,
    "read_sections" smallint,
    CONSTRAINT "course_prerequisites_check" CHECK (("course_id" <> "prereq_course_id"))
);


ALTER TABLE "public"."course_prerequisites" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."course_tags" (
    "course_id" bigint NOT NULL,
    "tag" "text" NOT NULL,
    "weight" numeric(3,2) DEFAULT 1.0 NOT NULL,
    "source" "text",
    CONSTRAINT "course_tags_weight_check" CHECK ((("weight" >= (0)::numeric) AND ("weight" <= (1)::numeric)))
);


ALTER TABLE "public"."course_tags" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."courses" (
    "id" bigint NOT NULL,
    "roadmap_version" "text" DEFAULT '2026'::"text" NOT NULL,
    "name" "text" NOT NULL,
    "category" "text" NOT NULL,
    "course_code" "text",
    "name_en" "text",
    "credits" numeric(3,1),
    "gls_years" "text",
    "roadmap_year" smallint,
    "roadmap_term" smallint,
    "field_main" "text",
    "field_sub" "text",
    "modifier" "text",
    "offered_status" "text" DEFAULT 'unconfirmed'::"text" NOT NULL,
    "other_dept" boolean DEFAULT false NOT NULL,
    "substitute_course_id" bigint,
    "input_method" "text" DEFAULT 'manual'::"text" NOT NULL,
    "source" "text",
    "collected_at" timestamp with time zone,
    "note" "text",
    "description" "text",
    "description_source" "text",
    "homepage_offered" "text",
    "offered_term" "text",
    "offered_source" "text",
    "lean" "text",
    "ten_k" boolean DEFAULT false NOT NULL,
    "subs" "text"[],
    "why" "text",
    "short_text" "text",
    CONSTRAINT "courses_category_check" CHECK (("category" = ANY (ARRAY['기초필수'::"text", '전공코어'::"text", '전공심화'::"text", '실험실습'::"text", '학석공통'::"text", '프로젝트'::"text", '창업'::"text", '교양'::"text"]))),
    CONSTRAINT "courses_field_main_check" CHECK (("field_main" = ANY (ARRAY['A'::"text", 'S'::"text", 'W'::"text", 'X'::"text"]))),
    CONSTRAINT "courses_field_sub_check" CHECK (("field_sub" = ANY (ARRAY['A'::"text", 'S'::"text", 'W'::"text", 'X'::"text"]))),
    CONSTRAINT "courses_input_method_check" CHECK (("input_method" = ANY (ARRAY['crawl'::"text", 'manual'::"text"]))),
    CONSTRAINT "courses_lean_check" CHECK (("lean" = ANY (ARRAY['J'::"text", 'G'::"text"]))),
    CONSTRAINT "courses_modifier_check" CHECK (("modifier" = ANY (ARRAY['common'::"text", 'theory'::"text"]))),
    CONSTRAINT "courses_offered_status_check" CHECK (("offered_status" = ANY (ARRAY['confirmed'::"text", 'unconfirmed'::"text", 'not_offered'::"text"]))),
    CONSTRAINT "courses_roadmap_term_check" CHECK (("roadmap_term" = ANY (ARRAY[1, 2]))),
    CONSTRAINT "courses_roadmap_year_check" CHECK ((("roadmap_year" >= 1) AND ("roadmap_year" <= 4)))
);


ALTER TABLE "public"."courses" OWNER TO "postgres";


ALTER TABLE "public"."courses" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."courses_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."document_chunks" (
    "id" bigint NOT NULL,
    "course_id" bigint,
    "document_type" "text" NOT NULL,
    "document_key" "text" NOT NULL,
    "title" "text" NOT NULL,
    "content" "text" NOT NULL,
    "embedding" "extensions"."vector"(1536) NOT NULL,
    "embedding_model" "text" DEFAULT 'text-embedding-3-small'::"text" NOT NULL,
    "chunk_index" integer NOT NULL,
    "year" integer,
    "semester" smallint,
    "section" "text",
    "source_url" "text",
    "collected_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "document_chunks_chunk_index_check" CHECK (("chunk_index" >= 0)),
    CONSTRAINT "document_chunks_document_type_check" CHECK (("document_type" = ANY (ARRAY['syllabus'::"text", 'activity'::"text", 'course_description'::"text"]))),
    CONSTRAINT "document_chunks_semester_check" CHECK (("semester" = ANY (ARRAY[1, 2])))
);


ALTER TABLE "public"."document_chunks" OWNER TO "postgres";


ALTER TABLE "public"."document_chunks" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."document_chunks_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."graduation_requirements" (
    "rule_id" "text" NOT NULL,
    "student_type" "text" NOT NULL,
    "applies_to" "text" NOT NULL,
    "cohort_from" integer,
    "cohort_to" integer,
    "requirement" "text" NOT NULL,
    "criteria" "text" NOT NULL,
    "course_codes" "text",
    "min_courses" integer,
    "min_grade" "text",
    "exemptions" "text",
    "recommended_timing" "text",
    "note" "text",
    "source" "text" NOT NULL,
    "source_url" "text",
    "source_doc_url" "text",
    "collected_at" "date" NOT NULL,
    CONSTRAINT "graduation_requirements_student_type_check" CHECK (("student_type" = ANY (ARRAY['원전공'::"text", '복수전공'::"text"])))
);


ALTER TABLE "public"."graduation_requirements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."graduation_summary" (
    "entry_year_from" smallint NOT NULL,
    "entry_year_to" smallint,
    "core_required" smallint NOT NULL,
    "foundation_included" boolean DEFAULT true NOT NULL,
    "advanced_required" smallint NOT NULL,
    "internship_required" boolean,
    "source" "text" NOT NULL,
    "notes" "text"
);


ALTER TABLE "public"."graduation_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."plans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "type_code" "text",
    "persona" "text" NOT NULL,
    "plan" "jsonb" NOT NULL,
    "changes" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "saved_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "plans_persona_check" CHECK (("persona" = ANY (ARRAY['industry'::"text", 'grad'::"text"])))
);


ALTER TABLE "public"."plans" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recommendation_runs" (
    "id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "participant_code" "text",
    "input_hash" "text" NOT NULL,
    "input" "jsonb" NOT NULL,
    "model" "text",
    "effort" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."recommendation_runs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recommendation_steps" (
    "run_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "participant_code" "text",
    "stage" "text" NOT NULL,
    "status" "text" NOT NULL,
    "output" "jsonb",
    "error" "jsonb",
    "usage" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "latency_ms" integer,
    "attempt" integer DEFAULT 1 NOT NULL,
    "model" "text",
    "effort" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "recommendation_steps_status_check" CHECK (("status" = ANY (ARRAY['ok'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."recommendation_steps" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."syllabi" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "course_id" bigint NOT NULL,
    "section" "text" NOT NULL,
    "term" "text" NOT NULL,
    "professor" "text",
    "language" "text",
    "credits" numeric(3,1),
    "format" "text",
    "schedule" "text",
    "room" "text",
    "textbook" "text",
    "summary" "text",
    "goals" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "prereq_text" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "weeks" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "source_file" "text" NOT NULL,
    "source_url" "text",
    "collected_at" timestamp with time zone,
    "reviewed" boolean DEFAULT false NOT NULL,
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "syllabi_check" CHECK (((NOT "reviewed") OR ("reviewed_at" IS NOT NULL))),
    CONSTRAINT "syllabi_weeks_check" CHECK (("jsonb_typeof"("weeks") = 'array'::"text"))
);


ALTER TABLE "public"."syllabi" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."syllabus_chunks" (
    "id" bigint NOT NULL,
    "syllabus_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "chunk_index" integer NOT NULL,
    "content" "text" NOT NULL,
    "embedding" "extensions"."vector"(1536) NOT NULL,
    "embedding_model" "text" DEFAULT 'text-embedding-3-small'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "syllabus_chunks_chunk_index_check" CHECK (("chunk_index" >= 0)),
    CONSTRAINT "syllabus_chunks_kind_check" CHECK (("kind" = ANY (ARRAY['overview'::"text", 'weeks'::"text", 'prereq'::"text"])))
);


ALTER TABLE "public"."syllabus_chunks" OWNER TO "postgres";


ALTER TABLE "public"."syllabus_chunks" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."syllabus_chunks_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."user_preferences" (
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "item_type" "text" NOT NULL,
    "item_id" "text" NOT NULL,
    "reaction" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "course_id" bigint GENERATED ALWAYS AS (
CASE
    WHEN ("item_type" = 'course'::"text") THEN ("item_id")::bigint
    ELSE NULL::bigint
END) STORED,
    CONSTRAINT "user_preferences_canonical_id" CHECK (((("item_type" = 'course'::"text") AND ("item_id" = ("course_id")::"text")) OR (("item_type" = 'activity'::"text") AND ("length"("item_id") > 0)))),
    CONSTRAINT "user_preferences_item_type_check" CHECK (("item_type" = ANY (ARRAY['course'::"text", 'activity'::"text"]))),
    CONSTRAINT "user_preferences_reaction_check" CHECK (("reaction" = ANY (ARRAY['like'::"text", 'pass'::"text"])))
);


ALTER TABLE "public"."user_preferences" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_preferences" IS '마음함: 사용자별 교과/비교과 좋아요·별로. 마음함에는 like만 표시한다.';



COMMENT ON COLUMN "public"."user_preferences"."item_id" IS '교과는 courses.id의 정규 십진 문자열, 비교과는 activity_types.activity_id.';



COMMENT ON COLUMN "public"."user_preferences"."course_id" IS '교과 참조 무결성 및 조회 조인용 생성 컬럼.';



CREATE TABLE IF NOT EXISTS "public"."user_state" (
    "user_id" "uuid" NOT NULL,
    "state" "jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_state" OWNER TO "postgres";


ALTER TABLE ONLY "public"."activity_categories"
    ADD CONSTRAINT "activity_categories_pkey" PRIMARY KEY ("activity_type_id");



ALTER TABLE ONLY "public"."activity_programs"
    ADD CONSTRAINT "activity_programs_pkey" PRIMARY KEY ("program_id");



ALTER TABLE ONLY "public"."activity_programs"
    ADD CONSTRAINT "activity_programs_source_url_key" UNIQUE ("source_url");



ALTER TABLE ONLY "public"."chat_logs"
    ADD CONSTRAINT "chat_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."course_prerequisites"
    ADD CONSTRAINT "course_prerequisites_pkey" PRIMARY KEY ("course_id", "prereq_course_id");



ALTER TABLE ONLY "public"."course_tags"
    ADD CONSTRAINT "course_tags_pkey" PRIMARY KEY ("course_id", "tag");



ALTER TABLE ONLY "public"."courses"
    ADD CONSTRAINT "courses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."courses"
    ADD CONSTRAINT "courses_roadmap_version_course_code_category_key" UNIQUE ("roadmap_version", "course_code", "category");



ALTER TABLE ONLY "public"."courses"
    ADD CONSTRAINT "courses_roadmap_version_name_category_key" UNIQUE ("roadmap_version", "name", "category");



ALTER TABLE ONLY "public"."document_chunks"
    ADD CONSTRAINT "document_chunks_document_key_chunk_index_embedding_model_key" UNIQUE ("document_key", "chunk_index", "embedding_model");



ALTER TABLE ONLY "public"."document_chunks"
    ADD CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."graduation_requirements"
    ADD CONSTRAINT "graduation_requirements_pkey" PRIMARY KEY ("rule_id");



ALTER TABLE ONLY "public"."graduation_summary"
    ADD CONSTRAINT "graduation_summary_pkey" PRIMARY KEY ("entry_year_from");



ALTER TABLE ONLY "public"."plans"
    ADD CONSTRAINT "plans_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recommendation_runs"
    ADD CONSTRAINT "recommendation_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recommendation_steps"
    ADD CONSTRAINT "recommendation_steps_pkey" PRIMARY KEY ("run_id", "stage");



ALTER TABLE ONLY "public"."syllabi"
    ADD CONSTRAINT "syllabi_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."syllabi"
    ADD CONSTRAINT "syllabi_section_term_key" UNIQUE ("section", "term");



ALTER TABLE ONLY "public"."syllabus_chunks"
    ADD CONSTRAINT "syllabus_chunks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."syllabus_chunks"
    ADD CONSTRAINT "syllabus_chunks_syllabus_id_chunk_index_embedding_model_key" UNIQUE ("syllabus_id", "chunk_index", "embedding_model");



ALTER TABLE ONLY "public"."user_preferences"
    ADD CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id", "item_type", "item_id");



ALTER TABLE ONLY "public"."user_state"
    ADD CONSTRAINT "user_state_pkey" PRIMARY KEY ("user_id");



CREATE INDEX "chat_logs_participant_idx" ON "public"."chat_logs" USING "btree" ("participant_code", "created_at");



CREATE INDEX "document_chunks_course_idx" ON "public"."document_chunks" USING "btree" ("course_id");



CREATE INDEX "plans_user_idx" ON "public"."plans" USING "btree" ("user_id", "saved_at" DESC);



CREATE INDEX "recommendation_runs_participant_idx" ON "public"."recommendation_runs" USING "btree" ("participant_code", "created_at");



CREATE INDEX "recommendation_runs_user_hash_idx" ON "public"."recommendation_runs" USING "btree" ("user_id", "input_hash", "created_at" DESC);



CREATE INDEX "recommendation_steps_participant_idx" ON "public"."recommendation_steps" USING "btree" ("participant_code", "updated_at");



CREATE INDEX "syllabi_course_idx" ON "public"."syllabi" USING "btree" ("course_id");



CREATE INDEX "user_preferences_course_idx" ON "public"."user_preferences" USING "btree" ("course_id") WHERE ("course_id" IS NOT NULL);



CREATE INDEX "user_preferences_likes_idx" ON "public"."user_preferences" USING "btree" ("user_id", "updated_at" DESC) WHERE ("reaction" = 'like'::"text");



CREATE OR REPLACE TRIGGER "user_preferences_timestamps" BEFORE INSERT OR UPDATE ON "public"."user_preferences" FOR EACH ROW EXECUTE FUNCTION "public"."user_preferences_set_timestamps"();



ALTER TABLE ONLY "public"."activity_programs"
    ADD CONSTRAINT "activity_programs_activity_type_id_fkey" FOREIGN KEY ("activity_type_id") REFERENCES "public"."activity_categories"("activity_type_id");



ALTER TABLE ONLY "public"."chat_logs"
    ADD CONSTRAINT "chat_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."course_prerequisites"
    ADD CONSTRAINT "course_prerequisites_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."course_prerequisites"
    ADD CONSTRAINT "course_prerequisites_prereq_course_id_fkey" FOREIGN KEY ("prereq_course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."course_tags"
    ADD CONSTRAINT "course_tags_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."courses"
    ADD CONSTRAINT "courses_substitute_course_id_fkey" FOREIGN KEY ("substitute_course_id") REFERENCES "public"."courses"("id");



ALTER TABLE ONLY "public"."document_chunks"
    ADD CONSTRAINT "document_chunks_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."plans"
    ADD CONSTRAINT "plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recommendation_runs"
    ADD CONSTRAINT "recommendation_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recommendation_steps"
    ADD CONSTRAINT "recommendation_steps_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."recommendation_runs"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recommendation_steps"
    ADD CONSTRAINT "recommendation_steps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."syllabi"
    ADD CONSTRAINT "syllabi_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."syllabus_chunks"
    ADD CONSTRAINT "syllabus_chunks_syllabus_id_fkey" FOREIGN KEY ("syllabus_id") REFERENCES "public"."syllabi"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_preferences"
    ADD CONSTRAINT "user_preferences_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id");



ALTER TABLE ONLY "public"."user_preferences"
    ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_state"
    ADD CONSTRAINT "user_state_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE "public"."activity_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "activity_categories_read" ON "public"."activity_categories" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."activity_programs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "activity_programs_read" ON "public"."activity_programs" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."chat_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "chat_logs: 내 것만 읽기" ON "public"."chat_logs" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."course_prerequisites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."course_tags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."courses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "courses are public" ON "public"."courses" FOR SELECT USING (true);



ALTER TABLE "public"."document_chunks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "graduation requirements are public" ON "public"."graduation_requirements" FOR SELECT USING (true);



ALTER TABLE "public"."graduation_requirements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."graduation_summary" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "graduation_summary: 읽기" ON "public"."graduation_summary" FOR SELECT USING (true);



ALTER TABLE "public"."plans" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "plans: 내 것만 쓰기" ON "public"."plans" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "plans: 내 것만 읽기" ON "public"."plans" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "prereqs are public" ON "public"."course_prerequisites" FOR SELECT USING (true);



ALTER TABLE "public"."recommendation_runs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "recommendation_runs: 내 것만 읽기" ON "public"."recommendation_runs" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."recommendation_steps" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "recommendation_steps: 내 것만 읽기" ON "public"."recommendation_steps" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."syllabi" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "syllabi_read" ON "public"."syllabi" FOR SELECT TO "authenticated" USING (("reviewed" = true));



ALTER TABLE "public"."syllabus_chunks" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tags are public" ON "public"."course_tags" FOR SELECT USING (true);



ALTER TABLE "public"."user_preferences" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_preferences_delete_own" ON "public"."user_preferences" FOR DELETE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "user_preferences_insert_own" ON "public"."user_preferences" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "user_preferences_select_own" ON "public"."user_preferences" FOR SELECT TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



CREATE POLICY "user_preferences_update_own" ON "public"."user_preferences" FOR UPDATE TO "authenticated" USING ((( SELECT "auth"."uid"() AS "uid") = "user_id")) WITH CHECK ((( SELECT "auth"."uid"() AS "uid") = "user_id"));



ALTER TABLE "public"."user_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_state: 내 것만" ON "public"."user_state" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_count" integer, "filter_course_id" bigint, "match_threshold" double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."match_documents"("query_embedding" "extensions"."vector", "match_count" integer, "filter_course_id" bigint, "match_threshold" double precision) TO "service_role";



REVOKE ALL ON FUNCTION "public"."match_syllabus"("q" "extensions"."vector", "only_courses" bigint[], "n" integer, "min_score" double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."match_syllabus"("q" "extensions"."vector", "only_courses" bigint[], "n" integer, "min_score" double precision) TO "service_role";



REVOKE ALL ON FUNCTION "public"."user_preferences_set_timestamps"() FROM PUBLIC;



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."activity_categories" TO "service_role";
GRANT SELECT ON TABLE "public"."activity_categories" TO "anon";
GRANT SELECT ON TABLE "public"."activity_categories" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."activity_programs" TO "service_role";
GRANT SELECT ON TABLE "public"."activity_programs" TO "anon";
GRANT SELECT ON TABLE "public"."activity_programs" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."chat_logs" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."chat_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."chat_logs" TO "service_role";



GRANT SELECT,USAGE ON SEQUENCE "public"."chat_logs_id_seq" TO "service_role";
GRANT SELECT,USAGE ON SEQUENCE "public"."chat_logs_id_seq" TO "authenticated";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."course_prerequisites" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."course_prerequisites" TO "authenticated";
GRANT ALL ON TABLE "public"."course_prerequisites" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."course_tags" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."course_tags" TO "authenticated";
GRANT ALL ON TABLE "public"."course_tags" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."courses" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."courses" TO "authenticated";
GRANT ALL ON TABLE "public"."courses" TO "service_role";



GRANT SELECT,USAGE ON SEQUENCE "public"."courses_id_seq" TO "service_role";
GRANT SELECT,USAGE ON SEQUENCE "public"."courses_id_seq" TO "authenticated";



GRANT ALL ON TABLE "public"."document_chunks" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."graduation_requirements" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."graduation_requirements" TO "authenticated";
GRANT ALL ON TABLE "public"."graduation_requirements" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."graduation_summary" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."graduation_summary" TO "authenticated";
GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."graduation_summary" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."plans" TO "anon";
GRANT SELECT,INSERT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."plans" TO "authenticated";
GRANT ALL ON TABLE "public"."plans" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."recommendation_runs" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."recommendation_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."recommendation_runs" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."recommendation_steps" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."recommendation_steps" TO "authenticated";
GRANT ALL ON TABLE "public"."recommendation_steps" TO "service_role";



GRANT ALL ON TABLE "public"."syllabi" TO "service_role";
GRANT SELECT ON TABLE "public"."syllabi" TO "authenticated";



GRANT ALL ON TABLE "public"."syllabus_chunks" TO "service_role";



GRANT SELECT,USAGE ON SEQUENCE "public"."syllabus_chunks_id_seq" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."user_preferences" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."user_preferences" TO "authenticated";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."user_state" TO "anon";
GRANT ALL ON TABLE "public"."user_state" TO "authenticated";
GRANT ALL ON TABLE "public"."user_state" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLES TO "service_role";
