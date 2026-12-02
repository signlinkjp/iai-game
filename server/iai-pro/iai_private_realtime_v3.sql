-- IAI v3 only. Public channels remain unchanged for other games.
-- This helper intentionally reads private membership under its owner's rights.
-- The caller identity always comes from the verified JWT, never an argument.
create function iai_private.can_broadcast_v3(p_topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(
   p_topic ~ '^iai-pro-v3:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and auth.uid() is not null
   and coalesce(auth.jwt()->>'is_anonymous','false') = 'false'
   and exists (
     select 1 from auth.sessions s
     where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
       and (s.not_after is null or s.not_after>statement_timestamp())
   )
   and exists (
     select 1 from iai_private.rooms r
     join iai_private.members m on m.room_id=r.id and m.user_id=auth.uid()
     join iai_private.pro_grants g on g.user_id=m.user_id and g.environment=r.environment
     where p_topic='iai-pro-v3:'||r.id::text
       and r.status in ('waiting','playing') and r.expires_at>statement_timestamp()
       and g.expires_at>statement_timestamp()
   ),false)
$$;
revoke all on function iai_private.can_broadcast_v3(text) from public,anon,authenticated;
-- Schema usage only; all tables remain inaccessible to authenticated.
grant usage on schema iai_private to authenticated;
grant execute on function iai_private.can_broadcast_v3(text) to authenticated;
create policy iai_pro_v3_broadcast_read on realtime.messages for select to authenticated
using (extension='broadcast' and (select iai_private.can_broadcast_v3(realtime.topic())));
create policy iai_pro_v3_broadcast_write on realtime.messages for insert to authenticated
with check (extension='broadcast' and (select iai_private.can_broadcast_v3(realtime.topic())));
-- Private and public topics are isolated by Realtime. Do not toggle global public access.
-- Realtime caches authorization: short-lived session/token and reconnect/refresh tests
-- remain release gates; RLS alone is not instantaneous revocation.
