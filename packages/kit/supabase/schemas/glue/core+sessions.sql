-- GLUE: what joins every site and the sessions module — declared only while the module is on, after every module's
-- own file, so what it declares again replaces the answer-nothing version the asking module declares for a site without
-- the other (build/modules/backend.mjs; openspec: module-switch-removes-backend). Declarative, never a migration.
SET check_function_bodies = false;

-- a guest's bookings and the session credits their purchases bought, claimed with the account that proved the address
-- (claim_guest_purchases, 40-commerce.sql)
CREATE OR REPLACE FUNCTION "public"."claim_guest_bookings"("p_user" "uuid", "p_addr" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
#variable_conflict use_variable
declare uid uuid := p_user; addr text := p_addr;
begin
    update public.bookings b set user_id = uid
      where b.user_id is null and b.made_by is null and lower(btrim(b.email)) = lower(btrim(addr));
    insert into public.entitlements (user_id, kind, key, source, source_id, active)
    select uid, 'product',
      case when p.sku like 'offering:%' then 'session:' || p.sku else 'session:' || p.key end,
      'purchase', coalesce(p.checkout_identity, p.stripe_checkout_session_id) || ':' || units.i::text,
      not exists (
        select 1 from public.bookings b
        where coalesce(b.checkout_identity, b.stripe_checkout_session_id) = coalesce(p.checkout_identity, p.stripe_checkout_session_id)
          and b.status in ('pending', 'accepted', 'ended')
      )
    from public.purchases p
    cross join lateral generate_series(0, greatest(coalesce(p.quantity, 1), 1) - 1) as units(i)
    where p.user_id = uid and p.kind = 'session' and p.status = 'paid'
      and coalesce(p.checkout_identity, p.stripe_checkout_session_id) is not null and (p.key is not null or p.sku like 'offering:%')
    on conflict (user_id, kind, key, source_id) do nothing;
    update public.bookings b set credit_id = e.id
      from public.purchases p
      join public.entitlements e on e.user_id = uid
        and e.kind = 'product'
        and e.source_id = coalesce(p.checkout_identity, p.stripe_checkout_session_id) || ':0'
      where p.user_id = uid and p.kind = 'session'
        and coalesce(p.checkout_identity, p.stripe_checkout_session_id) = coalesce(b.checkout_identity, b.stripe_checkout_session_id)
        and b.credit_id is null
        and b.status in ('pending', 'accepted', 'ended');
end;
$$;

-- a person's bookings on their page in the admin (admin_person, 10-foundation.sql)
CREATE OR REPLACE FUNCTION "public"."person_bookings"("p_user" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('uid', b.uid, 'title', b.title,
             'type', coalesce(b.type, b.event), 'start_at', b.start_at, 'status', b.status)
             order by b.start_at desc nulls last)
      from public.bookings b where b.user_id = p_user), '[]'::jsonb);
$$;

-- AN OFFER'S REQUIRED CALL, HELD (openspec: applications-and-intro-calls): the booked admissions whose call has ended,
-- and was neither cancelled nor marked a no-show. The admissions function opens each through admission_move, with the
-- offer's own open-for, and sends the person the link to checkout; the host's "Not a fit" takes one out first.
CREATE OR REPLACE FUNCTION "public"."admissions_held"() RETURNS TABLE("id" "uuid", "sku" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select a.id, a.sku from public.admissions a join public.bookings b on b.uid = a.booking_id
   where a.status = 'booked' and b.end_at is not null and b.end_at <= now()
     and b.status in ('accepted', 'ended') and not b.no_show
   order by b.end_at limit 200
$$;
REVOKE ALL ON FUNCTION "public"."admissions_held"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."admissions_held"() FROM "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."admissions_held"() TO "service_role";

-- hourly: open admissions past an offer's own open-for marked expired here, and the calls held handed to the function
CREATE OR REPLACE FUNCTION "public"."run_admissions_sweep"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  url text; secret text;
begin
  perform public.admissions_expire();
  if not exists (select 1 from public.admissions_held()) then return; end if;
  select value into url from public.app_settings where key = 'functions_url';
  select value into secret from public.app_settings where key = 'functions_secret';
  if url is null or secret is null then return; end if;
  perform net.http_post(
    url := url || '/admissions',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{"op":"sweep"}'::jsonb,
    timeout_milliseconds := 60000);
end;
$$;
REVOKE ALL ON FUNCTION "public"."run_admissions_sweep"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."run_admissions_sweep"() FROM "anon", "authenticated";
