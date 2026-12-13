-- S5: a política ticket_events_subject_select deixava o cliente ler as notas
-- internas de suporte direto pela tabela (a RPC da timeline já filtrava).
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT policyname, cmd, qual FROM pg_policies WHERE tablename = 'support_ticket_events';
--   (nenhuma outra política de SELECT pode liberar o cliente sem filtrar visibility)
--   SELECT metadata->>'visibility', count(*) FROM public.support_ticket_events GROUP BY 1;
--   Eventos sem visibility deixam de aparecer para o cliente (mesma regra da timeline).

DROP POLICY IF EXISTS ticket_events_subject_select ON public.support_ticket_events;
CREATE POLICY ticket_events_subject_select ON public.support_ticket_events
FOR SELECT TO authenticated
USING (
  metadata->>'visibility' = 'shared'
  AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id)
);
-- A equipe interna continua lendo tudo por internal_console_staff_select.
