-- IAI only. No global Realtime settings or other game objects are modified.
create schema iai_private;
revoke all on schema iai_private from public, anon, authenticated;
grant usage on schema iai_private to service_role;
create table iai_private.pro_grants (
 user_id uuid primary key references auth.users(id) on delete cascade,
 original_transaction_id text not null unique check(original_transaction_id ~ '^[0-9]{1,32}$'),
 environment text not null check(environment in ('Sandbox','Production')),
 expires_at timestamptz not null
);
create table iai_private.rooms (
 id uuid primary key default gen_random_uuid(),
 mode text not null check(mode in ('quick','room')),
 capacity int not null check(capacity between 2 and 4),
 environment text not null check(environment in ('Sandbox','Production')),
 host_id uuid not null references auth.users(id) on delete cascade,
 invite_code text not null unique check(invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
 expires_at timestamptz not null default now()+interval '10 minutes',
 status text not null default 'waiting' check(status in ('waiting','playing','closed')),
 check(mode <> 'quick' or capacity=2)
);
create table iai_private.members (
 room_id uuid not null references iai_private.rooms(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 primary key(room_id,user_id)
);
alter table iai_private.pro_grants enable row level security;
alter table iai_private.rooms enable row level security;
alter table iai_private.members enable row level security;
revoke all on all tables in schema iai_private from public, anon, authenticated;
grant select,insert,update,delete on all tables in schema iai_private to service_role;
-- Only trusted backend invokes this; no self-service purchase claims.
create function public.iai_admit_v1(p_user uuid,p_mode text,p_capacity int,p_code text,p_env text,p_create boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r iai_private.rooms%rowtype; n int;
begin
 if p_user is null or p_env is null or p_env not in ('Sandbox','Production') or p_mode is null or p_mode not in ('quick','room') or p_capacity is null or p_capacity not between 2 and 4 or (p_mode='quick' and p_capacity<>2) or p_code is null or p_code !~ '^[A-HJ-NP-Z2-9]{8}$' or p_create is null then return jsonb_build_object('allowed',false,'reason','INVALID'); end if;
 if not exists(select 1 from iai_private.pro_grants g where g.user_id=p_user and g.environment=p_env and g.expires_at>clock_timestamp()) then return jsonb_build_object('allowed',false,'reason','PRO_REQUIRED'); end if;
 if p_create then
   insert into iai_private.rooms(mode,capacity,environment,host_id,invite_code) values(p_mode,p_capacity,p_env,p_user,p_code) returning * into r;
 else
   select * into r from iai_private.rooms where invite_code=p_code and environment=p_env and mode=p_mode for update;
   if not found or r.status<>'waiting' or r.expires_at<=clock_timestamp() then return jsonb_build_object('allowed',false,'reason','ROOM_UNAVAILABLE'); end if;
 end if;
 if not exists(select 1 from iai_private.members m where m.room_id=r.id and m.user_id=p_user) then
   select count(*) into n from iai_private.members m where m.room_id=r.id;
   if n>=r.capacity then return jsonb_build_object('allowed',false,'reason','FULL'); end if;
   insert into iai_private.members(room_id,user_id) values(r.id,p_user);
 end if;
 return jsonb_build_object('allowed',true,'room_id',r.id,'capacity',r.capacity);
exception when unique_violation then return jsonb_build_object('allowed',false,'reason','CODE_CONFLICT');
end $$;
revoke all on function public.iai_admit_v1(uuid,text,int,text,text,boolean) from public,anon,authenticated;
grant execute on function public.iai_admit_v1(uuid,text,int,text,text,boolean) to service_role;
-- No Realtime grants until the signed-purchase endpoint, client and session lifecycle are complete.
