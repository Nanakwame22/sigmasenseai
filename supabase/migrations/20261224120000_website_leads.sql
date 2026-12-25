-- Contact and book-a-demo requests from the public website.
--
-- These used to be posted to Readdy's form service. They are now stored here
-- by the submit-lead edge function (service role). Nobody can read or write
-- the table through the API: no policies, and anon/authenticated have no
-- grants. Read it in the Supabase dashboard (Table editor -> website_leads).

create table if not exists public.website_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source text not null check (source in ('contact', 'demo')),
  name text not null check (char_length(name) between 1 and 200),
  email text not null check (char_length(email) between 3 and 254),
  company text check (char_length(company) <= 200),
  phone text check (char_length(phone) <= 50),
  job_title text check (char_length(job_title) <= 200),
  industry text check (char_length(industry) <= 100),
  team_size text check (char_length(team_size) <= 50),
  interest text check (char_length(interest) <= 100),
  preferred_date date,
  message text check (char_length(message) <= 2000),
  -- Salted hash of the sender's IP, used only for rate limiting.
  ip_hash text,
  status text not null default 'new' check (status in ('new', 'contacted', 'closed', 'spam')),
  notified_at timestamptz
);

create index if not exists website_leads_created_idx on public.website_leads (created_at desc);
create index if not exists website_leads_ip_idx on public.website_leads (ip_hash, created_at desc);
create index if not exists website_leads_email_idx on public.website_leads (lower(email), created_at desc);

alter table public.website_leads enable row level security;
revoke all on public.website_leads from public, anon, authenticated;
