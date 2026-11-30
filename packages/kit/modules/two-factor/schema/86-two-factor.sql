-- TWO-STEP SIGN-IN (openspec: two-factor-auth). The site's policy — who may turn it on, and who must use it where — is a
-- declaration, content/two-factor.md, compiled at the build (its audience rules by the grammar every audience is written in)
-- and projected into one app_settings row, 'two_factor_policy':
--   { "offer": "everyone" | "nobody" | [rule…], "require": [{ "who": [rule…], "routes": [pattern…], "functions": [pattern…] }] }
-- A requirement with no `who` covers everyone signed in; one naming neither routes nor functions applies everywhere.
-- A person's apps are the platform's own records (auth.mfa_factors); an administrator's reset of them is a row here.
-- This file replaces core's two stand-ins (10-foundation.sql), which answer "nothing required" while the module is off.
SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION "public"."two_factor_policy"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce((select value::jsonb from public.app_settings where key = 'two_factor_policy'), '{"offer":"everyone","require":[]}'::jsonb)
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_policy"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_policy"() FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_policy"() TO "service_role";

-- a list of audience rules, any of which admits; an absent or empty list admits everyone signed in
CREATE OR REPLACE FUNCTION "public"."two_factor_who_matches"("p_user" "uuid", "p_who" "jsonb") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select p_user is not null and (
    p_who is null or jsonb_typeof(p_who) <> 'array' or jsonb_array_length(p_who) = 0
    or exists (select 1 from jsonb_array_elements(p_who) w where public.space_fill_matches(p_user, w)))
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_who_matches"("uuid", "jsonb") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_who_matches"("uuid", "jsonb") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_who_matches"("uuid", "jsonb") TO "service_role";

-- the requirements that cover this person, as where they apply
CREATE OR REPLACE FUNCTION "public"."two_factor_requirements_for"("p_user" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('routes', coalesce(r -> 'routes', '[]'::jsonb), 'functions', coalesce(r -> 'functions', '[]'::jsonb))), '[]'::jsonb)
    from jsonb_array_elements(coalesce(public.two_factor_policy() -> 'require', '[]'::jsonb)) r
   where public.two_factor_who_matches(p_user, r -> 'who')
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_requirements_for"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_requirements_for"("uuid") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_requirements_for"("uuid") TO "service_role";

