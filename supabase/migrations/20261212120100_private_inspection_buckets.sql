-- S3: os buckets fotos e laudos seguem públicos em ambientes antigos; qualquer
-- pessoa com o caminho baixa o arquivo, sem login.
--
-- ANTES DE APLICAR, conferir no banco (ordem obrigatória):
--   1. Publicar primeiro o app e o painel desta versão: eles convertem URLs
--      públicas antigas em URL assinada. Versões antigas do app deixam de abrir
--      essas fotos.
--   2. SELECT id, public FROM storage.buckets WHERE id IN ('fotos','laudos');
--   3. Quantos registros guardam URL pública:
--      SELECT count(*) FROM public.vistorias
--       WHERE "fotoUrl" LIKE '%/object/public/%' OR laudo_url LIKE '%/object/public/%'
--          OR array_to_string("fotosUrls", ',') LIKE '%/object/public/%';
--   4. Testar, como agente e como admin, se as políticas tcs_media_read permitem
--      assinar um arquivo antigo (o caminho antigo pode não casar com a regra).
--   Para voltar: UPDATE storage.buckets SET public = true WHERE id IN ('fotos','laudos');

UPDATE storage.buckets SET public = false WHERE id IN ('fotos', 'laudos') AND public;
DROP POLICY IF EXISTS leitura_publica_fotos ON storage.objects;
DROP POLICY IF EXISTS "Vistorias Public Read" ON storage.objects;
