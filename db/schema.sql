-- AMBA Signup Play target schema for Postgres + PostgREST v16.
-- The MVP JSON store mirrors these tables; this file is the migration contract.

create schema if not exists exposed;
create extension if not exists pgcrypto;

create table if not exists exposed.communities (
  id text primary key,
  hostnames text[] not null default '{}',
  name text not null,
  signup_policy text not null check (signup_policy in ('open', 'members_only')),
  host_approval_mode text not null default 'self_serve' check (host_approval_mode in ('self_serve', 'approval_required')),
  branding jsonb not null default '{}',
  oauth jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists exposed.users (
  id text primary key default 'user_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  email text not null,
  handle text not null,
  roles text[] not null default '{member}',
  auth_providers text[] not null default '{}',
  password_hash text,
  player_password_hash text,
  guest boolean not null default false,
  guest_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, email),
  unique (community_id, handle)
);

create table if not exists exposed.adventures (
  id text primary key default 'adv_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  owner_user_id text not null references exposed.users(id) on delete cascade,
  slug text not null,
  title text not null,
  subtitle text not null default '',
  hook text not null default '',
  setup_source text not null check (setup_source in ('manual', 'connect')),
  amba_module_id text not null default '',
  syndication_url text not null default '',
  player_hook_url text not null default '',
  status text not null default 'live' check (status in ('live', 'pending_approval', 'rejected_preview')),
  approval_status text not null default 'approved' check (approval_status in ('approved', 'pending', 'rejected')),
  submitted_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by_user_id text references exposed.users(id),
  rejected_at timestamptz,
  page_flags jsonb not null default '{}',
  quotas jsonb not null default '{}',
  providers jsonb not null default '{}',
  signup_settings jsonb not null default '{"playerPasswordRequired": false}',
  target_players integer not null default 4,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, owner_user_id),
  unique (community_id, owner_user_id, slug)
);

create table if not exists exposed.times (
  id text primary key default 'time_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  label text not null,
  date date,
  time text,
  timezone text not null default 'Pacific',
  cap integer not null default 4,
  signups_disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists exposed.signups (
  id text primary key default 'signup_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  user_id text not null references exposed.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (adventure_id, user_id)
);

create table if not exists exposed.votes (
  id text primary key default 'vote_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  time_id text not null references exposed.times(id) on delete cascade,
  user_id text not null references exposed.users(id) on delete cascade,
  vote text not null check (vote in ('yes', 'maybe', 'no')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (time_id, user_id)
);

create table if not exists exposed.questionnaires (
  id text primary key default 'questionnaire_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  questions jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (adventure_id)
);

create table if not exists exposed.questionnaire_responses (
  id text primary key default 'qr_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  user_id text not null references exposed.users(id) on delete cascade,
  answers jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (adventure_id, user_id)
);

create table if not exists exposed.pages (
  id text primary key default 'page_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  slot text not null,
  title text not null,
  sort integer not null default 0,
  format text not null check (format in ('html', 'markdown')),
  body text not null default '',
  provider text not null default 'generic',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists exposed.page_templates (
  id text primary key,
  community_id text references exposed.communities(id) on delete cascade,
  slot text not null,
  provider text not null default 'generic',
  title text not null,
  format text not null check (format in ('html', 'markdown')),
  body text not null default ''
);

create table if not exists exposed.files (
  id text primary key default 'file_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  owner_user_id text not null references exposed.users(id) on delete cascade,
  name text not null,
  mime text not null default 'application/octet-stream',
  bytes bigint not null default 0,
  storage_key text not null,
  created_at timestamptz not null default now()
);

create table if not exists exposed.tool_bindings (
  id text primary key default 'tool_' || replace(gen_random_uuid()::text, '-', ''),
  community_id text not null references exposed.communities(id) on delete cascade,
  adventure_id text not null references exposed.adventures(id) on delete cascade,
  slot text not null check (slot in ('vtt', 'character', 'combat')),
  provider text not null default 'generic',
  config jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (adventure_id, slot)
);

alter table exposed.communities enable row level security;
alter table exposed.users enable row level security;
alter table exposed.adventures enable row level security;
alter table exposed.times enable row level security;
alter table exposed.signups enable row level security;
alter table exposed.votes enable row level security;
alter table exposed.questionnaires enable row level security;
alter table exposed.questionnaire_responses enable row level security;
alter table exposed.pages enable row level security;
alter table exposed.files enable row level security;
alter table exposed.tool_bindings enable row level security;

-- PostgREST JWT claims expected from the Node gateway:
-- request.jwt.claim.community_id
-- request.jwt.claim.user_id
-- request.jwt.claim.roles

create policy tenant_read_communities on exposed.communities
  for select using (id = current_setting('request.jwt.claim.community_id', true));

create policy tenant_rows_adventures on exposed.adventures
  using (community_id = current_setting('request.jwt.claim.community_id', true))
  with check (community_id = current_setting('request.jwt.claim.community_id', true));

-- Repeat the community_id predicate for other tenant tables. Writes that require GM or
-- super-admin rights should additionally check roles and owner_user_id through helper
-- SQL functions when PostgREST is enabled.






