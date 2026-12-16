-- Reverte 20261218100000_organization_document_identity.sql. NÃO é migração: rodar à
-- mão, só com autorização. Depois, o app e o painel voltam ao padrão do sistema.
-- Aparelho com cópia guardada volta ao padrão na primeira geração de PDF com internet;
-- sem internet, continua usando a cópia até conectar.
BEGIN;
-- Não apaga cadastro feito por ninguém sem que alguém o remova antes, de propósito.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.organization_document_identity) THEN
    RAISE EXCEPTION 'ha_cabecalhos_cadastrados';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.get_inspection_document_identity(uuid, text);
DROP FUNCTION IF EXISTS private.document_identity_payload(uuid, text);
DROP FUNCTION IF EXISTS public.save_organization_document_identity(uuid, boolean, text, boolean, text, text, text, text, bigint);
DROP FUNCTION IF EXISTS public.get_organization_document_identity(uuid);
DROP FUNCTION IF EXISTS private.is_valid_crest_webp(bytea);
DROP FUNCTION IF EXISTS private.can_read_document_identity(uuid);
DROP FUNCTION IF EXISTS private.can_edit_document_identity(uuid);
DROP TABLE IF EXISTS public.organization_document_identity;
COMMIT;
