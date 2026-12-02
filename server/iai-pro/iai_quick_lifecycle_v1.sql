-- IAI-only queue and room lifecycle. No change to shared Realtime configuration.
create table iai_private.quick_queue (
 user_id uuid primary key references auth.users(id) on delete cascade,
 environment text not null check(environment in ('Sandbox','Production')),
 queued_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 matched_room uuid references iai_private.rooms(id) on delete cascade
);
alter table iai_private.quick_queue enable row level security;
revoke all on iai_private.quick_queue from public,anon,authenticated;
grant select,insert,update,delete on iai_private.quick_queue to service_role;
create index iai_quick_queue_waiting on iai_private.quick_queue(environment,queued_at) where matched_room is null;
create function public.iai_quick_v1(p_user uuid,p_env text,p_code text,p_cancel boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q iai_private.quick_queue%rowtype; peer uuid; r iai_private.rooms%rowtype;
begin
 if p_user is null or p_env is null or p_env not in ('Sandbox','Production') or p_cancel is null or (not p_cancel and (p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{8}$')) then return jsonb_build_object('allowed',false,'reason','INVALID'); end if;
 -- Serialize all queue allocation within IAI, not other games. Short transaction.
 perform pg_advisory_xact_lock(746312031::bigint);
 select * into q from iai_private.quick_queue where user_id=p_user;
 if p_cancel then
   if q.matched_room is not null and exists(select 1 from iai_private.rooms where id=q.matched_room and status<>'closed' and expires_at>clock_timestamp()) then return jsonb_build_object('allowed',false,'reason','ALREADY_MATCHED'); end if;
   delete from iai_private.quick_queue where user_id=p_user and environment=p_env;
   return jsonb_build_object('allowed',true,'status','cancelled');
 end if;
 if not exists(select 1 from iai_private.pro_grants g where g.user_id=p_user and g.environment=p_env and g.expires_at>clock_timestamp()) then return jsonb_build_object('allowed',false,'reason','PRO_REQUIRED'); end if;
 if q.matched_room is not null then
   select * into r from iai_private.rooms where id=q.matched_room and environment=p_env and expires_at>clock_timestamp() and status<>'closed';
   if found then return jsonb_build_object('allowed',true,'status','matched','room_id',r.id,'capacity',2,'host',r.host_id=p_user); end if;
 end if;
 insert into iai_private.quick_queue(user_id,environment,expires_at) values(p_user,p_env,clock_timestamp()+interval '30 seconds')
 on conflict(user_id) do update set environment=excluded.environment, expires_at=excluded.expires_at,matched_room=null,
 queued_at=case when iai_private.quick_queue.environment=excluded.environment and iai_private.quick_queue.matched_room is null and iai_private.quick_queue.expires_at>clock_timestamp() then iai_private.quick_queue.queued_at else clock_timestamp() end;
 select w.user_id into peer from iai_private.quick_queue w join iai_private.pro_grants g on g.user_id=w.user_id and g.environment=w.environment
 where w.environment=p_env and w.user_id<>p_user and w.matched_room is null and w.expires_at>clock_timestamp() and g.expires_at>clock_timestamp()
 order by w.queued_at,w.user_id limit 1;
 if peer is null then return jsonb_build_object('allowed',true,'status','waiting'); end if;
 insert into iai_private.rooms(mode,capacity,environment,host_id,invite_code) values('quick',2,p_env,peer,p_code) returning * into r;
 insert into iai_private.members(room_id,user_id) values(r.id,p_user),(r.id,peer);
 update iai_private.quick_queue set matched_room=r.id,expires_at=r.expires_at where user_id in (p_user,peer);
 return jsonb_build_object('allowed',true,'status','matched','room_id',r.id,'capacity',2,'host',false);
exception when unique_violation then return jsonb_build_object('allowed',false,'reason','CODE_CONFLICT');
end $$;
revoke all on function public.iai_quick_v1(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.iai_quick_v1(uuid,text,text,boolean) to service_role;

create function public.iai_room_state_v1(p_user uuid,p_room uuid,p_env text,p_action text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r iai_private.rooms%rowtype; n int;
begin
 if p_user is null or p_room is null or p_env is null or p_env not in ('Sandbox','Production') or p_action is null or p_action not in ('status','start','close') then return jsonb_build_object('allowed',false,'reason','INVALID'); end if;
 select * into r from iai_private.rooms where id=p_room and environment=p_env for update;
 if not found or not exists(select 1 from iai_private.members m where m.room_id=p_room and m.user_id=p_user) then return jsonb_build_object('allowed',false,'reason','ROOM_UNAVAILABLE'); end if;
 if r.status='closed' or r.expires_at<=clock_timestamp() then return jsonb_build_object('allowed',false,'reason','ROOM_UNAVAILABLE'); end if;
 if p_action='close' then
   -- Any participant may abort their match; never continue with a missing human.
   update iai_private.rooms set status='closed' where id=p_room;
   return jsonb_build_object('allowed',true,'status','closed');
 end if;
 if not exists(select 1 from iai_private.pro_grants g where g.user_id=p_user and g.environment=p_env and g.expires_at>clock_timestamp()) then return jsonb_build_object('allowed',false,'reason','PRO_REQUIRED'); end if;
 select count(*) into n from iai_private.members where room_id=p_room;
 if p_action='start' then
   if r.host_id<>p_user then return jsonb_build_object('allowed',false,'reason','HOST_REQUIRED'); end if;
   if r.status<>'waiting' or n<>r.capacity or exists(select 1 from iai_private.members m where m.room_id=p_room and not exists(select 1 from iai_private.pro_grants g where g.user_id=m.user_id and g.environment=p_env and g.expires_at>clock_timestamp())) then return jsonb_build_object('allowed',false,'reason','NOT_READY'); end if;
   update iai_private.rooms set status='playing' where id=p_room;
   r.status:='playing';
 end if;
 return jsonb_build_object('allowed',true,'status',r.status,'count',n,'capacity',r.capacity,'host',r.host_id=p_user);
end $$;
revoke all on function public.iai_room_state_v1(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.iai_room_state_v1(uuid,uuid,text,text) to service_role;
