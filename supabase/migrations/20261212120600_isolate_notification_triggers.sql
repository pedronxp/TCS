-- S10: uma falha nas notificações (QE, suporte, avisos legados) derrubava a
-- operação principal, e parecer longo estourava o limite de domain_events
-- (1200 caracteres), impedindo devolver a vistoria.
--
-- ANTES DE APLICAR, conferir no banco:
--   SELECT tgname, tgrelid::regclass, p.proname FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
--    WHERE NOT tgisinternal AND (proname LIKE 'fn_notificar_%' OR proname IN ('enqueue_qe_review','notify_ticket_reply'));
--   Os gatilhos precisam ser os do repositório (o bloco abaixo envolve o corpo
--   atual em um EXCEPTION; não troca a lógica).

CREATE OR REPLACE FUNCTION private.clamp_domain_event_text()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.title := left(NEW.title, 160);
  NEW.body := left(NEW.body, 1200);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS clamp_domain_event_text ON public.domain_events;
CREATE TRIGGER clamp_domain_event_text BEFORE INSERT OR UPDATE OF title, body ON public.domain_events
FOR EACH ROW EXECUTE FUNCTION private.clamp_domain_event_text();

DO $$
DECLARE f record; body text;
BEGIN
  FOR f IN
    SELECT p.oid, p.proname, p.prosrc FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prorettype = 'trigger'::regtype
      AND (p.proname LIKE 'fn\_notificar\_%' OR p.proname IN ('enqueue_qe_review', 'notify_ticket_reply'))
      AND position('tcs:isolated' IN p.prosrc) = 0
  LOOP
    body := E'\n-- tcs:isolated\nBEGIN\n' || regexp_replace(f.prosrc, '[\s;]+$', '') || E';\nEXCEPTION WHEN OTHERS THEN\n'
      || E'  RAISE WARNING ''notificacao falhou (%): %'', TG_NAME, SQLERRM;\n'
      || E'  IF TG_OP = ''DELETE'' THEN RETURN OLD; END IF;\n  RETURN NEW;\nEND;\n';
    -- Mantém assinatura, SECURITY DEFINER e search_path; troca só o corpo.
    EXECUTE replace(pg_get_functiondef(f.oid), f.prosrc, body);
  END LOOP;
END $$;
