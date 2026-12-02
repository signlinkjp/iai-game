-- Service-only check of the session associated with a validated access token.
create function iai_private.check_session_v1(p_user uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>statement_timestamp()));
$$;
revoke all on function iai_private.check_session_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function iai_private.check_session_v1(uuid,uuid) to service_role;
create function public.iai_check_session_v1(p_user uuid,p_session uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select iai_private.check_session_v1(p_user,p_session);
$$;
revoke all on function public.iai_check_session_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.iai_check_session_v1(uuid,uuid) to service_role;
