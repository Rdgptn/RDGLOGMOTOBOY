-- RODRIGO MOTOBOY: migração incremental para painel separado e Traccar.
-- Aplicar no SQL Editor do Supabase somente após conferir o projeto de destino.
-- Não apaga tabelas nem registros existentes.

create extension if not exists pgcrypto;

alter type public.delivery_status add value if not exists 'cancelled';

alter table public.deliveries
  add column if not exists public_reference text,
  add column if not exists customer_name text not null default '',
  add column if not exists description text not null default '',
  add column if not exists notes text not null default '',
  add column if not exists scheduled_for timestamptz,
  add column if not exists traccar_device_id text,
  add column if not exists cancelled_at timestamptz;

update public.deliveries
set public_reference = 'RM-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8))
where public_reference is null or public_reference = '';

alter table public.deliveries alter column public_reference set default ('RM-' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8)));
alter table public.deliveries alter column public_reference set not null;
create unique index if not exists deliveries_public_reference_uidx on public.deliveries(public_reference);
create index if not exists deliveries_device_status_idx on public.deliveries(traccar_device_id, status) where traccar_device_id is not null;
create unique index if not exists deliveries_one_active_per_device_uidx on public.deliveries(traccar_device_id) where status = 'active' and traccar_device_id is not null;

create table if not exists public.delivery_status_history (
  id bigint generated always as identity primary key,
  delivery_id uuid not null references public.deliveries(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null
);
create index if not exists delivery_status_history_delivery_idx on public.delivery_status_history(delivery_id, changed_at desc);
alter table public.delivery_status_history enable row level security;

drop policy if exists delivery_status_history_admin_select on public.delivery_status_history;
create policy delivery_status_history_admin_select on public.delivery_status_history
  for select to authenticated using (exists (select 1 from public.deliveries d where d.id = delivery_id and d.created_by = (select auth.uid())));

drop policy if exists delivery_status_history_admin_insert on public.delivery_status_history;
create policy delivery_status_history_admin_insert on public.delivery_status_history
  for insert to authenticated with check (exists (select 1 from public.deliveries d where d.id = delivery_id and d.created_by = (select auth.uid())));

create or replace function public.record_delivery_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.delivery_status_history(delivery_id, old_status, new_status, changed_by)
    values (new.id, null, new.status::text, new.created_by);
  elsif new.status is distinct from old.status then
    insert into public.delivery_status_history(delivery_id, old_status, new_status, changed_by)
    values (new.id, old.status::text, new.status::text, auth.uid());
  end if;
  return new;
end; $$;

drop trigger if exists deliveries_status_history_trigger on public.deliveries;
create trigger deliveries_status_history_trigger
after insert or update of status on public.deliveries
for each row execute function public.record_delivery_status_change();

-- Mantém a função pública por token, mas retorna somente os dados mínimos desta entrega.
-- Posição com mais de 3 minutos é ocultada, evitando apresentar GPS antigo como atual.
drop function if exists public.get_public_tracking(uuid);
create function public.get_public_tracking(p_token uuid)
returns table (
  status text,
  public_reference text,
  customer_name text,
  destination text,
  description text,
  lat double precision,
  lng double precision,
  accuracy double precision,
  updated_at timestamptz,
  gps_state text
)
language sql
security definer
set search_path = public
as $$
  select
    d.status::text,
    case when d.status::text in ('completed', 'cancelled') then null else d.public_reference end,
    case when d.status::text in ('completed', 'cancelled') then null else d.customer_name end,
    case when d.status::text in ('completed', 'cancelled') then null else d.destination end,
    case when d.status::text in ('completed', 'cancelled') then null else d.description end,
    case when d.status::text = 'active' and l.recorded_at >= now() - interval '3 minutes' then l.lat else null end,
    case when d.status::text = 'active' and l.recorded_at >= now() - interval '3 minutes' then l.lng else null end,
    case when d.status::text = 'active' and l.recorded_at >= now() - interval '3 minutes' then l.accuracy else null end,
    l.recorded_at,
    case
      when d.status::text = 'completed' then 'completed'
      when d.status::text = 'cancelled' then 'cancelled'
      when d.status::text <> 'active' then 'waiting'
      when l.recorded_at is null then 'waiting'
      when l.recorded_at < now() - interval '3 minutes' then 'stale'
      else 'online'
    end
  from public.deliveries d
  left join lateral (
    select tl.lat, tl.lng, tl.accuracy, tl.recorded_at
    from public.tracking_locations tl
    where tl.delivery_id = d.id
    order by tl.recorded_at desc
    limit 1
  ) l on true
  where d.public_token = p_token
    and d.expires_at > now();
$$;

revoke all on function public.get_public_tracking(uuid) from public;
grant execute on function public.get_public_tracking(uuid) to anon, authenticated;

-- As posições chegam somente via Edge Function usando service role.
-- Nenhuma política anônima de insert/select é criada para tabelas internas.
