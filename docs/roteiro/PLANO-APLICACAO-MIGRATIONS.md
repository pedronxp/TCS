# Plano de aplicação das migrations — 13/12/2026

Projeto `vobcapzssxchdckazfnr`. Comparação feita com consultas somente leitura no banco real. **Nada foi aplicado.**
A sessão do MCP Supabase expirou no fim da conferência; o que ficou sem checar está marcado com **[conferir]** e tem a consulta pronta.

## 0. Antes de tudo

### Dois furos ativos no banco (não dependem deste plano)

1. **`public.admin_reset_password` (definição atual no banco)** faz `IF v_role != 'master_admin' THEN RAISE`. Se quem chama não tem
   linha em `public.users` (ou `role` nulo), a comparação dá `NULL`, o erro não é levantado e a senha de **qualquer** conta é trocada.
   A `20261212120200` corrige. Vale aplicá-la primeiro.
2. **`public.internal_reset_password`** (EXECUTE para `authenticated`) deixa `support` trocar a senha de qualquer conta, **inclusive de
   owner**, sem pedir senha de quem faz. Nenhuma migration pendente corrige. Sugestão: restringir a `owner`/`developer`, proibir alvo
   owner e exigir `private.has_aal2()` (migration nova, depois da `110000`).

Contas possivelmente exploráveis pelo furo 1 **[conferir]**:

```sql
SELECT count(*) FROM auth.users a LEFT JOIN public.users u ON u.uid = a.id WHERE u.uid IS NULL OR u.role IS NULL;
```

### Publicação junto com os clientes

A `20261212110000` faz `has_aal2()` ignorar o segundo fator e exigir a senha confirmada. O app e o site **em produção hoje** não chamam
`confirm_sensitive_action`: depois de aplicar, as ações sensíveis param para eles (inclusive gerar/revogar token no console web).
Aplique `110000` e **publique o site e a atualização do app na mesma janela**.

### Crons de cobrança

Em 13/12 os dois crons de cobrança foram pausados em produção (informado pela sessão orquestradora; não conferido daqui). Depois da
`100000` eles podem voltar: com o interruptor desligado, os motores não fazem nada.

```sql
SELECT jobname, active FROM cron.job WHERE jobname ~* 'billing|trial|reconcile';
```

### Quem roda os itens [conferir]

Quem for aplicar roda cada consulta **[conferir]** antes da migration correspondente e para se o resultado for diferente do esperado.

### Numeração

`apply_migration` (MCP) grava uma versão nova, com o horário da aplicação. Depois de aplicar, renomeie o arquivo do repositório para a
versão gravada (ou use `supabase migration repair`), senão a divergência aumenta. Não rode `supabase db push`: ele reaplicaria as cinco
divergentes.

```sql
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC LIMIT 25;
```

## 1. O que aplicar, em ordem

Já aplicadas (não mexer): `20261112011732`, `20261112011951`, `20261112230500`, `20261114190000`, `20261114200000` (numeração
divergente) e todas as demais até `20261115153400`.

| # | Migration | Decisão |
|---|---|---|
| 1 | `20261212120200_admin_reset_password_scope_and_audit` | **Aplicar primeiro** (furo ativo) |
| 2 | `20261212120300_hide_internal_support_notes` | Aplicar |
| 3 | `20261212120400_fix_retention_report_risk_column` | Aplicar |
| 4 | `20261212100000_billing_master_switch` | Aplicar |
| 5 | `20261213120000_billing_is_active_public` | Aplicar (depende da 4) |
| 6 | `20261212110000_password_step_up_replaces_mfa` | Aplicar **junto com a publicação** |
| 7 | `20261212120500_validate_inspection_media_references` | Aplicar depois da contagem da seção 2 |
| 8 | `20261212120600_isolate_notification_triggers` | Aplicar |
| 9 | `20261212120700_qe_review_authorization` | Aplicar |
| 10 | `20261212121200_qe_resubmit_returned_inspection` | Aplicar |
| 11 | `20261212120800_sync_inspection_owner_and_protocol_year` | Aplicar |
| 12 | `20261212120900_scope_media_authorization_by_organization` | Aplicar |
| 13 | `20261212121100_bot_delivery_queue_order` | Aplicar |
| 14 | `20261112131720_operational_rate_limit_active_owner` | Aplicar (conferir o corpo) |
| 15 | `20261213100000_console_account_links` | Aplicar (depende da 6) |
| 16 | `20261213130000_document_term_settings` | Aplicar (depende da 6) |
| 17 | `20261213140000_organization_protocol_codes` | Aplicar por último (depende da 6; ver seção no fim) |
| — | `20261212120100_private_inspection_buckets` | **NÃO aplicar como está** (quebra as fotos) |
| — | `20261111100000_deslizamento_justificativa_condicional` | **NÃO aplicar como está** (não tem efeito: bug) |
| — | `20261212120000_secure_password_recovery_requests` | Não aplicar (redundante) |
| — | `20261212121000_version_cron_settings` | Não aplicar (redundante) |

