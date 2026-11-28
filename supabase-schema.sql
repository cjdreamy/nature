-- One anonymous, shared board for CJ and Val. No Supabase Auth or app server.
-- Run once in the Supabase SQL Editor; copy the board UUID it prints into
-- supabase-config.js. These policies intentionally allow anon access.

create extension if not exists pgcrypto;

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'The Memory Wall — CJ × VAL',
  created_at timestamptz not null default now()
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  caption text not null check (char_length(caption) between 1 and 500),
  image_path text,
  creator_name text not null default 'CJ' check (char_length(creator_name) between 1 and 40),
  x_position numeric(5,2) not null default 10 check (x_position between 0 and 100),
  y_position numeric(5,2) not null default 8 check (y_position between 0 and 100),
  rotation numeric(4,2) not null default 0 check (rotation between -9 and 9),
  card_color text not null default 'cream' check (card_color in ('cream','sage','rose','sunshine')),
  created_at timestamptz not null default now(),
  unique (id, board_id)
);

create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  memory_a_id uuid not null,
  memory_b_id uuid not null,
  created_at timestamptz not null default now(),
  check (memory_a_id <> memory_b_id),
  foreign key (memory_a_id, board_id) references public.memories(id, board_id) on delete cascade,
  foreign key (memory_b_id, board_id) references public.memories(id, board_id) on delete cascade,
  unique (board_id, memory_a_id, memory_b_id)
);

-- Harmless if this script replaces an earlier Auth-based draft of the schema.
alter table public.memories drop column if exists created_by;
alter table public.connections drop column if exists created_by;

create index if not exists memories_board_created_idx on public.memories(board_id, created_at);
create index if not exists connections_board_idx on public.connections(board_id);

alter table public.boards enable row level security;
alter table public.memories enable row level security;
alter table public.connections enable row level security;

grant select, insert, update, delete on public.boards, public.memories, public.connections to anon;

drop policy if exists "public anonymous board access" on public.boards;
create policy "public anonymous board access" on public.boards for all to anon
  using (true) with check (true);
drop policy if exists "public anonymous memory access" on public.memories;
create policy "public anonymous memory access" on public.memories for all to anon
  using (true) with check (true);
drop policy if exists "public anonymous connection access" on public.connections;
create policy "public anonymous connection access" on public.connections for all to anon
  using (true) with check (true);

insert into public.boards (title)
select 'The Memory Wall — CJ × VAL'
where not exists (select 1 from public.boards where title = 'The Memory Wall — CJ × VAL');

-- Photos are intentionally public so the static page can render them directly.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memories', 'memories', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "anonymous memory photo access" on storage.objects;
create policy "anonymous memory photo access" on storage.objects for all to anon
  using (bucket_id = 'memories')
  with check (bucket_id = 'memories');
