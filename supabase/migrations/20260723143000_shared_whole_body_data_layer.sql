-- Shared Whole Body data layer.
--
-- Private operational data is available only through trusted server routes.
-- The anonymous role can read deliberately published content and media only.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- One-time SIWE nonces. Kept outside application memory so replay protection
-- remains correct across serverless instances and deploys.
create table if not exists public.wallet_nonces (
  nonce text primary key,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint wallet_nonces_expiry_check check (expires_at > created_at)
);

create index if not exists wallet_nonces_expires_idx
  on public.wallet_nonces (expires_at);

-- ØDIN's wallet-bound public result. Birth coordinates are deliberately not
-- persisted; claim_hash commits to the complete private browser-side reading.
create table if not exists public.dodecanic_readings (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null unique,
  claim_hash text not null unique,
  house integer not null,
  element text not null,
  archetype text not null,
  pillar text not null,
  signature text not null,
  message text not null,
  chain_id integer not null,
  bound_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint dodecanic_readings_wallet_check
    check (wallet_address = lower(wallet_address) and wallet_address ~ '^0x[0-9a-f]{40}$'),
  constraint dodecanic_readings_hash_check
    check (claim_hash ~ '^0x[0-9a-fA-F]{64}$'),
  constraint dodecanic_readings_house_check check (house between 1 and 12),
  constraint dodecanic_readings_element_check
    check (lower(element) in ('fire', 'air', 'water', 'earth', 'ether', 'aether')),
  constraint dodecanic_readings_pillar_check
    check (lower(pillar) in ('studios', 'press', 'foundation', 'presence', 'guardian')),
  constraint dodecanic_readings_chain_check check (chain_id > 0)
);

create index if not exists dodecanic_readings_house_idx
  on public.dodecanic_readings (house);
create index if not exists dodecanic_readings_element_idx
  on public.dodecanic_readings (element);
create index if not exists dodecanic_readings_pillar_idx
  on public.dodecanic_readings (pillar);
create index if not exists dodecanic_readings_bound_idx
  on public.dodecanic_readings (bound_at desc);

drop trigger if exists dodecanic_readings_set_updated_at
  on public.dodecanic_readings;
create trigger dodecanic_readings_set_updated_at
before update on public.dodecanic_readings
for each row execute function public.set_updated_at();

-- Stripe-fed Guild state. Event ordering fields prevent an older webhook from
-- overwriting a newer subscription state.
create table if not exists public.guild_memberships (
  id uuid primary key default gen_random_uuid(),
  wallet_address text not null,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status text not null default 'incomplete',
  tier text not null default 'guild',
  amount_cents integer not null default 1111,
  currency text not null default 'usd',
  started_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  canceled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  last_stripe_event_created bigint,
  last_stripe_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guild_memberships_wallet_check
    check (wallet_address = lower(wallet_address) and wallet_address ~ '^0x[0-9a-f]{40}$'),
  constraint guild_memberships_status_check check (
    status in (
      'active',
      'canceled',
      'incomplete',
      'incomplete_expired',
      'inactive',
      'past_due',
      'paused',
      'trialing',
      'unpaid'
    )
  ),
  constraint guild_memberships_amount_check check (amount_cents >= 0),
  constraint guild_memberships_currency_check check (currency ~ '^[a-z]{3}$')
);

create index if not exists guild_memberships_wallet_idx
  on public.guild_memberships (wallet_address);
create index if not exists guild_memberships_customer_idx
  on public.guild_memberships (stripe_customer_id);
create index if not exists guild_memberships_status_idx
  on public.guild_memberships (status);

drop trigger if exists guild_memberships_set_updated_at
  on public.guild_memberships;
create trigger guild_memberships_set_updated_at
before update on public.guild_memberships
for each row execute function public.set_updated_at();

-- Stripe delivers at least once. Claiming the event id makes webhook effects
-- idempotent; failed handlers remove their claim so Stripe can retry.
create table if not exists public.stripe_webhook_events (
  event_id text primary key,
  event_type text not null,
  object_id text,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz not null default now()
);

create index if not exists stripe_webhook_events_processed_idx
  on public.stripe_webhook_events (processed_at desc);

