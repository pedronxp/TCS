# Roteiro TCS — dezembro/2026

Auditoria feita em 12/12/2026 sobre `main` @ `1aae730` (leitura de código; nada foi alterado no banco).
Itens "a confirmar" dependem do banco remoto ou de teste em aparelho. Caminhos relativos à raiz do repo.

Verificação executada: `npx tsc --noEmit` limpo. `npx jest`: 463/464 —
`components/__tests__/OwnerInspectionArchiveAction.test.tsx` ("requires a reason and persists reversible
archive before refreshing") falha por timeout de forma consistente, mesmo isolado (causa não diagnosticada).

## Decisões do Pedro (12/12/2026)

1. **Design:** UI/UX nova do app, com cara profissional, feita com Claude Design.
2. **Cobrança:** sistema de cobrança fica **desativado por enquanto** (não remover a infraestrutura).
3. **Segundo fator (2FA/MFA):** remover o código de segundo fator usado para ativar/desativar coisas.
   Ações sensíveis passam a pedir **somente a senha** do owner ou do programador (developer).
4. Três frentes paralelas, cada uma em sessão e branch próprias:
   - **A — Design system e UI/UX do app** (Opus 5.5, esforço médio)
   - **B — Formulários, assinatura e fluxo de vistoria** (Sonnet 5.5, esforço alto)
   - **C — Motor do projeto, backend e sistema web** (Sonnet 5.5, esforço alto)

## Divisão de arquivos (para as frentes não colidirem)

| Frente | Dona de | Não toca |
|---|---|---|
| A | `constants/`, `components/ui/`, `components/brand/`, `design-tokens/`, `docs/design-system/`, protótipos | lógica de `app/(panel)/inspecoes/**`, `services/`, `context/`, `dashboard/`, `supabase/` |
| B | `app/(panel)/inspecoes/**`, `app/(panel)/admin/{form-editor,editor-perguntas,risco-config}.tsx`, `app/(panel)/qe/**`, `utils/riscoUtils.ts`, `utils/laudoPdfBuilder.ts`, `utils/imageCompression.ts`, `utils/documentAcknowledgementDatabase.ts`, `services/DocumentAcknowledgementService.ts`, `services/georeferencedPhotoService.ts`, `assets/` (formulários), `components/SignaturePad*` | `dashboard/`, `supabase/`, `context/`, `services/SyncService.ts`, `constants/` |
| C | `context/`, `services/SyncService.ts`, `services/SessionService.tsx`, `services/NotificationService.ts`, `utils/database.ts`, `utils/subscription.ts`, `app/_layout.tsx`, `app/(panel)/_layout.tsx`, demais telas de `app/(panel)/` fora de `inspecoes`/`qe`/form-editor, `components/billing/`, `components/Owner*`, `dashboard/`, `supabase/`, `bot-whatsapp/`, `.github/` | `app/(panel)/inspecoes/**`, `constants/`, `components/ui/` |

Se uma correção exigir arquivo de outra frente, anotar no relatório final em vez de editar.

---

## Frente A — Design system e UI/UX do app

Situação: há **nove direções visuais concorrentes** nos documentos e o código não segue nenhuma por inteiro.

| Data | Documento | Direção |
|---|---|---|
| 08-01 | `docs/tcs-mobile-v5-implementation-plan.md` | verde `#2F6B5B`, só claro |
| 08-05 | `docs/REDESIGN-MINIMALISTA.md` | verde `#1F5B4E` |
| 08-05 | `docs/SISTEMA-DESIGN-RECOMENDACOES.md` | "documento único", verde `#15774A` |
| — | `docs/TCS_Mobile_V2_Earth_Blueprint.md` | papel/areia/marrom |
| 08-11 | `docs/superpowers/specs/2026-08-11-tcs-theme-system-design.md` | grafite monocromático |
| 10-17 | `docs/superpowers/specs/2026-10-17-identidade-visual-tcs-design.md` + `docs/design-system/01,03,04` | Graphite `#09090B` + esmeralda `#10B981`, marcado "Aprovado" |
| 11-10 | `docs/superpowers/specs/2026-11-10-tcs-mobile-ios-design.md` | iOS claro, azul, "sem esmeralda" (aguardando aprovação) |
| 11-12 | `design-tokens/tokens.json` v4 | "papel e tinta": creme + laranja `#D9541E` |
| código | `constants/Colors.ts` | neutro `#171717`/`#FAFAFA`, sucesso `#22C55E` |

Achados:
- A1. `design-tokens/tokens.json` gera `constants/tokens.ts` e `dashboard/src/design-tokens.css`, e **nenhum dos dois é importado**. O app usa `constants/Colors.ts`, `Spacing.ts`, `Typography.ts`.
- A2. Cores de risco R1–R4 têm ~8 definições diferentes (docs, `tokens.json:34-37`, `constants/Colors.ts:18`, `components/brand/TCSBrand.tsx:7`, `dashboard/src/index.css:61-64`, `dashboard/src/components/customers/CustomerMap.tsx:210-213`). É o dado mais sensível do produto e muda entre app, web e PDF.
- A3. Contraste abaixo de AA no app: `successText`/`riscoR1Text` `#22C55E` sobre `#FAFAFA` ≈ 2,2:1 (`Colors.ts:18,179,189`; usado em `app/(panel)/master/contratacoes.tsx:254`, `components/subscription/PlanCatalogScreen.tsx:248`); `warningText` ≈ 3,2:1; botão `danger` no dark ≈ 3,7:1 (`components/ui/Button.tsx:138-142`).
- A4. Regras de `docs/design-system/04-mobile.md` não implementadas: `maxFontSizeMultiplier`, `useFieldTheme` (tema claro forçado em wizard/foto/mapa), reduce motion — zero ocorrências. Fontes: `constants/Typography.ts:27` usa fonte do sistema; sem `useFonts`.
- A5. Escalas divergentes: `constants/Spacing.ts` (4/8/12/16, raio 6/12/16/24) × `tokens.json:68-91`. Press-scale 0.99 em vez de 0.97 (`Button.tsx:193`, `Card.tsx:81`, `ModuleCard.tsx:51`). `hitSlop={8}` em `components/ui/StateBanner.tsx:35`.
- A6. `app.json`: splash branco (`:58,61`), cor de notificação `#2F7D6D` (`:69`) — ambos fora da marca documentada.
- A7. 38 hex literais em 18 arquivos de `app/` e `components/`; sem validador no CI mobile.
- A8. `docs/design-system/05-contraste.md` audita o `tokens.json` creme/laranja, que não é o que está na tela.
- A9. `ThemeContext.tsx:7` expõe 7 modos; os docs falam em "só claro" ou "claro e escuro".

Entregas esperadas: uma direção única escolhida e justificada; os outros documentos marcados como substituídos; tokens numa fonte só que o app realmente importa; componentes base em `components/ui/` alinhados; protótipos das telas principais (login, dashboard por papel, lista de vistorias, wizard, resultado, perfil, assinatura) para o Pedro aprovar **antes** de reestilizar telas reais.

---

## Frente B — Formulários, assinatura e fluxo de vistoria

Cálculo de risco e formulários:
- B1. **Alto.** Risco de formulário personalizado truncado em 10: editor permite `pesoRisco` 0–100 (`app/(panel)/admin/editor-perguntas.tsx:279-284`) e o cálculo limita o total a 10 (`utils/riscoUtils.ts:485-504`). Com limites 0–100 tudo vira R1; sem limites quase tudo vira R4. O fallback R1 0-24 … R4 75+ descrito no `CONTEXT.md` não existe no código. `admin/risco-config.tsx` grava em `risk_configs`, que nenhum cálculo lê.
- B2. **Alto.** Offline, o mesmo formulário calcula risco menor: `formularios_cache` não guarda `codigoSistema` (`utils/database.ts:174-186`, `inspecoes/selecao-formulario.tsx:141-145,223-233,291`); sem ele as regras de deslizamento/edificação e a observação condicional não são aplicadas, e o modelo aparece duplicado na lista. (A migração SQLite em `utils/database.ts` é da frente C — combinar no relatório.)
- B3. `utils/riscoUtils.ts:505` usa `params.formularioId` em vez de `formularioRef`; modelo publicado perde `resultadoCodigo`/`resultadoLabel`.
- B4. Ramo `ponderada_max_elemento` em `wizard.tsx:387-426` sem uso nos assets; se um formulário do banco usar, R3 e R4 mostram 10.

Salvamento e rascunho:
- B5. **Alto.** Rate limit online impede salvar: se `enforce_my_operational_rate_limit` falhar por rede, a vistoria não é gravada nem no SQLite (`wizard.tsx:539-545`, `utils/rateLimitUtils.ts:14-20`). Gravar local primeiro.
- B6. Vistoria duplicada ao retomar rascunho: insert local em `wizard.tsx:598`, rascunho só apagado em `:735` depois de RPCs e uploads sem timeout. Exceção após o insert mostra "tente novamente" e duplica.
- B7. Chave do rascunho `@draft_wizard_{formularioId}_v{versao}` sem usuário nem imóvel (`wizard.tsx:159,195-203`); autosave perde a última resposta no desmonte.
- B8. Sync imediato do wizard corre em paralelo ao `syncPendentes` sem trava (`wizard.tsx:623-713`) — a confirmar; precisa de API de lock da frente C.

Assinatura, ciência e documentos:
- B9. **Alto.** Ciência do morador presa em `syncing` para sempre se o app morrer no envio (`utils/documentAcknowledgementDatabase.ts:282-298`, `services/DocumentAcknowledgementService.ts:335`). Reverter `syncing` antigo para `pending` no início do sync.
- B10. Imprimir e Compartilhar geram nova versão do laudo sem lock, rate limit nem cooldown (`inspecoes/resultado.tsx:656-763,1126-1127`); nova versão invalida a anterior, que pode já ter ciência coletada. `laudo.tsx:174-272` e `relatorio.tsx:292` são fluxos paralelos sem as mesmas proteções.
- B11. "Abrir cópia salva" não abre nada: `laudo_url` nunca é assinado antes do `Linking.openURL` (`resultado.tsx:843-845`).
- B12. PDF gerado offline é enfileirado com URI de cache (`resultado.tsx:507-530,612-621`); se o sistema limpar o cache o upload falha para sempre.
- B13. Excluir vistoria local não remove `generated_documents_local` nem eventos de ciência → falha de sync perpétua (`inspecoes/index.tsx:284`, `inspecoes/[id].tsx:123`).
- B14. **Regra violada.** CPF no Termo de Interdição em três telas e no PDF (`resultado.tsx:271,1079-1087,1454-1461`; `laudo.tsx:110,128,566-573`; `relatorio.tsx:260,340,884-891`; `utils/laudoPdfBuilder.ts:97,338-339`). O `CONTEXT.md` proíbe CPF; decisão do Pedro pendente — **perguntar antes de remover**.

Fluxo:
- B15. Vistoria devolvida pelo QE não tem caminho de correção/reenvio no app, embora a tela do revisor prometa (`resultado.tsx:1224`, `qe/[id].tsx:128`).
- B16. Filtros por `municipio` do perfil × município do GPS/CEP gravado na vistoria (`dados-iniciais.tsx:120-129,193-199`; `[id].tsx:143-146,162`; `index.tsx:163,184-186`): na divisa a vistoria some da lista e não abre.
- B17. Compressão de fotos fora da regra 72%/1280 px: 854 px, recompressão dupla, só largura limitada (`utils/imageCompression.ts:8,64-90`; `services/georeferencedPhotoService.ts:303-323,368-372`).
- B18. `inspecoes/risco.tsx` é redirecionador morto.
- B19. Sem contexto de assinatura, todos os modelos ficam bloqueados (`selecao-formulario.tsx:278-284` via `utils/subscription.ts`). Com a cobrança desativada isso não pode bloquear formulário — a correção em `utils/subscription.ts` é da frente C.

Planejamento de novos modelos: catálogo atual em `assets/` (árvore, deslizamento, risco estrutural, inundação, incêndio em vegetação, pontes/passarelas, drenagem). Plano existente e não executado: `docs/superpowers/plans/2026-11-01-formularios-v3-documentos.md` (0/33).

---

## Frente C — Motor, backend e sistema web

### C-0. Decisões a aplicar
- **Cobrança desativada:** um interruptor único (ex.: `billing_settings`/`portal_rollout_settings`) que faça o motor `billing_daily_engine` e `expire_overdue_trials` não gerarem fatura, não suspenderem e não expirarem; esconder faturas/banners/checkout no app, portal e console; nenhuma rota do app bloqueada por status de assinatura. Não apagar tabelas, RPCs nem telas.
- **Remover segundo fator:** tirar a exigência de AAL2/código do autenticador das ações sensíveis e trocar por **confirmação de senha** (reautenticação) restrita a owner e developer. Pontos conhecidos: `dashboard` (`HighRiskDialog` e chamadas `mfa.*`), `components/OwnerInspectionArchiveAction.tsx`, RPCs que lançam `aal2_required` em `supabase/migrations/`. Manter justificativa, `operation_id` e trilha de auditoria.

### C-1. App — motor (auth, sync, sessão)
- C1. **Crítico.** Boot offline deixa o usuário aprovado fora do app: erro de rede na RPC de perfil devolve `null` em vez de cair no cache (`context/AuthContext.tsx:64-86,159-197`).
- C2. **Alto.** Falha de rede no `TOKEN_REFRESHED` zera o perfil e joga o usuário no onboarding, desmontando o wizard (`AuthContext.tsx:255-265`).
- C3. **Alto.** Agendamento concluído pelo agente nunca sincroniza: `syncAgendamentos` sempre chama `upsert_operational_appointment`, que rejeita quem não é o criador (`services/SyncService.ts:527-555`).
- C4. Toda vistoria offline com foto falha na 1ª sincronização (fotos sobem antes de a vistoria existir no servidor, `SyncService.ts:194-199`).
- C5. Filas de agendamentos, documentos e ciências não são filtradas por usuário (`utils/documentAcknowledgementDatabase.ts:200-206`, `utils/database.ts:992-997`).
- C6. Organização suspensa não consegue sair da conta nem ler vistorias (`app/(panel)/_layout.tsx:56-66`). Com a cobrança desativada, a trava deve ficar inerte.
- C7. `utils/subscription.ts:12-24`: `context === null` nega tudo. Distinguir "desconhecido" de "negado".
- C8. Papéis errados na coordenação: testa `owner/coordinator/supervisor`, tipo real é `master/admin/supervisor/agent` (`app/(panel)/coordenacao.tsx:41`, `assinatura.tsx:~70`).
- C9. Checagens de papel inconsistentes (`admin/usuarios.tsx:77,122` barra owner; `equipe`, `agente`, `coordenacao`, `grupos`, `agendamentos` sem guarda de rota).
- C10. Menores: `components/ForceUpdateGate.tsx:47-51` (cache de regra revogada), `services/SessionService.tsx:40-47` (alertas empilhados), `utils/database.ts:72-78` (`db` atribuído antes da migração), toques de notificação sem destino (`services/NotificationService.ts:88`, `app/_layout.tsx:51-74`), agendamentos excluídos no servidor ficam no cache (`agendamentos/index.tsx:137-145`).
- C11. Mapa usa Google Maps com chave versionada em `app.json:24`, contra a regra do `CONTEXT.md` (`app/(panel)/mapas.tsx:6,675`). `README.CLIENT.md:229` diz que a troca foi intencional — **perguntar ao Pedro** qual regra vale; a chave deve ser restrita/rotacionada de qualquer forma.
- C12. `constants/CommercialPlans.ts` fixo contradiz a tabela `plans`.
- C13. Teste que falha: `components/__tests__/OwnerInspectionArchiveAction.test.tsx` (ver topo).

### C-2. Sistema web (`dashboard/`)
- W1. **Crítico.** `subscriptionStatuses` não inclui `'suspended'` (`src/lib/portal.ts:27-29`): org suspensa perde o portal e cai no onboarding.
- W2. **Crítico.** `supabase.rpc` extraído para variável perde o `this` e sempre lança: `src/pages/portal/PortalAcknowledgementsPage.tsx:116`, `src/pages/CustomerDetailPage.tsx:1400,1422,1452`, `src/hooks/useUsuarios.ts:64`. Testes mockam e não pegam.
- W3. **Alto.** Campanha com UF e sem município vai para o Brasil inteiro (`src/pages/NotificationCampaignsPage.tsx:56,89`); aviso de "sem destinatários" lê o campo errado (`:81`).
- W4. **Alto.** Fuso: cada salvamento em Assinaturas desloca 5 datas em +3 h (`src/pages/SubscriptionsPage.tsx:802-808`); comunicado agendado desloca 3 h e expiração +1 dia (`src/pages/portal/PortalComunicadosPage.tsx:314-315`); datas um dia antes em `CustomerDetailPage.tsx:818,1023-1027,1055`.
- W5. **Alto.** "Armazenamento (GB)" gravado em bytes sem conversão (`src/pages/PlansPage.tsx:105,774,853`).
- W6. **Alto.** "Limites personalizados" não têm efeito e apagam `overrides` reais (`SubscriptionsPage.tsx:634,651-667`); a tela lista só 4 assinaturas (`:740-743`); MRR inflado (`:732-733,757-769`).
- W7. **Alto.** Loop `/login` ↔ `/auth/callback` para staff restrito (`src/pages/LoginPage.tsx:50-54`, `src/lib/account-entry.ts:69-82`).
- W8. **Alto.** Falha transitória de perfil derruba o staff para o onboarding de cliente (`src/contexts/AuthContext.tsx:97-139`); todo evento de auth desmonta o portal e apaga rascunhos (`src/contexts/PortalAuthContext.tsx:96,145-154`).
- W9. **Alto.** Diálogo de permissões do Staff pode apagar todas as exceções (`src/pages/StaffPage.tsx:128-139,170-178`); "Revogar sessão" derruba a primeira da lista sem identificar (`src/pages/SessionsPage.tsx:109,284-298`).
- W10. Faturas: aprovar comprovante em um clique sem confirmação; erros viram "vazio"; update com 0 linhas mostra sucesso; campo vazio vira 0 dias (`src/pages/FaturasPage.tsx:88-122,206-216,244,269,358,375,465`). Portal oferece checkout que não pode funcionar (`src/pages/portal/PortalBillingPage.tsx`, `CheckoutReturnPage.tsx`). → tudo isso fica **escondido** com a cobrança desativada.
- W11. Invalidação com chave errada após bloquear/liberar membro (`CustomerDetailPage.tsx:1578`); Assinaturas e Suporte só enxergam os 100 primeiros clientes.
- W12. Cache do React Query sobrevive ao logout e "Sair" é global, deslogando o app do agente (`PortalAuthContext.tsx:297-306`).
- W13. Comunicados: publicar/disparar e ações destrutivas sem confirmação; texto `localhost:8787` exposto (`PortalComunicadosPage.tsx:294,364,533,547,659,711,759`).
- W14. CSV sem neutralizar fórmulas (`AnalyticsPage.tsx:50-52`, `PortalModulePage.tsx:84`, `PortalReportsPage.tsx:177`); `href` livre em `PortalWhatsAppPage.tsx:349,371`.
- W15. Select de papel/status mostra valor diferente do enviado (`PortalTeamMemberPage.tsx:22,31,57`).
- W16. Tipos desatualizados e casts escondendo contrato (`src/hooks/useTokens.ts:54-60`; RPCs fora de `src/types/supabase.ts`).
- W17. Recuperação de senha diz que falhou quando a senha já foi trocada (`PortalPasswordRecoveryPage.tsx:111-124`); `returnTo` perdido; CTA "Iniciar nova vistoria" aponta para `?nova=1` que ninguém lê; "Exportar PDF" nunca exporta.
- W18. Temas dracula/nord/gruvbox sem tokens semânticos, contraste ~1:1 (`src/index.css:227-315`); variáveis inexistentes em uso (`--chart-1`, `shadow-preview`); `Sonner.tsx:4` preso ao tema claro.
- W19. Router diverge do manifesto de rotas (`/app/avisos`, `/checkout/retorno` sem guard); páginas mortas: `UsuariosPage`, `OcorrenciasPage`, `MapaPage`, `AgendamentosPage`, `LaudosPage`, `RelatoriosPage`, `OrganizationsPage`, `PlaceholderPage`.

### C-3. Backend (`supabase/`) — vale para o repositório; confirmar no banco real antes de aplicar
- S1. **Alto.** `sync_finalized_inspection` aceita `fotoUrl`/`fotosUrls`/`laudo_url` do cliente sem validar e as Edge Functions os usam com service_role (leitura entre tenants, SSRF): `migrations/20260813202155_…:39`, `20261112011951_…:52,489-497`; `functions/generate-inspection-laudo/index.ts:84-107`, `archive-lifecycle/index.ts:232-238`, `restore-archive/index.ts:127-139`.
- S2. **Alto.** `password_recovery_requests` sem RLS nem REVOKE (`20260812130000_…:5`).
- S3. **Alto.** Buckets `fotos` e `laudos` continuam públicos em ambientes legados (`20260715000002_…:4-8`, `20260729160641_…:11-15`).
- S4. **Alto.** `admin_reset_password` executável, escopo por texto de município, sem auditoria (`20260715000001_…:7`; cópia em `reset-senha-rpc.sql`).
- S5. **Alto.** Notas internas de suporte legíveis pelo cliente via tabela (`20260716141609_…:517`).
- S6. **Alto.** `private.is_owner_admin` inclui `developer`, dando escrita direta por RLS (`20260813202155_…:216`). Como a decisão agora é "owner e programador", confirmar com o Pedro que isso é intencional.
- S7. **Alto.** `welcome-email` é relay aberto com injeção de HTML (`functions/welcome-email/index.ts:202-234`); `notify-expiring-tokens` sem autenticação e com código do convite no push.
- S8. Motor de cobrança (fica desligado, corrigir depois): org suspensa reativada fica sem cobrança (`20260918231955_…:57-92`); `billing_day` nunca gravado; comprovante em análise congela vencimento; trial × motor; cancelamento agendado nunca aplicado (`20260814092000_…:416`); datas em UTC.
- S9. **Bug.** Relatório mensal de retenção quebra todo dia 1: usa `nivel_risco`, a coluna é `"nivelRisco"` (`20260921111000_f9b_…:81-82`).
- S10. Inserts sem guarda em triggers de QE/inbox derrubam a operação principal; parecer longo impede devolver (`20260921102000_f4c_…:6`, `20261112011732_…:77`).
- S11. `qe_status_vistoria` sem autorização; papel cruzado entre orgs; auto-revisão permitida (`20260919133405_f4a_…:159`).
- S12. `sync_finalized_inspection` não confere o dono da vistoria existente; ano do protocolo vem do cliente (`20260813202155_…:98`).
- S13. Autorização residual por município em mídia/upload (`20261112011732_…:468-501`, `20261112011951_…:112-118`).
- S14. `send-monthly-report`: HTML sem escape e segredo em tabela `ai_cron_settings` que não existe nas migrations.
- S15. `send-auth-email/_standalone.ts` sem verificação de assinatura — confirmar qual versão está publicada.
- S16. Processo: baseline ausente (tabelas e funções criadas fora das migrations), migrations não idempotentes, 33 testes pgTAP fora do CI, 8 Edge Functions citadas no `CONTEXT.md` que não existem no repo e 7 que existem e não são citadas.

### C-4. Processo, release e bot
- P1. **Alto.** Todo merge que toca `app/**` vira atualização obrigatória para todos (`.github/workflows/auto-apk-release.yml:55-59,184-218`).
- P2. **Alto.** Release manual com profile `production` gera AAB salvo como `.apk` (`auto-apk-release.yml:18`, `eas.json:33-37`); corrida no bump de versão (`:96-103`).
- P3. **Alto.** CI não roda testes do bot, pgTAP nem scripts `test:*`; `render.yaml:10` faz deploy do bot mesmo assim.
- P4. Filtro de paths do auto-release omite `components/`, `services/`, `utils/`, `context/`, `constants/`.
- P5. Actions de terceiros por tag mutável em job com `contents: write`; workflows sem bloco `permissions`.
- P6. 18 branches `dependabot/*` com correções de segurança sem merge (`ws`, `protobufjs`, `node-forge`, `undici`, `vite`…); 26 branches já mergeadas para apagar; `fix/sync-upload-vistoria-media` e `codex/fix-document-training-flow` com trabalho não integrado.
- P7. Deriva de versão: README 1.3.60, CHANGELOG 1.3.4, docs dizem Expo 54, `package.json` é 1.3.72 / Expo 58 / RN 0.88. `canvas` e `sharp` em `dependencies`.
- P8. `CONTEXT.md` contradiz a si mesmo (F7, lista de pendências, contagem de functions, "Bot com IA").
- Bot: contador de reconexão nunca zera (`bot-whatsapp/index.js:331,474-479`); sessão zumbi após retry falho (`:501-503`); fila com bloqueio de cabeça e reentrega tardia (`:700-753`); duplicata no fallback (`:710-726`); `/healthz` acoplado ao Supabase (`:828-838`); `syncFullHistory: true` importa a agenda inteira (`:374`, LGPD).

## Ordem sugerida

1. **Semana 1 — estancar:** C1, C2, W1, W2, S2, S3, S7, S9; aplicar "cobrança desativada" e "sem segundo fator"; B5, B9.
2. **Semana 2 — dados corretos:** B1, B2, B6, C3, C4, W3, W4, W5, S1, S4, S5, P1.
3. **Semana 3 — fluxos:** B10–B16, W6–W13, S10–S13, bot.
4. **Em paralelo:** frente A entrega direção e protótipos na semana 1; reestilização das telas só depois da aprovação e de B/C estabilizarem os fluxos.
5. **Depois:** novos modelos de formulário (plano da frente B), limpeza de branches e docs (P6–P8), reativar cobrança com S8 corrigido.

## Não auditado

Telas `master/*`, `internal/*`, `treinamento/*`, `grupos/*`, maior parte de `admin/*`; ~150 das 201 migrations (só varredura); páginas do console `Forms`, `RiskRules`, `Builds`, `Audit`, `Devices`, `Protocol*`, `ia/*`; testes Playwright; estado real do banco, buckets, crons e deploys.