Nenhuma das 15 a aplicar redefine função criada ou alterada pelas onze migrations que vieram da branch `codex`.

## 2. Detalhe de cada uma

Para desfazer qualquer `CREATE OR REPLACE`, **salve antes** a definição atual:

```sql
SELECT pg_get_functiondef('<schema.funcao(tipos)>'::regprocedure);
```

### 1. `120200` — redefinição de senha pelo admin
- **Altera:** `public.admin_reset_password(uuid,text)`. Definição atual no banco = a antiga (só `master_admin`, com o furo acima).
- **Diferença de regra:** passa a aceitar `admin` da mesma organização/município e o owner; bloqueia alvo da equipe interna; exige 8 caracteres; audita.
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** recriar a definição salva (não recomendado).
- **Conferir [conferir]:** `internal_access_events.actor_role` aceita `admin`/`master_admin`?
  `SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='public.internal_access_events'::regclass AND contype='c';`
- **Depois:** `SELECT position('IS NULL' IN pg_get_functiondef('public.admin_reset_password(uuid,text)'::regprocedure)) > 0;`

### 2. `120300` — notas internas do suporte
- **Altera:** policy `ticket_events_subject_select` (hoje sem filtro de visibilidade). Passa a mostrar só `metadata->>'visibility' = 'shared'`.
- **Idempotente:** sim. **Risco:** baixo: eventos sem `visibility` (ex.: abertura do chamado) somem da leitura **direta** da tabela pelo cliente;
  a linha do tempo por RPC não muda, e a equipe lê por `internal_console_staff_select`.
- **Desfazer:** recriar a policy sem a condição.
- **Antes [conferir]:** `SELECT event_type, metadata->>'visibility' v, count(*) FROM public.support_ticket_events GROUP BY 1,2;`
- **Depois:** `SELECT qual FROM pg_policies WHERE policyname='ticket_events_subject_select';`

### 3. `120400` — relatório de retenção
- **Altera:** `public.retention_daily_engine()` por substituição textual `nivel_risco` → `"nivelRisco"`. No banco há exatamente duas linhas
  afetadas; o cron das 09:30 falha hoje por isso.
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** definição salva.
- **Depois:** `SELECT pg_get_functiondef('public.retention_daily_engine()'::regprocedure) ~ '\mnivel_risco\M';` → `false`.

### 4. `100000` — cobrança desligada
- **Cria:** coluna `billing_settings.cobranca_ativa` (default `false`), `public.billing_is_active()`.
- **Move para `private` (corpo do banco preservado) e cria embrulho** em: `billing_daily_engine`, `expire_overdue_trials`,
  `private.reconcile_individual_subscription_cycles`, `get_subscription_context`, `consume_subscription_usage`,
  `get_portal_access_context`, `get_customer_entry_context`.
  Definições atuais: motor `20260918231955`; trials `20261006121000`; reconciliação/contexto/consumo `20261112193646`;
  portal = embrulho de WhatsApp sobre `get_portal_access_context_before_whatsapp` (`20260824013135`), que continua como está.
