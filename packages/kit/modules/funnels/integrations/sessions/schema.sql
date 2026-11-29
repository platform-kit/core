-- GLUE: what joins the funnels module and the sessions module — declared only while both are on, after every module's
-- own file, so what it declares again replaces the answer-nothing version the asking module declares for a site without
-- the other (build/modules/backend.mjs; openspec: module-switch-removes-backend). Declarative, never a migration.
SET check_function_bodies = false;

-- an audience's last session: the latest one that is over — accepted, or ended (a finished call, by cal.com's
-- MEETING_ENDED or the site's own room) — and was not missed, measured from its end. `p_types` narrows it to those
-- session types (content/sessions/<slug>.md): a booking's `type`, or for a row mirrored before it carried one, its
-- `event` (openspec: funnel-session-types). Null types: any session.
CREATE OR REPLACE FUNCTION "public"."email_last_session"("p_user" "uuid", "p_types" "text"[]) RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select max(coalesce(bk.end_at, bk.start_at)) from public.bookings bk
   where bk.user_id = p_user and bk.status in ('accepted', 'ended') and coalesce(bk.no_show, false) = false
     and coalesce(bk.end_at, bk.start_at) < now()
     and (p_types is null or bk.type = any(p_types) or bk.event = any(p_types));
$$;
REVOKE ALL ON FUNCTION "public"."email_last_session"("uuid", "text"[]) FROM PUBLIC, "anon", "authenticated";
