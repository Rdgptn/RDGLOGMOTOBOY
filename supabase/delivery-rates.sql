-- RODRIGO MOTOBOY — persistência das taxas de entrega
-- Execute uma vez no SQL Editor do projeto Supabase usado pelo site.
-- A tabela guarda toda a configuração; a leitura anônima passa pela RPC filtrada.

create table if not exists public.delivery_rates (
  id text primary key default 'default' check (id = 'default'),
  rates jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.delivery_rates enable row level security;

-- Apenas usuários autenticados (admin do painel) podem ler ou alterar a configuração completa.
drop policy if exists delivery_rates_admin_select on public.delivery_rates;
create policy delivery_rates_admin_select
  on public.delivery_rates for select to authenticated
  using (auth.uid() is not null);

drop policy if exists delivery_rates_admin_insert on public.delivery_rates;
create policy delivery_rates_admin_insert
  on public.delivery_rates for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists delivery_rates_admin_update on public.delivery_rates;
create policy delivery_rates_admin_update
  on public.delivery_rates for update to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

-- A calculadora pública recebe apenas os valores cobrados aos clientes.
-- Repasse, margem mínima e demais dados internos não são retornados.
create or replace function public.get_delivery_rates()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'moto', rates -> 'moto',
    'carro', rates -> 'carro',
    'urgente', rates -> 'urgente',
    'agendada', rates -> 'agendada',
    'parada', rates -> 'parada',
    'pagamento', rates -> 'pagamento'
  )
  from public.delivery_rates
  where id = 'default';
$$;

revoke all on function public.get_delivery_rates() from public;
grant execute on function public.get_delivery_rates() to anon, authenticated;

revoke all on table public.delivery_rates from anon;
grant select, insert, update on table public.delivery_rates to authenticated;