- **Reescreve:** `has_subscription_feature` (o corpo do banco é o esperado, sem ajustes manuais a perder).
- **Idempotente:** sim. **Risco:** médio. Com a cobrança desligada a reconciliação não roda, então **acesso por chave individual também não
  expira** enquanto estiver desligada (nada bloqueia de qualquer forma).
- **Desfazer:** `UPDATE public.billing_settings SET cobranca_ativa = true WHERE singleton;` religa sem remover nada.
- **Antes:** `SELECT * FROM public.billing_settings;` (há uma linha, sem a coluna) e
  `SELECT status, count(*) FROM public.subscriptions GROUP BY 1;`
- **Depois:** `SELECT public.billing_is_active();` → `false`; `SELECT public.billing_daily_engine()->>'cobranca_ativa';` → `false`;
  `SELECT to_regprocedure('private.subscription_context_before_billing_switch()') IS NOT NULL;`

### 5. `20261213120000` — `GRANT EXECUTE ... billing_is_active() TO anon`
- **Idempotente:** sim. **Risco:** nenhum (devolve um booleano). **Desfazer:** `REVOKE ... FROM anon`.
- **Depois:** `SELECT has_function_privilege('anon','public.billing_is_active()','EXECUTE');`

### 6. `110000` — senha no lugar do segundo fator
- **Cria:** `private.password_confirmations`, `private.password_confirmation_attempts`, `private.is_owner_or_developer`,
  `public.confirm_sensitive_action(text)`.
- **Substitui:** `private.has_aal2()` (banco: lê `aal` do JWT) e embrulha `get_internal_staff_profile()` (banco: devolve `aal` do JWT).
- **Coerência conferida no banco:** as únicas funções que leem `aal` direto são essas duas; as demais ~33 usam `has_aal2()`. Nenhuma policy
  cita `aal`. As quatro contas internas ativas (2 owner, 1 developer, 1 support) têm senha.
- **Idempotente:** sim. **Risco:** **alto** pela ordem de publicação (seção 0). Edge Functions publicadas sem código no repo (`ai-core`,
  `mercado-pago-*`) podem ler `aal` do JWT **[conferir]** o código publicado.
- **Desfazer:** `CREATE OR REPLACE FUNCTION private.has_aal2() RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT COALESCE(auth.jwt()->>'aal','aal1') = 'aal2' $$;`
- **Depois:** `SELECT to_regprocedure('public.confirm_sensitive_action(text)') IS NOT NULL;` e um teste real de confirmação no console.

### 7. `120500` — referências de mídia
- **Cria:** `private.normalize_inspection_media_ref`, `private.guard_inspection_media_references` e o gatilho em `vistorias`.
- **Comportamento:** URL pública/assinada vira `bucket:caminho`; `file:`/`content:`/`data:` vira nulo; referência nova sem o id da vistoria
  no caminho é **recusada**. Valores já gravados são aceitos.
- **Idempotente:** sim. **Risco:** médio: app antigo lê `fotoUrl` como URL; um valor novo normalizado para `fotos:...` não abre nele.
- **Desfazer:** `DROP TRIGGER guard_inspection_media_references ON public.vistorias;`
- **Antes [conferir]** (formatos em uso):

```sql
SELECT count(*) total,
  count(*) FILTER (WHERE "fotoUrl" LIKE '%/object/public/%') publicas,
  count(*) FILTER (WHERE "fotoUrl" ~ '^(fotos|vistorias|laudos):') caminhos,
  count(*) FILTER (WHERE "fotoUrl" ~* '^(file|content|data):') locais,
  count(*) FILTER (WHERE "fotoUrl" IS NOT NULL AND position(id::text IN "fotoUrl") = 0) sem_id_no_caminho
FROM public.vistorias;
```

### 8. `120600` — notificações não derrubam a gravação
- **Cria:** `private.clamp_domain_event_text` + gatilho em `domain_events`.
- **Reescreve** (envolve o corpo atual em `EXCEPTION`): `fn_notificar_alto_risco`, `..._atribuicao_nova`, `..._formulario_publicado`,
  `..._novo_usuario`, `..._token_usado` (`20260918121000`/`20260921112000`), `enqueue_qe_review` e `notify_ticket_reply`.
