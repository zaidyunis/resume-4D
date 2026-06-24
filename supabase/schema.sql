-- Resume Tailor schema for Supabase.
-- Run this in the Supabase SQL editor (or via the CLI) once per project.
--
-- It creates the per-user tables for content files and tailoring jobs and locks
-- them down with Row Level Security so each user can only read and write their
-- own rows. Email/password auth is enabled separately in the Auth settings.

-- Content pool: extracted text from the user's uploaded resume/content files.
create table if not exists public.content_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  type text,
  content text not null default '',
  created_at timestamptz not null default now()
);

-- Tailoring jobs: one row per generated resume, with enough to restore the
-- result view and re-download the DOCX without calling the model again.
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Tailored resume',
  job_posting text,
  hard_keywords jsonb not null default '[]'::jsonb,
  soft_keywords jsonb not null default '[]'::jsonb,
  preview_text text,
  docx_base64 text,
  created_at timestamptz not null default now()
);

create index if not exists content_files_user_id_idx on public.content_files (user_id, created_at);
create index if not exists jobs_user_id_idx on public.jobs (user_id, created_at desc);

-- Row Level Security.
alter table public.content_files enable row level security;
alter table public.jobs enable row level security;

drop policy if exists "content_files owner access" on public.content_files;
create policy "content_files owner access" on public.content_files
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "jobs owner access" on public.jobs;
create policy "jobs owner access" on public.jobs
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