create table if not exists public.dimension_scores (
  id uuid primary key default gen_random_uuid(),
  dimension text not null,
  os_layer text not null,
  score numeric(5,4) not null,
  source text not null default 'manual',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint dimension_scores_dimension_check check (
    dimension in ('intention', 'spirit', 'time', 'physical', 'economy', 'law', 'action')
  ),
  constraint dimension_scores_layer_check check (
    os_layer in ('observer', 'tetra', 'octa', 'hexa', 'icosa', 'dodeca', 'whole_body')
  ),
  constraint dimension_scores_score_check check (score between 0 and 1)
);

create index if not exists dimension_scores_latest_idx
  on public.dimension_scores (dimension, created_at desc);

create table if not exists public.telemetry_snapshots (
  id uuid primary key default gen_random_uuid(),
  overall_coherence numeric(5,4) not null,
  dimensions jsonb not null,
  active_edges integer not null default 0,
  total_edges integer not null default 30,
  active_houses integer not null default 0,
  total_houses integer not null default 12,
  active_members integer not null default 0,
  observer_seat text not null default 'empty',
  snapshot_time timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint telemetry_coherence_check check (overall_coherence between 0 and 1),
  constraint telemetry_edges_check check (
    active_edges >= 0 and total_edges >= 0 and active_edges <= total_edges
  ),
  constraint telemetry_houses_check check (
    active_houses >= 0 and total_houses >= 0 and active_houses <= total_houses
  ),
  constraint telemetry_members_check check (active_members >= 0),
  constraint telemetry_observer_check check (observer_seat in ('empty', 'occupied'))
);

create index if not exists telemetry_snapshots_time_idx
  on public.telemetry_snapshots (snapshot_time desc);

create table if not exists public.content_publications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  body text not null,
  excerpt text,
  content_type text not null default 'post',
  pillar text,
  status text not null default 'draft',
  author_wallet text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_publications_slug_check
    check (slug = lower(slug) and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint content_publications_type_check check (
    content_type in ('post', 'page', 'article', 'announcement', 'release', 'event')
  ),
  constraint content_publications_pillar_check check (
    pillar is null or pillar in ('studios', 'press', 'foundation', 'presence', 'guardian')
  ),
  constraint content_publications_status_check check (
    status in ('draft', 'review', 'published', 'archived')
  ),
  constraint content_publications_publish_check check (
    status <> 'published' or published_at is not null
  ),
  constraint content_publications_author_check check (
    author_wallet is null
    or (
      author_wallet = lower(author_wallet)
      and author_wallet ~ '^0x[0-9a-f]{40}$'
    )
  )
);

create index if not exists content_publications_status_idx
  on public.content_publications (status);
create index if not exists content_publications_pillar_idx
  on public.content_publications (pillar);
create index if not exists content_publications_published_idx
  on public.content_publications (published_at desc);

drop trigger if exists content_publications_set_updated_at
  on public.content_publications;
create trigger content_publications_set_updated_at
before update on public.content_publications
for each row execute function public.set_updated_at();

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  wallet_address text unique,
  role text not null default 'contact',
  house integer,
  element text,
  pillar text,
  email text,
  phone text,
  bio text,
  avatar_url text,
  social_links jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint people_wallet_check check (
    wallet_address is null
    or (
      wallet_address = lower(wallet_address)
      and wallet_address ~ '^0x[0-9a-f]{40}$'
    )
  ),
  constraint people_role_check check (
    role in ('artist', 'partner', 'member', 'staff', 'contact', 'root')
  ),
  constraint people_house_check check (house is null or house between 1 and 12),
  constraint people_element_check check (
    element is null or element in ('fire', 'air', 'water', 'earth', 'ether', 'aether')
  ),
  constraint people_pillar_check check (
    pillar is null or pillar in ('studios', 'press', 'foundation', 'presence', 'guardian')
  ),
  constraint people_status_check check (status in ('active', 'inactive', 'pending'))
);

create index if not exists people_role_idx on public.people (role);
create index if not exists people_house_idx on public.people (house);
create index if not exists people_pillar_idx on public.people (pillar);

drop trigger if exists people_set_updated_at on public.people;
create trigger people_set_updated_at
before update on public.people
for each row execute function public.set_updated_at();

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist_id uuid references public.people (id) on delete set null,
  cover_art_url text,
  release_date date,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint albums_status_check check (
    status in ('draft', 'review', 'published', 'archived')
  )
);