- **Idempotente:** sim (marca `tcs:isolated`). **Risco:** baixo-médio: se o corpo terminar em comentário, o SQL gerado falha e a migration
  inteira é revertida. **Desfazer:** definições salvas; `DROP TRIGGER clamp_domain_event_text ON public.domain_events;`
- **Depois:** `SELECT proname, position('tcs:isolated' IN prosrc) > 0 FROM pg_proc WHERE pronamespace='public'::regnamespace AND (proname LIKE 'fn\_notificar\_%' OR proname IN ('enqueue_qe_review','notify_ticket_reply'));`

### 9. `120700` — quem pode revisar (controle de qualidade)
- **Cria:** `private.can_review_organization`. **Move** `qe_revisar` e `qe_fila` para `private.*_unchecked` (corpo do banco preservado) e cria
  embrulhos. **Substitui** `qe_status_vistoria` (banco: devolve o status de qualquer vistoria para qualquer usuário).
- **Muda:** ninguém revisa a própria vistoria; papel limitado à organização. O status de vistoria sem organização passa a ser visível só ao
  autor e a owner.
- **Idempotente:** sim. **Risco:** médio. `qe_status_vistoria` converte `agenteUid` para uuid **[conferir]**:
  `SELECT count(*) FROM public.vistorias WHERE nullif("agenteUid"::text,'') IS NOT NULL AND "agenteUid"::text !~* '^[0-9a-f-]{36}$';` → `0`.
- **Desfazer:** apagar o embrulho, `ALTER FUNCTION private.qe_revisar_unchecked(...) RENAME TO qe_revisar; ... SET SCHEMA public;` (idem `qe_fila`).
- **Depois:** `SELECT to_regprocedure('private.qe_fila_unchecked()') IS NOT NULL, has_function_privilege('authenticated','public.qe_fila()','EXECUTE');`

### 10. `121200` — reenvio de vistoria devolvida
- **Cria:** `public.qe_reenviar_vistoria(uuid)` (nova). Usa `private.emit_inbox_event` (assinatura de 17 parâmetros confere com o banco).
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** `DROP FUNCTION public.qe_reenviar_vistoria(uuid);`

### 11. `120800` — dono da vistoria e ano do protocolo
- **Move** `sync_finalized_inspection` (banco = versão de `20261112011951`) para `private..._before_owner_check` e cria embrulho que recusa
  vistoria de outro autor. **Ajusta** uma linha de `private.sync_finalized_inspection_before_media` (a linha esperada existe no banco).
- **Idempotente:** sim. **Risco:** médio (é o envio das vistorias): testar finalizar uma vistoria logo após aplicar.
- **Desfazer:** renomear de volta e restaurar a definição salva de `before_media`.
- **Depois:** `SELECT position('least(greatest' IN pg_get_functiondef('private.sync_finalized_inspection_before_media(jsonb)'::regprocedure)) > 0;`

### 12. `120900` — admin limitado à organização nas mídias
- **Cria:** `private.admin_covers_inspection`. **Ajusta** `authorize_inspection_upload` e `update_inspection_media` (os dois trechos procurados
  existem no banco; se não existirem, a migration aborta).
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** definições salvas.
- **Depois:** `SELECT proname, position('admin_covers_inspection' IN prosrc) > 0 FROM pg_proc WHERE proname IN ('authorize_inspection_upload','update_inspection_media');`

### 13. `121100` — fila do bot
- **Ajusta** `bot_claim_pending_deliveries` (`ORDER BY delivery.created_at` existe no banco; definição de `20260824094500`/anteriores).
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** definição salva.

### 14. `20261112131720` — limite operacional para owner
- **Substitui** `public.enforce_my_operational_rate_limit(text)` (banco = `20260815140457`). O corpo do banco é 71 caracteres menor que o do
  arquivo, o que corresponde à exceção do owner que falta.
