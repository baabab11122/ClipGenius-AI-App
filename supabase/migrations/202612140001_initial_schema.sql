create extension if not exists pgcrypto;

create type public.platform_type as enum ('youtube', 'twitch', 'kick');
create type public.project_status as enum (
  'uploading',
  'queued',
  'downloading',
  'analyzing',
  'rendering',
  'completed',
  'failed'
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_url text not null,
  platform public.platform_type not null,
  source_title text,
  source_creator text,
  source_thumbnail_url text,
  requested_clip_duration integer not null check (requested_clip_duration in (15, 30, 45, 60)),
  status public.project_status not null default 'uploading',
  progress integer not null default 0 check (progress between 0 and 100),
  clip_count integer not null default 0 check (clip_count between 0 and 30),
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  failed_at timestamptz
);

create table public.clips (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null,
  virality_score integer not null check (virality_score between 1 and 100),
  start_seconds numeric not null check (start_seconds >= 0),
  end_seconds numeric not null check (end_seconds > start_seconds),
  duration_seconds integer not null check (duration_seconds > 0),
  caption_text text not null default '',
  storage_path text not null unique,
  created_at timestamptz not null default now()
);

create index projects_user_created_idx on public.projects (user_id, created_at desc);
create index clips_project_score_idx on public.clips (project_id, virality_score desc);
create index clips_user_created_idx on public.clips (user_id, created_at desc);

alter table public.projects enable row level security;
alter table public.clips enable row level security;

create policy "Users read their own projects"
  on public.projects for select
  using (auth.uid() = user_id);

create policy "Users read their own clips"
  on public.clips for select
  using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('source-videos', 'source-videos', false, 52428800, array['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v']),
  ('generated-clips', 'generated-clips', false, 52428800, array['video/mp4'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users upload their own source videos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'source-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users read their own source videos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'source-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users read their own generated clips"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'generated-clips'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
