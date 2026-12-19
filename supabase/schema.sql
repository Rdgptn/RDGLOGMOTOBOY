-- RODRIGO MOTOBOY: banco inicial de entregas e rastreamento
-- Execute este arquivo no SQL Editor do projeto Supabase.

create extension if not exists pgcrypto;

do $$
begin
  create type public.delivery_status as enum ('created', 'active', 'completed', 'expired');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  customer_phone text not null check (char_length(customer_phone) between 8 and 20),
  origin text not null default '',
  destination text not null check (char_length(destination) between 2 and 500),
  public_token uuid not null unique default gen_random_uuid(),
  status public.delivery_status not null default 'created',
  expires_at timestamptz not null default (now() + interval '12 hours'),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);

create table if not exists public.tracking_locations (
  id bigint generated always as identity primary key,
  delivery_id uuid not null references public.deliveries(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy double precision check (accuracy is null or accuracy >= 0),
  recorded_at timestamptz not null default now()
);

create index if not exists deliveries_status_idx on public.deliveries(status);
create index if not exists deliveries_expires_at_idx on public.deliveries(expires_at);
create index if not exists tracking_locations_delivery_time_idx on public.tracking_locations(delivery_id, recorded_at desc);

alter table public.deliveries enable row level security;
alter table public.tracking_locations enable row level security;

-- O administrador autenticado pode gerenciar suas próprias entregas.
drop policy if exists deliveries_admin_select on public.deliveries;
create policy deliveries_admin_select on public.deliveries
  for select to authenticated using (created_by = (select auth.uid()));

drop policy if exists deliveries_admin_insert on public.deliveries;
create policy deliveries_admin_insert on public.deliveries
  for insert to authenticated with check (created_by = (select auth.uid()));

drop policy if exists deliveries_admin_update on public.deliveries;
create policy deliveries_admin_update on public.deliveries
  for update to authenticated using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

drop policy if exists deliveries_admin_delete on public.deliveries;
create policy deliveries_admin_delete on public.deliveries
  for delete to authenticated using (created_by = (select auth.uid()));

-- Localizações nunca ficam abertas para usuários anônimos.
drop policy if exists locations_admin_select on public.tracking_locations;
create policy locations_admin_select on public.tracking_locations
  for select to authenticated using (
    exists (select 1 from public.deliveries d where d.id = delivery_id and d.created_by = (select auth.uid()))
  );

drop policy if exists locations_admin_insert on public.tracking_locations;
create policy locations_admin_insert on public.tracking_locations
  for insert to authenticated with check (
    exists (select 1 from public.deliveries d where d.id = delivery_id and d.created_by = (select auth.uid()))
  );

-- Função pública controlada: o cliente só recebe dados seguros da entrega pelo token.
create or replace function public.get_public_tracking(p_token uuid)
returns table (
  status text,
  destination text,
  lat double precision,
  lng double precision,
  accuracy double precision,
  updated_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    d.status::text,
    d.destination,
    l.lat,
    l.lng,
    l.accuracy,
    l.recorded_at as updated_at
  from public.deliveries d
  left join lateral (
    select tl.lat, tl.lng, tl.accuracy, tl.recorded_at
    from public.tracking_locations tl
    where tl.delivery_id = d.id
    order by tl.recorded_at desc
    limit 1
  ) l on true
  where d.public_token = p_token
    and d.expires_at > now()
    and d.status <> 'completed';
$$;

revoke all on function public.get_public_tracking(uuid) from public;
grant execute on function public.get_public_tracking(uuid) to anon, authenticated;

-- A API pública não recebe acesso direto às tabelas sensíveis.
revoke all on table public.deliveries from anon;
revoke all on table public.tracking_locations from anon;
