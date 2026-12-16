-- Auditoria sem organização (contas individuais e registros antigos) fica só com o Master,
-- que já lê tudo pela regra audit_logs_select_master. Nenhum dado é alterado.
ALTER POLICY audit_logs_select_admin ON public.audit_logs
  USING (
    public.get_my_role() = ANY (ARRAY['admin'::text, 'coordenador'::text])
    AND organization_id IN (SELECT public.my_organization_ids())
  );