- **[conferir]** se é só isso: `SELECT pg_get_functiondef('public.enforce_my_operational_rate_limit(text)'::regprocedure);`
- **Idempotente:** sim. **Risco:** baixo. **Desfazer:** definição salva.

### 15. `20261213100000` — Vínculos (contas e vistorias)
- **Cria:** `private.account_flags`, `private.test_inspections`, sete RPCs `internal_*`, `private.city_key`,
  `private.require_account_link_operator`, `private.move_orphan_inspections`, gatilho `vistorias_fill_member_organization`.
- **Ajusta** `private.portal_agent_allowed` (banco: tem o ponto de inserção e ainda não tem a regra).
- **Não altera dados ao aplicar.** Depois, vistorias **novas** de quem tem um único vínculo ativo entram na organização automaticamente.
- **Idempotente:** sim. **Risco:** médio. **Desfazer:** remover o gatilho e as funções novas, restaurar `portal_agent_allowed`.
- **Depois:** `SELECT public.internal_account_links_overview() IS NOT NULL;` (logado como owner, pelo console) e
  `SELECT position('internal_staff' IN pg_get_functiondef('private.portal_agent_allowed(uuid,text,uuid)'::regprocedure)) > 0;`

### 16. `20261213130000` — modelos de termos
- **Cria:** tabela `public.document_term_settings` (4 modelos, todos ligados, CPF desligado), tabela `document_term_versions`,
  `get_document_term_settings()`, `update_document_term_setting(...)` e `get_document_term_history(text)`. Não substitui nada.
- **Idempotente:** sim (não sobrescreve configuração já feita). **Risco:** baixo.
- **Desfazer:** `DROP FUNCTION` das três e `DROP TABLE public.document_term_versions, public.document_term_settings;`
- **Depois:** `SELECT term_key, enabled, require_cpf FROM public.document_term_settings;`

## 3. O que não aplicar

### `120100` — buckets privados
Tornar `fotos` privado e remover `leitura_publica_fotos` deixa o bucket **sem nenhuma policy de SELECT**. No banco, as únicas policies de
leitura são as duas públicas, `autenticado_le_laudos`, `document_evidence_select` e `comprovantes_*` (a `tcs_media_read` da `20260801155557`
não existe mais). Sem SELECT, `createSignedUrl` falha: app, console e portal param de mostrar fotos. Edge Functions (PDF) usam service role e
seguem funcionando.

Hoje: o app e o console da V4 já assinam URL e convertem URL pública antiga (`services/StorageService.ts`, `useOcorrencias.ts`). A versão
publicada (branch `codex`) **não** converte: URLs públicas já gravadas quebram nela.

Para aplicar no futuro: (1) publicar app e console da V4; (2) criar antes uma policy de leitura autenticada escopada pela vistoria, por
exemplo:

```sql
CREATE POLICY inspection_media_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id IN ('fotos','vistorias') AND EXISTS (
  SELECT 1 FROM public.vistorias v
  WHERE position(v.id::text IN storage.objects.name) > 0
    AND private.can_access_document_scope(v.organization_id, nullif(v."agenteUid"::text,'')::uuid)));
```

Esse exemplo precisa ser testado com supervisor, admin e owner antes (cobre membros da organização, mas não admin por município em vistoria
sem organização). Atenção também: `autenticado_le_laudos` deixa qualquer logado ler qualquer laudo.

```sql
SELECT id, public FROM storage.buckets;
SELECT policyname, cmd, qual FROM pg_policies WHERE schemaname='storage' AND tablename='objects';
```

### `20261111100000` — justificativa condicional
O SQL faz `p || a.mostrar_quando`, o que grava `perguntaId`/`respostaIds` soltos na pergunta. O app lê `pergunta.mostrarQuando`, então nada
muda. Correção antes de aplicar, nos dois `CASE`: `THEN p || jsonb_build_object('mostrarQuando', a.mostrar_quando)`.

