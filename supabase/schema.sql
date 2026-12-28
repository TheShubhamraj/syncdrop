-- Run once in a new Supabase project. All writes go through the server.
create table public.rooms (
 id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{2,79}$'),
 content text not null default '' check (char_length(content)<=100000),
 language text not null default 'plaintext',
 revision integer not null default 0,
 updated_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 deleting boolean not null default false
);
create table public.room_members (
 room_id text references public.rooms on delete cascade,
 user_id uuid references auth.users on delete cascade,
 last_seen timestamptz not null default now(),
 primary key(room_id,user_id)
);
create table public.attachments (
 id uuid primary key,
 room_id text not null references public.rooms on delete cascade,
 file_name text not null check(char_length(file_name) between 1 and 200),
 file_type text not null check(file_type in ('image/png','image/jpeg','image/webp','application/pdf')),
 file_size integer not null check(file_size between 1 and 5242880),
 file_path text not null unique,
 uploaded_by uuid references auth.users on delete set null,
 created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','ready','deleted'))
);
create index on public.attachments(room_id,state);
create index on public.rooms(expires_at);
create table public.sd_rates (key text primary key, hits integer not null, window_start timestamptz not null);
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.attachments enable row level security;
alter table public.sd_rates enable row level security;
revoke all on public.rooms,public.room_members,public.attachments,public.sd_rates from anon,authenticated;
grant select on public.rooms,public.room_members,public.attachments to authenticated;
create policy own_membership on public.room_members for select to authenticated using (user_id=auth.uid());
create policy member_room on public.rooms for select to authenticated using (
 expires_at>now() and not deleting and exists(select 1 from public.room_members m where m.room_id=rooms.id and m.user_id=auth.uid())
);
create policy member_attachment on public.attachments for select to authenticated using (
 exists(select 1 from public.rooms r where r.id=attachments.room_id)
);
alter publication supabase_realtime add table public.rooms,public.attachments;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('room-files','room-files',false,5242880,array['image/png','image/jpeg','image/webp','application/pdf'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- No client storage policies: short-lived signed URLs issued by service role.
create function public.sd_join(p_room text,p_user uuid) returns void language plpgsql set search_path='' as $$
begin
 insert into public.rooms(id) values(p_room) on conflict do nothing;
 perform 1 from public.rooms where id=p_room and expires_at>now() and not deleting for update;
 if not found then raise exception 'room expired'; end if;
 insert into public.room_members(room_id,user_id) values(p_room,p_user)
 on conflict(room_id,user_id) do update set last_seen=now();
end;$$;
create function public.sd_rate(p_key text,p_limit integer) returns void language plpgsql set search_path='' as $$
declare n integer;
begin
 insert into public.sd_rates(key,hits,window_start) values(p_key,1,now())
 on conflict(key) do update set hits=case when public.sd_rates.window_start<now()-interval '1 minute' then 1 else public.sd_rates.hits+1 end,
 window_start=case when public.sd_rates.window_start<now()-interval '1 minute' then now() else public.sd_rates.window_start end
 returning hits into n;
 if n>p_limit then raise exception 'rate limit'; end if;
end;$$;
create function public.sd_reserve(p_id uuid,p_room text,p_user uuid,p_name text,p_type text,p_size integer,p_path text) returns void language plpgsql set search_path='' as $$
declare n integer; sz bigint;
begin
 perform 1 from public.rooms where id=p_room and expires_at>now() and not deleting for update;
 if not found then raise exception 'room expired'; end if;
 if not exists(select 1 from public.room_members where room_id=p_room and user_id=p_user) then raise exception 'not a member'; end if;
 select count(*),coalesce(sum(file_size),0) into n,sz from public.attachments where room_id=p_room and state in ('ready','pending');
 if n>=10 or sz+p_size>26214400 then raise exception 'quota'; end if;
 insert into public.attachments(id,room_id,file_name,file_type,file_size,file_path,uploaded_by)
 values(p_id,p_room,p_name,p_type,p_size,p_path,p_user);
end;$$;
create function public.sd_complete(p_room text,p_id uuid,p_user uuid) returns void language plpgsql set search_path='' as $$
begin
 perform 1 from public.rooms where id=p_room and expires_at>now() and not deleting for update;
 if not found then raise exception 'room expired'; end if;
 update public.attachments set state='ready' where id=p_id and room_id=p_room and uploaded_by=p_user and state='pending' and created_at>now()-interval '2 hours';
 if not found then raise exception 'upload expired'; end if;
 update public.rooms set expires_at=now()+interval '24 hours',updated_at=now() where id=p_room;
end;$$;
create function public.sd_claim_cleanup() returns table(id text) language plpgsql set search_path='' as $$
begin
 delete from public.sd_rates where window_start<now()-interval '1 day';
 return query update public.rooms r set deleting=true where r.id in (
 select x.id from public.rooms x where x.expires_at<=now() and not exists(
 select 1 from public.attachments a where a.room_id=x.id and a.state='pending' and a.created_at>now()-interval '130 minutes')
 order by x.expires_at limit 50 for update skip locked
 ) returning r.id;
end;$$;
revoke execute on function public.sd_join(text,uuid),public.sd_rate(text,integer),public.sd_reserve(uuid,text,uuid,text,text,integer,text),public.sd_complete(text,uuid,uuid),public.sd_claim_cleanup() from public,anon,authenticated;
grant execute on function public.sd_join(text,uuid),public.sd_rate(text,integer),public.sd_reserve(uuid,text,uuid,text,text,integer,text),public.sd_complete(text,uuid,uuid),public.sd_claim_cleanup() to service_role;
