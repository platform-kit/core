-- TWO-STEP SIGN-IN, BEFORE EVERY REQUEST (openspec: two-factor-auth): the database API asks two_factor_pre_request() before
-- each request it serves. Core declares that function doing nothing; this module's schema gives it its work. Switching the
-- module off leaves the setting pointing at core's no-op, never at a function that is gone. Idempotent, like every data file.
ALTER ROLE "authenticator" SET "pgrst.db_pre_request" TO 'public.two_factor_pre_request';
NOTIFY pgrst, 'reload config';