```sql
SELECT p->'mostrarQuando', p->'obrigatoria' FROM public.formularios f, jsonb_array_elements(f.perguntas) p
WHERE f."codigoSistema"='vistoria_deslizamento_v3' AND p->>'id'='desl2_q2_justificativa_tecnica';
```

### `120000` e `121000` — redundantes
No banco, `password_recovery_requests` já tem RLS e as três funções já são só `postgres`/`service_role`; `ai_cron_settings` já existe com
RLS. Aplicar não muda nada. Se quiserem o histórico alinhado, marque como aplicadas com `supabase migration repair`.

## 4. Chave individual: texto × plano

A função **no banco** concede `individual_basic` (igual ao repositório). Existem os dois planos ativos (Individual Básico v4 e Profissional v5)
e **nenhuma chave foi emitida**. O texto do app (`app/(panel)/internal/administracao.tsx`, aba de convites) promete "Individual Profissional".
Decisão do Pedro: corrigir o texto para "Individual Básico", ou nova migration trocando o código do plano em `create_individual_access_key`.

## Protocolo padronizado — `20261213140000_organization_protocol_codes.sql`

**Ordem:** por último (depois da 16ª da tabela). Depende da `100000 console_account_links` só para as vistorias já terem sido
atribuídas; tecnicamente depende apenas de `110000` (`has_aal2`) e das migrations de protocolo já aplicadas. Publicar o console junto.

**Faz:** código de 3 a 5 letras por organização (`CAT` para Cataguases; as demais recebem uma sugestão tirada do município, que o
owner troca no console); séries antigas viram históricas; troca de código só por owner com senha; piso nos contadores para continuar
do maior número já emitido (inclui `IND`, cujo contador é por usuário e repetiria `000001`). Não altera nenhum protocolo emitido.
Vistoria que muda de organização mantém o protocolo: a alocação devolve o existente e nada o reescreve.

**[conferir] antes** (se a função não usar os contadores abaixo, ou houver outra alocação, parar):

```sql
SELECT pg_get_functiondef('private.sync_finalized_inspection_before_media(jsonb)'::regprocedure);
SELECT p.oid::regprocedure FROM pg_proc p WHERE p.prosrc ILIKE '%TCS-%' AND p.pronamespace IN ('public'::regnamespace,'private'::regnamespace);
SELECT pg_get_functiondef('public.rotate_internal_protocol_series(uuid,text,text,uuid)'::regprocedure);
SELECT o.municipality_name, o.display_name, s.code, s.active FROM public.protocol_series s
  JOIN public.organizations o ON o.id = s.organization_id ORDER BY 1, 4 DESC;
```

**Conferir depois:**

```sql
SELECT o.municipality_name, s.code FROM public.protocol_series s JOIN public.organizations o ON o.id = s.organization_id
 WHERE s.active ORDER BY 1;  -- todos com 3 a 5 letras; Cataguases = CAT
```

**Vistorias sem protocolo (só listar, não gerar):**

```sql
SELECT id, "dataVistoria", status, municipio, organization_id IS NOT NULL AS com_organizacao
  FROM public.vistorias WHERE nullif(btrim(protocolo), '') IS NULL ORDER BY 2;
```


**Conferido em 13/12 (leitura):** a alocação real usa `protocol_counters` e `individual_protocol_counters`. Séries ativas:
`CATAGUASES` (vira `CAT`), `ORG-09F00ECE53A1` (Ubá) e `ORG-A1BEEA6D901F` (Astolfo Dutra), que recebem código sugerido.
As 5 sem protocolo são de Cataguases, concluídas em 19/08/2026 e sem organização: `72f9a023-cda8-4f25-88af-8d609a021226`,
`53eb9641-a886-4c42-9058-b24b60562ad7`, `9b9112b7-9c97-4953-a6c9-170b107b861e`, `0d10ce05-86c1-4fa9-b1a6-ba19d0bb354d`,
`79f9e5ef-92a7-41d1-8d8d-cb1666c23d82`. Nenhum protocolo foi gerado.

## Redefinição de senha pelo console — `20261213150000_internal_reset_password_scope.sql`

