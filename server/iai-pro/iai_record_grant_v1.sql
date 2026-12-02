-- Trusted service writes only; no browser can supply its own purchase grant.
create function public.iai_record_grant_v1(p_user uuid,p_original text,p_env text,p_expires timestamptz)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_user is null or p_original is null or p_original !~ '^[0-9]{1,32}$' or p_env is null or p_env not in ('Sandbox','Production') or p_expires is null or p_expires <= clock_timestamp() or p_expires > clock_timestamp()+interval '60 seconds' then return false; end if;
 insert into iai_private.pro_grants(user_id,original_transaction_id,environment,expires_at)
 values(p_user,p_original,p_env,p_expires)
 on conflict(user_id) do update set expires_at=excluded.expires_at
 where iai_private.pro_grants.original_transaction_id=excluded.original_transaction_id and iai_private.pro_grants.environment=excluded.environment;
 return found;
exception when unique_violation or foreign_key_violation then return false;
end $$;
revoke all on function public.iai_record_grant_v1(uuid,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.iai_record_grant_v1(uuid,text,text,timestamptz) to service_role;
