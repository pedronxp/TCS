# Conferência do banco real — 13/12/2026

Projeto `vobcapzssxchdckazfnr`, consultas somente leitura (MCP Supabase, `read_only=true`). Nada foi alterado.

## 1. O banco está à frente da `main` (bloqueia aplicar migrations)

O banco tem 210 migrations aplicadas; a última é `20261115153400`. Onze delas, aplicadas entre 13 e 15/11,
**não existem na `main` nem na branch `tcs-modelo-v4-2026-12-13`**. Estão só em `origin/codex/fix-document-training-flow`
(15 commits à frente da `main`, nunca integrada):

- `20261113230346_resolve_document_predecessor`
- `20261114122017_allow_authorized_training_management`
- `20261114163010_owner_invite_without_step_up`
- `20261114181854_individual_access_keys`
- `20261114183841_signup_with_individual_or_organization_token`
- `20261115140000_owner_revoke_token_without_step_up`
- `20261115153000_restore_portal_dashboard_queries`
- `20261115153100_restore_scoped_portal_reporting`
- `20261115153200_restore_portal_support_and_document_access`
- `20261115153300_normalize_reporting_risk_filters`
- `20261115153400_align_reporting_trend_period`

Consequência: as 15 migrations `202612121*` foram escritas contra um esquema desatualizado. Qualquer uma que
faça `CREATE OR REPLACE` de função redefinida por essas onze pode **desfazer** o que está em produção.
Antes de aplicar qualquer coisa: integrar `codex/fix-document-training-flow` na V4 e revisar as 15 migrations
contra as definições atuais do banco.

Outras diferenças de histórico:
- No repo e **não aplicadas** no banco: `20261111100000_deslizamento_justificativa_condicional`,
  `20261112131720_operational_rate_limit_active_owner`.
- Versão diferente para o mesmo conteúdo: `owner_mobile_experience_and_quality_access` (repo `20261112011732`,
  banco `20261112125427`), `owner_inspection_media_workflow` (repo `20261112011951`, banco `20261112125433`),
  `fix_console_invite_token_scope` (repo `20261112230500`, banco `20261112232037`). Um `supabase db push`
  tentaria reaplicá-las.

## 2. Cobrança está rodando em produção

Crons ativos: `billing-daily-engine` (09:00 UTC) e `expire-overdue-trials` (03:30 UTC).
Estado: assinaturas `expired=12`, `past_due=2`, `suspended=1`, `trial=1`; organizações `active=2`, `suspended=1`;
faturas `vencida=1`. `portal_rollout_settings.billing_enabled=false` só desliga o Mercado Pago, não o motor manual.
A decisão "cobrança desativada" só passa a valer quando a migration `billing_master_switch` for aplicada
(ou os dois crons forem pausados) — e a organização suspensa continua suspensa até ser reativada.

## 3. Achados da auditoria × banco real

| Item | Resultado |
|---|---|
| S2 `password_recovery_requests` sem RLS | **Não se confirma**: RLS ligada, sem grants para `anon`/`authenticated`. Nenhuma tabela de `public` está sem RLS. |
| S3 buckets públicos | **Parcial**: `laudos` é privado; `fotos` é **público**. Também públicos: `vistorias`, `defesa_civil_bucket`, `formularios`, `form-media`, `assets`. Privados: `comprovantes`, `document-evidence`, `vistorias-fotos`. Falta ver o que há em `vistorias` e `defesa_civil_bucket`. |
| S4 `admin_reset_password` | **Confirma**: EXECUTE para `authenticated`. `internal_reset_password` também (o repo dizia revogada). |
| S5 notas internas de suporte | **Confirma**: policy `ticket_events_subject_select` sem filtro de visibilidade. |
| S6 `developer` em `is_owner_admin` | **Confirma** (decisão do Pedro). |
| S7 `welcome-email` aberta | **Não se aplica**: função não está publicada. `notify-expiring-tokens` está com `verify_jwt=true`. |
| S9 `nivel_risco` | **Confirma**: a coluna é só `"nivelRisco"`; `retention-daily-engine` roda todo dia às 09:30 UTC. |
| S13 `apply_pending_subscription_transitions` | A função **não existe** no banco. |
| S14 `ai_cron_settings` | Existe, RLS ligada, policy `ALL` com `false`: ninguém lê pelo cliente. |
| S15 `send-auth-email` | Publicada (v5, `verify_jwt=false`); falta comparar o código com o `index.ts`. |

## 4. Edge Functions

Publicadas e **sem código no repo**: `generate-laudo`, `ai-core`, `ai-health-check`, `whatsapp-agent`,
`mercado-pago-connect`, `mercado-pago-callback`, `mercado-pago-disconnect`, `mercado-pago-readiness`.
No repo e **não publicadas**: `welcome-email`, `archive-lifecycle`, `restore-archive`, `portal-acknowledgement-document`.

## 5. Crons ativos

`ai-health-check` (5 min), `billing-daily-engine`, `deactivate-stale-notification-endpoints`,
`dispatch-notification-campaigns` (5 min), `expire_stale_active_sessions_every_minute`, `expire-overdue-trials`,
`notify-expiring-tokens` (30 min), `reconcile_individual_subscription_cycles` (5 min), `resetar-contagem-diaria`,
`retention-daily-engine`, `send-monthly-report` (dias 1–3), `training_class_cleanup_every_minute`.
Não há cron para publicar comunicados agendados (`portal_publish_due_comunicados`): depende do bot estar no ar.

## 6. Usuários e vistorias fora da organização (pedido do Pedro, 13/12)

Vistorias com `municipio = 'Cataguases'`: 98. Só **20** têm `organization_id` da org Cataguases; **78 estão sem organização**
e por isso não aparecem no painel da prefeitura.

| Autor das 78 | Vistorias | Período |
|---|---|---|
| Membro ativo da org hoje (vistoria anterior ao vínculo/F1) | 16 | 28/04 a 17/09 |
| Conta individual ("profissional"), sem organização | 8 | 08/08 a 03/12 |
| Usuário sem vínculo nenhum (inclui conta interna com `municipio = 'Sistema'`, 56 vistorias no total) | 54 | 18/07 a 05/12 |

Usuários: 36 no total. 11 são membros ativos de alguma org. 13 são contas individuais aprovadas, com `municipio` nulo
e sem organização; outros 6 agentes sem vínculo (4 não aprovados). Muriaé (12 vistorias) e Ubá (2) seguem sem org.

Causas:
1. Não houve backfill de `vistorias.organization_id` quando o multi-tenant entrou (F1, 18/09): vistorias antigas de quem hoje é membro ficaram nulas.
2. Quem se cadastra pelo caminho "conta profissional" vira conta individual sem `municipio` e sem org, mesmo sendo da prefeitura.
3. A ação do console "vincular agente a organização" (`internal_assign_customer_to_organization`) nunca funcionou na versão publicada (achado W2, `supabase.rpc` sem contexto) — corrigido na branch V4, ainda não publicado.
4. O acesso da prefeitura é por `organization_id`, não por município; vistoria sem org é invisível para ela.