create index if not exists albums_artist_idx on public.albums (artist_id);
create index if not exists albums_release_idx on public.albums (release_date desc);

drop trigger if exists albums_set_updated_at on public.albums;
create trigger albums_set_updated_at
before update on public.albums
for each row execute function public.set_updated_at();

create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist_id uuid references public.people (id) on delete set null,
  album_id uuid references public.albums (id) on delete set null,
  audio_url text,
  duration_seconds integer,
  isrc text unique,
  status text not null default 'draft',
  release_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tracks_duration_check check (
    duration_seconds is null or duration_seconds >= 0
  ),
  constraint tracks_status_check check (
    status in ('draft', 'review', 'published', 'archived')
  )
);

create index if not exists tracks_artist_idx on public.tracks (artist_id);
create index if not exists tracks_album_idx on public.tracks (album_id);
create index if not exists tracks_release_idx on public.tracks (release_date desc);

drop trigger if exists tracks_set_updated_at on public.tracks;
create trigger tracks_set_updated_at
before update on public.tracks
for each row execute function public.set_updated_at();

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  video_url text not null,
  thumbnail_url text,
  duration_seconds integer,
  pillar text,
  status text not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint videos_duration_check check (
    duration_seconds is null or duration_seconds >= 0
  ),
  constraint videos_pillar_check check (
    pillar is null or pillar in ('studios', 'press', 'foundation', 'presence', 'guardian')
  ),
  constraint videos_status_check check (
    status in ('draft', 'review', 'published', 'archived')
  ),
  constraint videos_publish_check check (
    status <> 'published' or published_at is not null
  )
);

create index if not exists videos_pillar_idx on public.videos (pillar);
create index if not exists videos_published_idx on public.videos (published_at desc);

drop trigger if exists videos_set_updated_at on public.videos;
create trigger videos_set_updated_at
before update on public.videos
for each row execute function public.set_updated_at();

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  amount_cents integer not null,
  currency text not null default 'usd',
  person_id uuid references public.people (id) on delete set null,
  description text,
  stripe_ref text unique,
  status text not null default 'pending',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transactions_type_check check (
    type in ('income', 'expense', 'royalty', 'membership', 'distribution', 'refund')
  ),
  constraint transactions_amount_check check (amount_cents >= 0),
  constraint transactions_currency_check check (currency ~ '^[a-z]{3}$'),
  constraint transactions_status_check check (
    status in ('pending', 'settled', 'disputed', 'failed', 'refunded')
  )
);

create index if not exists transactions_type_idx on public.transactions (type);
create index if not exists transactions_person_idx on public.transactions (person_id);
create index if not exists transactions_created_idx
  on public.transactions (created_at desc);

drop trigger if exists transactions_set_updated_at on public.transactions;
create trigger transactions_set_updated_at
before update on public.transactions
for each row execute function public.set_updated_at();

