-- O site público lê public_marketing_snapshot sem login. Os últimos protocolos reais
-- (com o risco) saíam por ali; agora a coluna guarda só exemplos fictícios.
-- Totais e municípios continuam calculados como antes.
-- Desfazer: reaplicar a função de 20260918120001_public_marketing_snapshot_municipios.sql.
CREATE OR REPLACE FUNCTION public.refresh_public_marketing_snapshot()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $function$
  insert into public.public_marketing_snapshot (
    id, total_vistorias, pendencias, agentes, latest_protocols, municipios, updated_at
  )
  with active_inspections as (
    select v."agenteUid", v.status, v.municipio, v.latitude, v.longitude
    from public.vistorias as v
    where v.archived_at is null
  ),
  totals as (
    select
      count(*)::integer as total_vistorias,
      count(*) filter (
        where coalesce(lower(status), '') not in ('concluida', 'concluída')
      )::integer as pendencias,
      count(distinct "agenteUid") filter (where "agenteUid" is not null)::integer as agentes
    from active_inspections
  ),
  municipio_stats as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object('nome', grouped.municipio, 'lat', grouped.lat, 'lng', grouped.lng, 'vistorias', grouped.total)
        order by grouped.total desc
      ),
      '[]'::jsonb
    ) as items
    from (
      select
        btrim(municipio) as municipio,
        count(*)::integer as total,
        round(avg(latitude)::numeric, 2) as lat,
        round(avg(longitude)::numeric, 2) as lng
      from active_inspections
      where municipio is not null
        and btrim(municipio) <> ''
        and latitude is not null
        and longitude is not null
      group by btrim(municipio)
      order by count(*) desc
      limit 6
    ) as grouped
  )
  select true, totals.total_vistorias, totals.pendencias, totals.agentes,
    '[{"protocolo":"TCS-EXEMPLO-000004","risco":"r1"},{"protocolo":"TCS-EXEMPLO-000003","risco":"r3"},{"protocolo":"TCS-EXEMPLO-000002","risco":"r2"},{"protocolo":"TCS-EXEMPLO-000001","risco":"r4"}]'::jsonb,
    municipio_stats.items, statement_timestamp()
  from totals
  cross join municipio_stats
  on conflict (id) do update set
    total_vistorias = excluded.total_vistorias,
    pendencias = excluded.pendencias,
    agentes = excluded.agentes,
    latest_protocols = excluded.latest_protocols,
    municipios = excluded.municipios,
    updated_at = excluded.updated_at;
$function$;

UPDATE public.public_marketing_snapshot
SET latest_protocols = '[{"protocolo":"TCS-EXEMPLO-000004","risco":"r1"},{"protocolo":"TCS-EXEMPLO-000003","risco":"r3"},{"protocolo":"TCS-EXEMPLO-000002","risco":"r2"},{"protocolo":"TCS-EXEMPLO-000001","risco":"r4"}]'::jsonb
WHERE id;
