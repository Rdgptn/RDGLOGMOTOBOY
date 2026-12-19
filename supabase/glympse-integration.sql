-- RODRIGO MOTOBOY: integração manual de links Glympse no painel de rastreamento.
-- Migração incremental: não remove tabelas nem dados existentes.
-- Aplicar no SQL Editor do projeto Supabase correto antes de usar o novo formulário.

alter table public.deliveries
  add column if not exists glympse_url text;

comment on column public.deliveries.glympse_url is
  'Link individual HTTPS do Glympse, informado manualmente pelo administrador para esta entrega.';

create index if not exists deliveries_active_glympse_idx
  on public.deliveries(status, created_at desc)
  where glympse_url is not null;
