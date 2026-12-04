-- Security report (2026-12-04): after a password change, other browsers kept working.
-- GoTrue already deletes the user's other sessions on a password change (and on
-- "sign out other devices"), but their access tokens stayed valid until they expired
-- (up to 1 hour), because the database only checked the token's signature.
--
-- mfa_ok() is used by the restrictive policies on every public table and on storage,
-- so making it also require that the token's session still exists blocks an ended
-- session at once. Tokens without a session (anon key, service role) are unaffected.

create or replace function public.mfa_ok()
returns boolean
language sql
stable
security definer
set search_path to 'public', 'auth'
as $function$
  select
    (
      auth.jwt() ->> 'session_id' is null
      or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid)
    )
    and (
      coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
    );
$function$;