**Ordem: depois da `110000`** (a migration para com erro se ela não estiver aplicada: antes disso `has_aal2()` é MFA, que ninguém
tem). Publicar o console na mesma janela: a assinatura ganhou `p_reason` e a tela antiga deixa de funcionar.

**Faz:** só owner e developer; conta de owner nunca; developer não redefine a equipe TCS; exige senha confirmada e justificativa;
audita como `account.password_reset`. Hoje no banco o suporte redefine qualquer conta, inclusive a do owner.

```sql
SELECT p.oid::regprocedure, has_function_privilege('anon', p.oid, 'EXECUTE') FROM pg_proc p
 WHERE p.proname = 'internal_reset_password';  -- uma linha, (uuid,text,text), false
```

## Modelos de termos no console e no servidor

Publicar o console e a Edge Function `generate-inspection-laudo` (leva `_shared/documentTerms.ts`). Funcionam antes ou depois da
`20261213130000`: sem a função no banco, modelos ligados e CPF desligado.

## 5. Registro de aplicação — 13/12/2026 (orquestrador)

Aplicadas em produção via `apply_migration`, uma por vez, com as consultas de conferência antes e depois (todas com o resultado esperado).
A versão gravada no banco é a do horário de aplicação; os arquivos do repositório ainda têm a numeração original.

| Arquivo no repositório | Versão no banco |
|---|---|
| `20261212120200_admin_reset_password_scope_and_audit` | `20261213181938` |
| `20261212120300_hide_internal_support_notes` | `20261213182157` |
| `20261212120400_fix_retention_report_risk_column` | `20261213182200` |
| `20261212100000_billing_master_switch` | `20261213182315` |
| `20261213120000_billing_is_active_public` | `20261213182323` |
| `20261212120600_isolate_notification_triggers` | `20261213183336` |
| `20261212120700_qe_review_authorization` | `20261213183359` |
| `20261212120900_scope_media_authorization_by_organization` | `20261213183415` |
| `20261212121100_bot_delivery_queue_order` | `20261213183418` |
| `20261212121200_qe_resubmit_returned_inspection` | `20261213183456` |
| `20261112131720_operational_rate_limit_active_owner` | `20261213183611` |

Os crons `billing-daily-engine` e `expire-overdue-trials` foram pausados antes (`cron.alter_job(..., active := false)`) e seguem pausados.

### Segundo lote (autorizado pelo Pedro)

| Arquivo no repositório | Versão no banco |
|---|---|
| `20261212110000_password_step_up_replaces_mfa` | `20261213192726` |
| `20261212120500_validate_inspection_media_references` | `20261213192824` |
| `20261212120800_sync_inspection_owner_and_protocol_year` | `20261213192826` |
| `20261213100000_console_account_links` | `20261213193023` |
| `20261213130000_document_term_settings` | `20261213193056` |
| `20261213140000_organization_protocol_codes` | `20261213193207` |
| `20261213150000_internal_reset_password_scope` | aplicada em 15/12/2026 |
| `20261215100000_public_snapshot_example_protocols` | aplicada em 15/12/2026 |
| `20261215110000_public_snapshot_without_cities` | aplicada em 15/12/2026 |
| `20261215120000_portal_revoke_organization_invite` | **pendente**: testada só em base local; aguarda autorização do Pedro |

Conferido: séries ativas `CAT`, `UBA` e `AST`; quatro modelos de termos ativos, com CPF desligado; `internal_reset_password` só com justificativa.
Em 14/12 três vistorias novas de Cataguases receberam os protocolos `TCS-CAT-2026-000087` a `000089`; duas têm foto e laudo.

Efeito até a publicação: ações sensíveis do painel e do app publicados falham, porque a versão publicada não pede a senha.

Pendente: as 54 vistorias do dono em Cataguases seguem sem organização. A tentativa por SQL foi recusada por
`private.assign_request_organization` (exige dono autenticado) e desfeita inteira. Fazer pela aba Vínculos.

Não aplicar: ver a lista no início deste documento.