create table if not exists public.royalty_splits (
  id uuid primary key default gen_random_uuid(),
  track_id uuid references public.tracks (id) on delete cascade,
  album_id uuid references public.albums (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  percentage numeric(5,2) not null,
  created_at timestamptz not null default now(),
  constraint royalty_splits_target_check check (
    (track_id is not null and album_id is null)
    or (track_id is null and album_id is not null)
  ),
  constraint royalty_splits_percentage_check check (
    percentage > 0 and percentage <= 100
  )
);

create unique index if not exists royalty_splits_track_person_idx
  on public.royalty_splits (track_id, person_id)
  where track_id is not null;
create unique index if not exists royalty_splits_album_person_idx
  on public.royalty_splits (album_id, person_id)
  where album_id is not null;
create index if not exists royalty_splits_person_idx
  on public.royalty_splits (person_id);

create table if not exists public.deployment_logs (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'content',
  status text not null default 'pending',
  triggered_by text,
  notes text,
  vercel_deployment_id text,
  created_at timestamptz not null default now(),
  constraint deployment_logs_type_check check (
    type in ('content', 'media', 'full', 'emergency')
  ),
  constraint deployment_logs_status_check check (
    status in ('pending', 'deploying', 'success', 'failed')
  )
);

create index if not exists deployment_logs_created_idx
  on public.deployment_logs (created_at desc);

-- Private tables are server-only. RLS with no client policies is intentional.
alter table public.wallet_nonces enable row level security;
alter table public.dodecanic_readings enable row level security;
alter table public.guild_memberships enable row level security;
alter table public.stripe_webhook_events enable row level security;
alter table public.dimension_scores enable row level security;
alter table public.telemetry_snapshots enable row level security;
alter table public.people enable row level security;
alter table public.transactions enable row level security;
alter table public.royalty_splits enable row level security;
alter table public.deployment_logs enable row level security;

-- The public app can read only explicitly published, currently available rows.
alter table public.content_publications enable row level security;
alter table public.albums enable row level security;
alter table public.tracks enable row level security;
alter table public.videos enable row level security;

drop policy if exists content_publications_public_read
  on public.content_publications;
create policy content_publications_public_read
on public.content_publications
for select
to anon, authenticated
using (
  status = 'published'
  and published_at is not null
  and published_at <= now()
);

drop policy if exists albums_public_read on public.albums;
create policy albums_public_read
on public.albums
for select
to anon, authenticated
using (
  status = 'published'
  and (release_date is null or release_date <= current_date)
);

drop policy if exists tracks_public_read on public.tracks;
create policy tracks_public_read
on public.tracks
for select
to anon, authenticated
using (
  status = 'published'
  and (release_date is null or release_date <= current_date)
);

drop policy if exists videos_public_read on public.videos;
create policy videos_public_read
on public.videos
for select
to anon, authenticated
using (
  status = 'published'
  and published_at is not null
  and published_at <= now()
);

revoke all on table public.wallet_nonces from anon, authenticated;
revoke all on table public.dodecanic_readings from anon, authenticated;
revoke all on table public.guild_memberships from anon, authenticated;
revoke all on table public.stripe_webhook_events from anon, authenticated;
revoke all on table public.dimension_scores from anon, authenticated;
revoke all on table public.telemetry_snapshots from anon, authenticated;
revoke all on table public.people from anon, authenticated;
revoke all on table public.transactions from anon, authenticated;
revoke all on table public.royalty_splits from anon, authenticated;
revoke all on table public.deployment_logs from anon, authenticated;

revoke all on table public.content_publications from anon, authenticated;
revoke all on table public.albums from anon, authenticated;
revoke all on table public.tracks from anon, authenticated;
revoke all on table public.videos from anon, authenticated;
grant select on table public.content_publications to anon, authenticated;
grant select on table public.albums to anon, authenticated;
grant select on table public.tracks to anon, authenticated;
grant select on table public.videos to anon, authenticated;

-- Close two legacy broad-authenticated policies before this repository becomes
-- the shared production baseline.
drop policy if exists "Authenticated can manage projects" on public.projects;
drop policy if exists "Authenticated can read revenue" on public.revenue_entries;

drop policy if exists projects_owner_staff_read on public.projects;
create policy projects_owner_staff_read
on public.projects
for select
to authenticated
using (
  artist_id = auth.uid()
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
);

drop policy if exists projects_owner_staff_insert on public.projects;
create policy projects_owner_staff_insert
on public.projects
for insert
to authenticated
with check (
  artist_id = auth.uid()
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
);

drop policy if exists projects_owner_staff_update on public.projects;
create policy projects_owner_staff_update
on public.projects
for update
to authenticated
using (
  artist_id = auth.uid()
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
)
with check (
  artist_id = auth.uid()
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
);

drop policy if exists projects_owner_staff_delete on public.projects;
create policy projects_owner_staff_delete
on public.projects
for delete
to authenticated
using (
  artist_id = auth.uid()
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
);

drop policy if exists revenue_owner_staff_read on public.revenue_entries;
create policy revenue_owner_staff_read
on public.revenue_entries
for select
to authenticated
using (
  exists (
    select 1
    from public.projects
    where projects.id = revenue_entries.project_id
      and projects.artist_id = auth.uid()
  )
  or exists (
    select 1
    from public.users
    where users.id = auth.uid()
      and users.role in ('ADMIN', 'FOUNDER')
  )
);

comment on table public.dodecanic_readings is
  'Wallet-bound public ØDIN results. Birth coordinates are never stored.';
comment on table public.dimension_scores is
  'Private raw Observer telemetry. Expose only curated aggregates through server routes.';

notify pgrst, 'reload schema';
