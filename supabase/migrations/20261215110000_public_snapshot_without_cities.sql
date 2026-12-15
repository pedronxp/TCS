-- A lista de cidades da tabela pública trazia a posição média das vistorias; com uma
-- única vistoria na cidade, era a posição dela. Nenhuma tela usa a lista.
-- A coluna municipios fica, sempre vazia, para não quebrar quem leia select *.
-- Desfazer: reaplicar a função de 20261215100000_public_snapshot_example_protocols.sql.
CREATE OR REPLACE FUNCTION public.refresh_public_marketing_snapshot()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  insert into public.public_marketing_snapshot (
    id, total_vistorias, pendencias, agentes, latest_protocols, municipios, updated_at
  )
  select
    true,
    count(*)::integer,
    count(*) filter (
      where coalesce(lower(v.status), '') not in ('concluida', 'concluída')
    )::integer,
    count(distinct v."agenteUid") filter (where v."agenteUid" is not null)::integer,
    '[{"protocolo":"TCS-EXEMPLO-000004","risco":"r1"},{"protocolo":"TCS-EXEMPLO-000003","risco":"r3"},{"protocolo":"TCS-EXEMPLO-000002","risco":"r2"},{"protocolo":"TCS-EXEMPLO-000001","risco":"r4"}]'::jsonb,
    '[]'::jsonb,
    statement_timestamp()
  from public.vistorias as v
  where v.archived_at is null
  on conflict (id) do update set
    total_vistorias = excluded.total_vistorias,
    pendencias = excluded.pendencias,
    agentes = excluded.agentes,
    latest_protocols = excluded.latest_protocols,
    municipios = excluded.municipios,
    updated_at = excluded.updated_at;
$function$;

UPDATE public.public_marketing_snapshot SET municipios = '[]'::jsonb WHERE id;
