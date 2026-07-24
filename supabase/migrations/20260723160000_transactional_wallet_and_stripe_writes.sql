-- Transactional server-only write primitives for wallet binding and Stripe.
-- These close race windows that cannot be closed with separate REST requests.

create or replace function public.bind_dodecanic_reading(
  p_nonce text,
  p_wallet_address text,
  p_claim_hash text,
  p_house integer,
  p_element text,
  p_archetype text,
  p_pillar text,
  p_signature text,
  p_message text,
  p_chain_id integer,
  p_bound_at timestamptz
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  consumed_nonce text;
begin
  update public.wallet_nonces
  set used_at = now()
  where nonce = p_nonce
    and used_at is null
    and expires_at > now()
  returning nonce into consumed_nonce;

  if consumed_nonce is null then
    return false;
  end if;

  insert into public.dodecanic_readings (
    wallet_address,
    claim_hash,
    house,
    element,
    archetype,
    pillar,
    signature,
    message,
    chain_id,
    bound_at
  )
  values (
    p_wallet_address,
    p_claim_hash,
    p_house,
    p_element,
    p_archetype,
    p_pillar,
    p_signature,
    p_message,
    p_chain_id,
    p_bound_at
  )
  on conflict (wallet_address)
  do update set
    claim_hash = excluded.claim_hash,
    house = excluded.house,
    element = excluded.element,
    archetype = excluded.archetype,
    pillar = excluded.pillar,
    signature = excluded.signature,
    message = excluded.message,
    chain_id = excluded.chain_id,
    bound_at = excluded.bound_at;

  return true;
end;
$$;

revoke all on function public.bind_dodecanic_reading(
  text,
  text,
  text,
  integer,
  text,
  text,
  text,
  text,
  text,
  integer,
  timestamptz
) from public, anon, authenticated;
grant execute on function public.bind_dodecanic_reading(
  text,
  text,
  text,
  integer,
  text,
  text,
  text,
  text,
  text,
  integer,
  timestamptz
) to service_role;

alter table public.transactions
  add column if not exists last_stripe_event_created bigint,
  add column if not exists last_stripe_event_id text;

create or replace function public.upsert_guild_membership_from_stripe(
  p_wallet_address text,
  p_stripe_customer_id text,
  p_stripe_subscription_id text,
  p_status text,
  p_tier text,
  p_amount_cents integer,
  p_currency text,
  p_started_at timestamptz,
  p_current_period_start timestamptz,
  p_current_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_canceled_at timestamptz,
  p_metadata jsonb,
  p_event_created bigint,
  p_event_id text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  applied boolean;
begin
  insert into public.guild_memberships (
    wallet_address,
    stripe_customer_id,
    stripe_subscription_id,
    status,
    tier,
    amount_cents,
    currency,
    started_at,
    current_period_start,
    current_period_end,
    cancel_at_period_end,
    canceled_at,
    metadata,
    last_stripe_event_created,
    last_stripe_event_id
  )
  values (
    p_wallet_address,
    p_stripe_customer_id,
    p_stripe_subscription_id,
    p_status,
    p_tier,
    p_amount_cents,
    p_currency,
    p_started_at,
    p_current_period_start,
    p_current_period_end,
    p_cancel_at_period_end,
    p_canceled_at,
    coalesce(p_metadata, '{}'::jsonb),
    p_event_created,
    p_event_id
  )
  on conflict (stripe_subscription_id)
  do update set
    wallet_address = excluded.wallet_address,
    stripe_customer_id = excluded.stripe_customer_id,
    status = excluded.status,
    tier = excluded.tier,
    amount_cents = excluded.amount_cents,
    currency = excluded.currency,
    started_at = excluded.started_at,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    canceled_at = excluded.canceled_at,
    metadata = public.guild_memberships.metadata || excluded.metadata,
    last_stripe_event_created = excluded.last_stripe_event_created,
    last_stripe_event_id = excluded.last_stripe_event_id
  where public.guild_memberships.last_stripe_event_created is null
    or excluded.last_stripe_event_created >=
      public.guild_memberships.last_stripe_event_created
  returning true into applied;

  return coalesce(applied, false);
end;
$$;

revoke all on function public.upsert_guild_membership_from_stripe(
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  timestamptz,
  timestamptz,
  timestamptz,
  boolean,
  timestamptz,
  jsonb,
  bigint,
  text
) from public, anon, authenticated;
grant execute on function public.upsert_guild_membership_from_stripe(
  text,
  text,
  text,
  text,
  text,
  integer,
  text,
  timestamptz,
  timestamptz,
  timestamptz,
  boolean,
  timestamptz,
  jsonb,
  bigint,
  text
) to service_role;

create or replace function public.upsert_transaction_from_stripe(
  p_type text,
  p_amount_cents integer,
  p_currency text,
  p_description text,
  p_stripe_ref text,
  p_status text,
  p_metadata jsonb,
  p_event_created bigint,
  p_event_id text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  applied boolean;
begin
  insert into public.transactions (
    type,
    amount_cents,
    currency,
    description,
    stripe_ref,
    status,
    metadata,
    last_stripe_event_created,
    last_stripe_event_id
  )
  values (
    p_type,
    p_amount_cents,
    p_currency,
    p_description,
    p_stripe_ref,
    p_status,
    coalesce(p_metadata, '{}'::jsonb),
    p_event_created,
    p_event_id
  )
  on conflict (stripe_ref)
  do update set
    type = excluded.type,
    amount_cents = excluded.amount_cents,
    currency = excluded.currency,
    description = excluded.description,
    status = excluded.status,
    metadata = public.transactions.metadata || excluded.metadata,
    last_stripe_event_created = excluded.last_stripe_event_created,
    last_stripe_event_id = excluded.last_stripe_event_id
  where public.transactions.last_stripe_event_created is null
    or excluded.last_stripe_event_created >=
      public.transactions.last_stripe_event_created
  returning true into applied;

  return coalesce(applied, false);
end;
$$;

revoke all on function public.upsert_transaction_from_stripe(
  text,
  integer,
  text,
  text,
  text,
  text,
  jsonb,
  bigint,
  text
) from public, anon, authenticated;
grant execute on function public.upsert_transaction_from_stripe(
  text,
  integer,
  text,
  text,
  text,
  text,
  jsonb,
  bigint,
  text
) to service_role;

notify pgrst, 'reload schema';