-- an address or a function's name against a pattern, as _shared/two-factor.ts reads them: `*` is all; `/admin/*` is /admin
-- and everything under it; a trailing `*` otherwise is a prefix; anything else is exact
CREATE OR REPLACE FUNCTION "public"."two_factor_pattern_matches"("p_pattern" "text", "p_value" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select case
    when p_pattern = '*' then true
    when right(p_pattern, 2) = '/*' then p_value = left(p_pattern, -2) or starts_with(p_value, left(p_pattern, -2) || '/')
    when right(p_pattern, 1) = '*' then starts_with(p_value, left(p_pattern, -1))
    else p_value = p_pattern end
$$;
GRANT EXECUTE ON FUNCTION "public"."two_factor_pattern_matches"("text", "text") TO "anon", "authenticated", "service_role";

-- HAS THIS PERSON TURNED IT ON: an app they have confirmed (the platform's own record of it)
CREATE OR REPLACE FUNCTION "public"."two_factor_enrolled"("p_user" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  select p_user is not null and exists (select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified' and f.factor_type = 'totp')
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_enrolled"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_enrolled"("uuid") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_enrolled"("uuid") TO "service_role";

-- OWED EVERYWHERE: somebody who turned it on, or whom a requirement covers everywhere. A session of theirs that has not
-- passed the second step reaches nothing — no read, no write, no server function — until it does.
CREATE OR REPLACE FUNCTION "public"."two_factor_owed_everywhere"("p_user" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select public.two_factor_enrolled(p_user) or exists (
    select 1 from jsonb_array_elements(public.two_factor_requirements_for(p_user)) r
     where jsonb_array_length(r -> 'routes') = 0 and jsonb_array_length(r -> 'functions') = 0)
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_owed_everywhere"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_owed_everywhere"("uuid") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_owed_everywhere"("uuid") TO "service_role";

-- the server functions' caller check, in one read (lib.ts)
CREATE OR REPLACE FUNCTION "public"."two_factor_caller"("p_user" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select jsonb_build_object('owed', public.two_factor_owed_everywhere(p_user), 'requirements', public.two_factor_requirements_for(p_user))
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_caller"("uuid") FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_caller"("uuid") FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_caller"("uuid") TO "service_role";

-- BEFORE EVERY REQUEST THE DATABASE API SERVES (data.sql points the API at this). A session that owes the second step
-- everywhere is answered 403 two_factor_required, whatever it asked for — except the one read the browser's gate needs
-- to know where it stands. Signing in, setting up an app and entering a code go to the sign-in service, not here.
CREATE OR REPLACE FUNCTION "public"."two_factor_pre_request"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then return; end if;
  if coalesce(current_setting('request.path', true), '') = '/rpc/two_factor_standing' then return; end if;
  if public.two_factor_owed_everywhere(uid) then
    raise sqlstate 'PT403' using message = 'two_factor_required', detail = 'Two-step sign-in is required for this.';
  end if;
end;
$$;
GRANT EXECUTE ON FUNCTION "public"."two_factor_pre_request"() TO "anon", "authenticated", "service_role";

-- WHETHER THE CALLER MAY USE A STAFF ROLE NOW. Yes for anything that is not a person (the service key, a webhook), for a
-- session that has passed the second step, and for a site whose policy reaches nobody's admin; otherwise no while a
-- requirement covering the caller reaches the admin — everywhere, or an address the admin answers on. has_role(),
-- is_staff() and the desk's check ask this, so every policy and function that asks them refuses a password alone.
CREATE OR REPLACE FUNCTION "public"."two_factor_staff_ok"() RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  pol jsonb;
begin
  if uid is null or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' then return true; end if;
  pol := public.two_factor_policy();
  if jsonb_array_length(coalesce(pol -> 'require', '[]'::jsonb)) = 0 then return true; end if;
  return not exists (
    select 1 from jsonb_array_elements(pol -> 'require') r
     where (jsonb_array_length(coalesce(r -> 'routes', '[]'::jsonb)) = 0 and jsonb_array_length(coalesce(r -> 'functions', '[]'::jsonb)) = 0
            or exists (select 1 from jsonb_array_elements_text(coalesce(r -> 'routes', '[]'::jsonb)) p where public.two_factor_pattern_matches(p, '/admin')))
       and public.two_factor_who_matches(uid, r -> 'who'));
end;
$$;
GRANT EXECUTE ON FUNCTION "public"."two_factor_staff_ok"() TO "anon", "authenticated", "service_role";

-- WHERE THE CALLER STANDS, for the browser's gate and the account page: whether the policy offers them two-step sign-in,
-- and the requirements that cover them. One read a session; the rules themselves never leave the database.
CREATE OR REPLACE FUNCTION "public"."two_factor_standing"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  pol jsonb := public.two_factor_policy();
  reqs jsonb;
  offered boolean;
begin
  if uid is null then return jsonb_build_object('offered', false, 'required', '[]'::jsonb); end if;
  reqs := public.two_factor_requirements_for(uid);
  offered := case
    when jsonb_typeof(pol -> 'offer') = 'array' then public.two_factor_who_matches(uid, pol -> 'offer') and jsonb_array_length(pol -> 'offer') > 0
    else coalesce(pol ->> 'offer', 'everyone') = 'everyone' end;
  return jsonb_build_object('offered', offered or jsonb_array_length(reqs) > 0, 'required', reqs, 'enrolled', public.two_factor_enrolled(uid));
end;
$$;
REVOKE ALL ON FUNCTION "public"."two_factor_standing"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."two_factor_standing"() FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."two_factor_standing"() TO "authenticated", "service_role";

-- AN ADMINISTRATOR'S RESET, an act about somebody else, so a row: whose, by whom, when. The person's, so it goes with
-- their account; the administrator who did it may leave and the record stays.
CREATE TABLE IF NOT EXISTS "public"."two_factor_resets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "by" "uuid",
    "factors" integer DEFAULT 0 NOT NULL,
    "at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "two_factor_resets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "two_factor_resets_user_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    CONSTRAINT "two_factor_resets_by_fkey" FOREIGN KEY ("by") REFERENCES "auth"."users"("id") ON DELETE SET NULL,
    CONSTRAINT "two_factor_resets_not_self" CHECK ("by" IS NULL OR "by" <> "user_id")
);
CREATE INDEX IF NOT EXISTS "two_factor_resets_user_idx" ON "public"."two_factor_resets" USING "btree" ("user_id", "at" DESC);
ALTER TABLE "public"."two_factor_resets" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "public"."two_factor_resets" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."two_factor_resets" TO "service_role";
