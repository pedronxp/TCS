-- Os mapas precisam do tipo de cada vistoria. `formularioId` guarda muitas vezes o
-- UUID do formulário, e a RLS de `formularios` esconde modelo desativado ou de fora
-- do escopo. Devolve só o código do sistema, que não é dado sensível.
-- Reversão: DROP FUNCTION public.form_system_codes(text[]);
CREATE OR REPLACE FUNCTION public.form_system_codes(p_ids text[])
RETURNS TABLE (id text, codigo text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT f.id::text, f."codigoSistema"
    FROM public.formularios f
   WHERE auth.uid() IS NOT NULL
     AND f.id::text = ANY (p_ids[1:200])
     AND f."codigoSistema" IS NOT NULL
$$;
REVOKE ALL ON FUNCTION public.form_system_codes(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.form_system_codes(text[]) TO authenticated;
