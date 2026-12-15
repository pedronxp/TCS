# 08 · Revisão visual da implementação (fase 3, lotes 4a e 4b)

> Revisão **só de leitura**, feita em 13/12/2026 pela Frente A sobre os commits `658d02f` (fase 3, navegação, Mais e sino), `dc51836` (lote 4b, Início e telas do dia a dia) e `5c42712` (lote 4a, vistoria), na branch `tcs-modelo-v4-2026-12-13`.
> Referências: `00-fonte-de-verdade.md` §2–6c, `06-plano-implementacao.md` e as pranchas `.dc.html` do canvas (Inicio-agente, Inicio-supervisor, Interno-Inicio, Rotina-Modulos, Comp-Menu-mais, Comp-Navegacao-perfis, Rotina-Avisos, Rotina-Agenda, Perfil, Rotina-Treinamento*, Rotina-Assinatura-plano, Rotina-Suporte, Vistorias, Vistoria-*, Wizard, Resultado).
> Números de linha conferidos no working tree em 13/12. Outras sessões estão editando a branch ao mesmo tempo, então as linhas podem ter mudado.

## Resumo

A estrutura aprovada está no código. A barra de abas usa o `TabBar` do kit: no máximo 5 abas, selo "99+", rótulos de acessibilidade, e a barra some no wizard, no resultado e na assinatura. Agente, supervisor, admin e master têm as abas do §6b. A tela Mais tem as 5 seções fixas e não repete o que já está na barra. O sino está no Início da equipe interna. As telas dos lotes 4a e 4b passaram a usar o kit iOS (`LargeTitle`, `InsetGroup`/`InsetRow`, `IconTile`, `RiskBadge`/`RiskPill`, `Segmented`, `StateBanner`) quase sempre no lugar de estilos feitos à mão. Não há "Crítico" como rótulo de risco. Não há PNG/JPG novo: as imagens de referência do wizard são `.webp`. Os banners offline são todos em linha e não bloqueiam nada.

Os problemas mais graves:

1. **CPF** continua no formulário do termo de interdição em três telas de vistoria.
2. O **wizard não usa o tema de campo**: no modo escuro, ele escurece.
3. O banner de risco do wizard e o cartão de conduta do resultado pintam o risco com a **escala antiga** de `utils/riscoUtils.ts`: R3 sai vermelho, não laranja.
4. Quatro telas raiz abrem com **"Olá, Fulano"**, não com o título "Início"/"Treinamento". A regra do §2 proíbe essa saudação.
5. **Suporte e auditor** têm "Mais" no meio da barra: a regra diz que Mais é sempre a última aba.

Também há diferenças visíveis de conteúdo entre as pranchas e as telas de Início, Mais, Perfil e Avisos (P2). E há telas de aba com o botão "Voltar", que não deveriam ter.

Contagem: **P1 = 7 · P2 = 21 · P3 = 16** (44 itens).

## Divergências por tela (ordenadas por prioridade)

Frente: **B** = `inspecoes/**`, `utils/`, `services/` · **C** = demais telas do app e dashboard · **A** = kit `components/ui` (fora de B/C, listado para registro).

### P1: quebra regra ou fluxo

| # | Tela / rota | Arquivo:linha | Protótipo / regra | Código | Frente |
|---|---|---|---|---|---|
| 1 | Laudo · modal "Termo de interdição" (`/inspecoes/laudo`) | `app/(panel)/inspecoes/laudo.tsx:570-577` (+ `:112`, `:130`, `:375-381`) | §2 e §5: "Sem CPF em nenhuma tela". Na prancha Vistoria-Laudo, o termo pede Nome, Endereço (Rua, Número, Complemento, Bairro, Cidade) e Telefone. | `FormField label="CPF"` com máscara `000.000.000-00`, pré-preenchido com `respJson['CPF do Responsável']`. | B |
| 2 | Relatório · modal do termo (`/inspecoes/relatorio`) | `app/(panel)/inspecoes/relatorio.tsx:864-872` (+ `:254`, `:336`, `:550-556`) | Idem. | O mesmo campo CPF. | B |
| 3 | Resultado · modal do termo (`/inspecoes/resultado`) | `app/(panel)/inspecoes/resultado.tsx:1446-1454` (+ `:278`, `:1089-1096`) | Idem. | O mesmo campo CPF. O lote 4a só trocou o visual e manteve o campo. | B |
| 4 | Wizard (`/inspecoes/wizard`) | `app/(panel)/inspecoes/wizard.tsx:185` | §2: "Campo é sempre claro: wizard, câmera e mapa usam `FieldTheme` / `useFieldTheme()` mesmo com o app no escuro". | `const { theme } = useTheme();`. Nenhuma tela de `app/` usa `useFieldTheme`, então o wizard fica escuro no modo escuro. | B |
| 5 | Wizard, banner "Risco atual", e Resultado, cartão "Conduta metodológica" | `app/(panel)/inspecoes/wizard.tsx:1088-1089`; `app/(panel)/inspecoes/resultado.tsx:1021`, `:1257-1258`; origem `utils/riscoUtils.ts:200-205` (`RISCO_CORES`) | §3: R1–R4 iguais em app, web e PDF (R1 `#1E7A4A`, R2 `#F2C230`, R3 `#DF6510`, R4 `#C62A21`). | `apresentacao.cor` vem de `RISCO_CORES` (`#10B981`, `#F59E0B`, `#EF4444`, `#DC2626`): R3 aparece vermelho, quase igual ao R4. A cor também é usada como texto/contorno (`cor + '1A'`, `color={cor}`), o que §3 proíbe. Pendência já listada no §8, mas agora fica visível em telas restilizadas. | B |
| 6 | Início do agente, do supervisor, da equipe interna e do treinamento | `app/(panel)/dashboard.tsx:141`; `app/(panel)/supervisor/index.tsx:120`; `app/(panel)/internal/index.tsx:142`; `app/(panel)/treinamento/index.tsx:141` | §2: "Sem: … 'Bom dia, Fulano'". As pranchas trazem título grande **"Início"** (Inicio-agente, Inicio-supervisor, Interno-Inicio) ou **"Treinamento"** (Rotina-Treinamento), com a data e o perfil no subtítulo. | Título `Olá, {primeiro nome}`. Na equipe interna, além disso, o título é um `Text` 28/34 extrabold com sobretítulo em caixa-alta, não o `LargeTitle` 34/41. | C |
| 7 | Barra de abas · suporte e auditor | `components/BottomNavBar.tsx:65` | §6b e Comp-Navegacao-perfis: "a última é sempre **Mais**". | `[home('/internal'), MAIS, PERFIL]`: Mais fica no meio e Perfil é a última aba. A decisão sobre esses papéis está em aberto (06, decisão 2), mas a ordem quebra a regra de qualquer jeito. | C |

### P2: visivelmente diferente

| # | Tela / rota | Arquivo:linha | Protótipo / regra | Código | Frente |
|---|---|---|---|---|---|
| 8 | Barra de abas · programador | `components/BottomNavBar.tsx:59-63` | §6b: owner **e programador**: Início · Municípios · Mapa · Qualidade · Mais. Comp-Navegacao-perfis diz "owner · suporte". | Programador: Início · (Mapa) · Mais. O comentário explica que a rota e o servidor recusam Municípios e Qualidade para esse papel. **A confirmar com o Pedro**: corrigir o §6b ou liberar as rotas. | C |
| 9 | Selo de Avisos (aba, sino e linha de Mais) | `components/BottomNavBar.tsx:112,121`; `app/(panel)/internal/index.tsx` (sino); `context/NotificationContext.tsx:41-62,100-105` | 06 fase 3, passo 2: "Avisos = não lidos (serviço de avisos já existente)". | `badgeCount` vem do selo do sistema operacional (`getBadgeCount`, só com permissão de push) ou de `atualizarBadge`, chamado pela tela de Avisos. **A confirmar**: sem permissão de notificação e antes de abrir Avisos, o selo pode ficar em 0 mesmo com avisos não lidos. | C |
| 10 | Vistorias (aba raiz) | `app/(panel)/inspecoes/index.tsx:358-366` | §2: "‹ Voltar" só em telas de detalhe. A prancha Vistorias é uma tela raiz com título grande, sem voltar. | `LargeTitle` com botão "Voltar" (`chevron-left`, `safeBack('/(panel)')`) à esquerda do "+". | B |
| 11 | Vistorias · filtros e busca | `app/(panel)/inspecoes/index.tsx:435`, `:449-457`, `:321-327`, `:405-418` | A prancha Vistorias tem busca "Endereço, bairro ou protocolo", sheet "Filtros" com R1–R4 por contagem e "Ordenar por", lista agrupada por data e linha de rascunho "Etapa x de 9 · Continuar". | Placeholder "Buscar endereço, município ou agente" e a busca **não** procura por protocolo. Filtro `Segmented` Todas/Pendentes/R3 e R4. Grupo "Total/Pendentes" que não está na prancha. Lista única, sem seções por data. | B |
| 12 | Vistorias · selo de risco em formulários de árvore | `app/(panel)/inspecoes/index.tsx:65`, `:88`; idem `laudo.tsx:403` | `agente.tsx` e `supervisor/index.tsx` não mostram `RiskBadge` para `avaliacao_arvore_cbmmg_v1` (metodologia própria). | Mostra `RiskBadge` com `nivelCompatibilidade` ao lado do rótulo da metodologia, o que pode dar "R1" ao lado de outro rótulo. **A confirmar** com um caso real. | B |
| 13 | Wizard · opções de resposta | `app/(panel)/inspecoes/wizard.tsx:950-977`, estilos `:1194-1198` | Prancha Wizard: lista agrupada `role="radiogroup"` com linhas `role="radio"` de 64 pt (§5: "opções do wizard 64"). | Grade de cartões em duas colunas (`width: '47%'`, `minHeight: 112`) em `TouchableOpacity` **sem** `accessibilityRole`/`accessibilityState`: o leitor de tela não anuncia "selecionado". | B |
| 14 | Foto (`/inspecoes/foto`) | `app/(panel)/inspecoes/foto.tsx:52` | §2: câmera sempre no tema claro de campo. | `useTheme()`. **A confirmar** se esta tela conta como "câmera" (a captura em si é do sistema). | B |
| 15 | Mais · cabeçalho de perfil | `app/(panel)/modulos.tsx:151` | Rotina-Modulos e Comp-Menu-mais: depois do título e da busca, vem um cartão com avatar de iniciais, nome e "Perfil · organização". | Só `LargeTitle` com o subtítulo de papel. O perfil virou a linha "Meu perfil" em Conta. | C |
| 16 | Mais · itens por seção | `app/(panel)/modulos.tsx:67`, `:89-92` | Rotina-Modulos: **Suporte** em Conta para todos. "Relatórios técnicos" em **Qualidade**. **Nova vistoria** também para o supervisor. Admin: Coordenação, Usuários e convites, Formulários, Regras de risco e Protocolo documental. Nomes "Plano" e "Indicadores". | `CONTA = [Treinamento, Minha assinatura, Meu perfil]`, sem Suporte. Relatórios em Operação. Supervisor sem Nova vistoria. Admin só com Estatísticas e Personalizar painel. **A confirmar**: as próprias pranchas divergem (Comp-Navegacao-perfis usa outras seções), e parte dos itens de admin é "Web" em Admin-Inicio. | C |
| 17 | Mais · banner de administração | `app/(panel)/modulos.tsx:171-179` | Rotina-Modulos: o banner "Administração no painel web" aparece **só para o admin**. | Aparece para admin, master e toda a equipe interna, fora o owner em modo operar. O título também é outro: "Administração disponível no painel web". | C |
| 18 | Início do agente · conteúdo | `app/(panel)/dashboard.tsx:206-268` | Inicio-agente: métricas **Hoje / Para enviar / Devolvidas / Semana R3–R4**, cartão de sincronização ("Tudo sincronizado"), "Coleta · Nova vistoria · Funciona sem sinal" com rascunho, "Pendências", "Agenda de hoje" e "Recentes". | Métricas "Vistorias hoje / Requer atenção / Total realizado", cartão "Nova vistoria" e grupo "Acesso rápido" com Vistorias, Mapa e Avisos, que **repetem a barra de abas**. Sem Pendências, Agenda de hoje nem Recentes. | C |
| 19 | Início do supervisor · conteúdo | `app/(panel)/supervisor/index.tsx:174-235` | Inicio-supervisor: Hoje / Em campo / **Fila do QE** / **R4 aberto**, distribuição de risco com `Segmented`, "Para revisar" e "pedidos sem agente". | "Visão geral" (3 `MetricCard`), "Desempenho da Equipe" e "Registro de Operações". Sem a fila do QE nem a distribuição de risco. | C |
| 20 | Início da equipe interna · acesso rápido | `app/(panel)/internal/index.tsx:224-250` | Interno-Inicio: título de seção 20/25 "Acesso rápido · n ferramentas" em **lista agrupada**, com Administrar TCS, Qualidade, Vistorias, Equipe interna, Tokens, Nova vistoria, Vistoria de teste, Modo do proprietário e Minha conta. | Grade de `ModuleCard` (47 %) com `SectionHeader`. Itens extras: "Caixa de entrada" (repete o sino), "Mapa tático" (repete a aba) e "Mais" (repete a aba). | C |
| 21 | Avisos · tela empurrada pelo sino | `app/(panel)/avisos/index.tsx:450` | Para owner e programador, Avisos não é aba (§6b): entra pelo sino, logo é uma tela de detalhe com "‹ Início". | `LargeTitle` sem voltar. No iOS sobra o gesto de borda; no Android, o botão do sistema. A barra fica visível sem nenhuma aba ativa. | C |
| 22 | Avisos · lista | `app/(panel)/avisos/index.tsx:527-551` | Rotina-Avisos: lista agrupada com seções, `Segmented` de filtro e rótulo de severidade; "Marcar todos como lidos" no menu. | `Card` com contorno azul (`theme.primary`) nos não lidos e sem filtro segmentado. | C |
| 23 | Perfil (`/perfil`) | `app/(panel)/perfil.tsx:233`, `:329`, `:433`, `:485` | Prancha Perfil: título "Perfil", números (Vistorias, Nota do QE, Não enviadas) e grupos Conta / Aparência / Notificações / Segurança e dados / Suporte, terminando em "Sair da conta". | Título "Minha conta" com voltar e ação de ajuda. Grupos "Acesso e segurança" e "Preferências". "Encerrar sessão". Sem os números. | C |
| 24 | Municípios (aba de master e owner) | `app/(panel)/master/municipios.tsx:264-271` | Aba raiz: título grande, sem voltar. Estilo da fase 2 (lista agrupada). | `AppHeader` com `onBack`. O resto da tela continua no estilo antigo (cartões, 14 `fontSize` literais, `fontWeight: '700'`). Ela virou aba no `658d02f`, mas não entrou em nenhum lote. | C |
| 25 | Municípios · domínios | `app/(panel)/master/municipios.tsx:397-399`, `:413-415` | §5: alvo mínimo de 44 pt e `hitSlop` 12. | `TouchableOpacity` só com o ícone (18 e 14 pt), sem `hitSlop` nem tamanho mínimo. | C |
| 26 | Botões com ícone branco fixo (modo escuro) | `app/(panel)/assinatura.tsx:235`; `app/(panel)/suporte.tsx:163`; `app/(panel)/suporte/[id].tsx:208`; `app/(panel)/master/municipios.tsx:437-438` | §3, escuro: o primário é `#5AAEFF` com texto `#06182F` (`onPrimary`). | `color="#FFFFFF"` / `"#FFF"`: no escuro, o ícone branco sobre azul-claro fica abaixo de 3:1 e destoa do rótulo escuro do botão. | C |
| 27 | Wizard · pergunta | `app/(panel)/inspecoes/wizard.tsx:1191` | Prancha Wizard: pergunta em 22/28 bold (title2). | `FontSize.xl` (20) / 28. | B |
| 28 | InsetGroup (kit) | `components/ui/InsetGroup.tsx:138` | §2 "listas agrupadas inset (raio 10)" e as pranchas usam `border-radius:10px`. | `SpacingAlias.radiusLg` = 12. Vale para todas as telas acima. | A |

### P3: detalhe

| # | Tela / rota | Arquivo:linha | Protótipo / regra | Código | Frente |
|---|---|---|---|---|---|
| 29 | Mais · busca vazia | `app/(panel)/modulos.tsx:203-211` | "Nada encontrado · Nada com “q” para este perfil. · Limpar busca". | "Tente buscar por vistoria, equipe, mapa ou relatório." e o botão "Limpar". | C |
| 30 | Mais · rodapés e "Principal" | `app/(panel)/modulos.tsx:190-201` | Cada seção tem rodapé ("O trabalho de campo do dia." etc.), e "Nova vistoria" leva a pílula "Principal". | Sem `footer` no `InsetGroup` e sem a pílula (o código anterior tinha `badge: 'Principal'`). | C |
| 31 | Mais · cores dos ícones | `app/(panel)/modulos.tsx:46-50` | Agenda vermelho, Grupos índigo, Equipe laranja. | Agenda laranja, Grupos roxo, Equipe azul. | C |
| 32 | Mais · selo de Avisos | `app/(panel)/modulos.tsx:197` | Na barra, o selo é vermelho. | Na linha de Mais, a contagem aparece como texto cinza (`value`). **A confirmar** com a prancha (Comp-Menu-mais não mostra a linha Avisos). | C |
| 33 | Mais · campo de busca | `app/(panel)/modulos.tsx:222` | Corpo 17 (§4). | `FontSize.base` (15). O mesmo vale para `inspecoes/index.tsx` (`searchInput`). | C / B |
| 34 | Início interno · sino e perfil | `app/(panel)/internal/index.tsx` (sino, `accessibilityLabel`) | `aria-label="Avisos, 2 não lidos"`, e o perfil é um avatar com iniciais. | "Avisos, 2 novos", e o perfil é o ícone `user` em botão com contorno. O mesmo "novos" está em `components/ui/TabBar.tsx:65`. | C / A |
| 35 | Início interno · textos | `app/(panel)/internal/index.tsx` (banners "Acesso delimitado" e "Administração disponível na web"; "Vistoria de teste") | "A gestão completa permanece no painel web…"; "Pratique neste aparelho · não entra na base". | "…permanece disponível no painel web…"; "Pratique neste aparelho". | C |
| 36 | Início do agente · ação principal | `app/(panel)/dashboard.tsx:245` | Prancha: "Nova vistoria · Funciona sem sinal". | Botão "Iniciar vistoria" dentro de um cartão com o título "Nova vistoria". | C |
| 37 | Início do agente e do supervisor · título fixo | `app/(panel)/dashboard.tsx:140`; `app/(panel)/supervisor/index.tsx:118` | §2: o título grande recolhe para 17 ao rolar. | `LargeTitle` fora do `ScrollView`: não recolhe e ocupa a altura fixa. | C |
| 38 | Supervisor · títulos de grupo | `app/(panel)/supervisor/index.tsx:188`, `:209` | Cabeçalhos em caixa de frase. | "Desempenho da Equipe", "Registro de Operações" (Title Case). | C |
| 39 | Agenda e Suporte · títulos | `app/(panel)/agendamentos/index.tsx:355`; `app/(panel)/suporte.tsx:103` | "Agenda"; "Suporte". | "Agenda operacional"; "Suporte TCS". | C |
| 40 | Wizard · banner de risco | `app/(panel)/inspecoes/wizard.tsx:1099-1102`, `:515-519` | Sem caixa-alta gritada; §2: com "Reduzir movimento", nada de deslize. | "RISCO ATUAL" e "… PONTOS" em caixa-alta. A animação `translateY` de 220 ms não consulta `useReducedMotion`. | B |
| 41 | Wizard · rodapé e progresso | `app/(panel)/inspecoes/wizard.tsx:1116`, `:891-899` | "Próxima" / "Ver resultado"; uma barra "Pergunta x de 18". | "Próxima pergunta" / "Finalizar vistoria"; `FlowProgress` "Etapa 3 de 3" **mais** uma segunda barra de progresso. | B |
| 42 | Lista de vistorias · toque | `app/(panel)/inspecoes/index.tsx:543` | §2: escala ao tocar respeita "Reduzir movimento". | `pressed: { transform: [{ scale: 0.98 }] }` sem `useReducedMotion`. | B |
| 43 | Modais com `animationType="slide"` | `inspecoes/laudo.tsx:535`; `inspecoes/relatorio.tsx:832`; `inspecoes/resultado.tsx:1354`, `:1412`, `:1541`; `agendamentos/index.tsx:462` | §2: com "Reduzir movimento", a sheet vira fade curto. | Sempre `slide`. | B / C |
| 44 | Cores literais restantes | `inspecoes/selecao-formulario.tsx:376-377` (tile feito à mão, em vez de `IconTile`); `inspecoes/ciencia.tsx:587` (`'#FFF'` no preview do documento); `perfil.tsx:555` (`#FFFFFF`/`#E5E7EB` no ícone do Google); `agendamentos/index.tsx:593`, `avisos/index.tsx:628`, `laudo.tsx:680` (`rgba(0,0,0,.5x)` no véu) | §1: cores só por token. | Literais. O branco do preview (papel) e o véu são aceitáveis, mas deveriam vir de token (`scrim`). | B / C |

## O que está de acordo (amostra conferida)

- **Abas** (`components/BottomNavBar.tsx:52-78`): agente, supervisor, admin, master e owner (modo acompanhar) seguem o §6b. Sem organização ou com avisos desligados, Avisos vira Perfil. O owner em "operar" vê as abas de campo. Qualidade tem selo vindo de `qe_fila`. `TabBar` corta em 5 e tem `accessibilityRole="tab"` e `selected`.
- **Barra escondida** no wizard, na câmera, no resultado e na assinatura: essas rotas não estão em `NAVBAR_VISIBLE_PATHS` (`BottomNavBar.tsx:95-99`).
- **Rótulos de risco** vêm de `RISK_LABELS` / `tcRisk`, e `RiskBadge` contorna o R2 no claro. Nenhum "Crítico" nas telas revisadas.
- **WebP**: as imagens de referência do wizard (`wizard.tsx:63-129`) são `.webp`. O cartão 16:9 com "Imagem de referência" + "Ampliar" e o visor com Anterior/Próxima seguem o §2.
- **Offline**: todos os avisos de offline (`dashboard.tsx:179`, `supervisor/index.tsx:155`, `internal/index.tsx:174`, `inspecoes/index.tsx:401`, `foto.tsx:513`, `ciencia.tsx:564`, `selecao-formulario.tsx:356`) são `StateBanner` em linha e nenhum bloqueia a tela.
- **Dados iniciais** avisam para não informar documentos pessoais (`dados-iniciais.tsx:394`). A ciência (`ciencia.tsx`) não pede CPF.

## Não verificado

- **Nada foi renderizado.** Não usei aparelho, simulador nem navegador: a revisão é leitura de código contra o HTML/CSS das pranchas. Alinhamento, quebra de linha, altura real das células, translucidez da barra e área segura não foram vistos.
- **Modo escuro** e **"Reduzir movimento"**: conferidos só pela leitura (uso de tokens, `useReducedMotion`). Contraste real no aparelho não foi medido.
- **Leitor de tela** (VoiceOver/TalkBack): só conferi a presença de `accessibilityRole`/`accessibilityLabel`. A ordem de leitura e os anúncios não foram testados.
- **Tamanho de fonte do sistema** (Dynamic Type) e tela pequena de 320 pt: não testados.
- **Dados reais**: não conferi a contagem do selo de Avisos com dados reais (item 9), o selo de risco das vistorias de árvore (item 12) nem os papéis suporte/auditor/programador logados.
- **Telas fora destes commits**: Admin-Inicio (`admin/index.tsx`), Master-Inicio (`master/index.tsx`), Mapa (`mapas.tsx`) e QE (`qe/*`) não foram alterados nestes três commits. `mapas.tsx` e `qe/*` estão sendo editados por outra sessão e não foram revisados. `inspecoes/[id].tsx` (Vistoria-Detalhe) também ficou de fora.
- **Testes** (`tsc`, `jest`) não foram rodados: a revisão é só visual.
- **Pranchas que se contradizem**: Rotina-Modulos, Comp-Menu-mais e Comp-Navegacao-perfis listam itens diferentes em Mais, e Comp-Navegacao-perfis põe o suporte (não o programador) na barra da equipe interna. Os itens 8 e 16 dependem de o Pedro dizer qual prancha vale.

## Situação em 15/12/2026 (Frente A, implementação)

Conferido no código da branch depois dos commits de design V4 (`e69ab72f`, `dbad46fe`, `be2a5f07` e o commit desta seção).
Legenda: **feito** = resolvido no código · **já estava** = resolvido antes desta rodada · **parcial** · **pendente** · **Pedro** = depende de decisão.

| # | Situação | Observação |
|---|---|---|
| 1–3 | já estava | O CPF do termo só aparece com `require_cpf` ligado no painel (commit `5ac78b9d`, Frente B). |
| 4 | já estava | Wizard e foto dentro de `FieldThemeProvider`. |
| 5 | já estava | `RISCO_CORES` com as cores oficiais. |
| 6 | já estava | Início, supervisor e treinamento com título "Início"/"Treinamento". |
| 7 | já estava | Suporte e auditor: Início · Perfil · Mais. |
| 8 | **Pedro** | Programador sem Municípios e Qualidade (rota e servidor recusam). Corrigir o §6b ou liberar as rotas? |
| 9 | **Pedro** | O selo de Avisos depende da permissão de push ou de abrir Avisos. Precisa de contagem do serviço (fora de visual). |
| 10 | feito | Vistorias sem "Voltar" quando é aba (agente, supervisor); com "Voltar" para quem chega pelo Mais. |
| 11 | parcial | Placeholder "Endereço, bairro ou protocolo" e a busca agora procura protocolo. Folha de filtros, ordenar e seções por data: pendente. |
| 12 | feito | Formulário de árvore mostra ícone próprio, sem selo R1–R4 (lista e detalhe). Conferir com um caso real. |
| 13 | feito | Opções com `radio`/`radiogroup`; sem imagem viram lista de 64 pt. |
| 14 | já estava | `foto.tsx` com tema de campo. |
| 15 | feito | Cartão de perfil (iniciais, nome, "Perfil · município") no topo do Mais. |
| 16 | **Pedro** | As pranchas divergem entre si (Rotina-Modulos × Comp-Navegacao-perfis). Também: "Minha assinatura" segue em Conta com a cobrança desligada. |
| 17 | feito | Banner "Administração no painel web" só para o admin. |
| 18 | pendente | Início do agente com Para enviar/Devolvidas/Pendências/Agenda de hoje precisa de dados novos; não é só visual. |
| 19 | pendente | Início do supervisor com Fila do QE e R4 aberto: idem. |
| 20 | pendente | Acesso rápido da equipe interna ainda em grade de `ModuleCard`. |
| 21 | feito | Avisos mostra "‹ Início" quando não é aba (owner e programador, via sino). |
| 22 | parcial | Não lidos sem contorno azul (ficou o selo "Novo"). `Segmented` e lista agrupada: pendente. |
| 23 | parcial | Título "Perfil", grupo "Segurança e dados", "Sair da conta". Números (Vistorias, Nota do QE) e grupos Aparência/Notificações: pendente. |
| 24 | feito | Municípios como aba raiz com título grande, lista agrupada. |
| 25 | feito | Botões de domínio com 44 pt e `hitSlop` 12. |
| 26 | feito | `onPrimary` em assinatura, suporte, suporte/[id] e municípios. |
| 27 | feito | Pergunta em `title2` (22/28). |
| 28 | **Pedro** | Tokens definem `radiusLg` 12 para grupo de lista; o §2 fala em 10. Alinhar o documento ou o token. |
| 29 | feito | "Nada encontrado · Nada com “q” para este perfil. · Limpar busca". |
| 30 | pendente | Rodapés das seções e pílula "Principal" no Mais. |
| 31 | feito | Agenda vermelho, Grupos índigo, Equipe laranja. |
| 32 | **Pedro** | Selo de Avisos na linha do Mais: a prancha não mostra. |
| 33 | feito | Busca do Mais e de Vistorias em 17. |
| 34 | feito | "não lidos" no sino, na barra e nos testes. O perfil como avatar no Início interno: pendente. |
| 35 | feito | Textos dos banners e "Pratique neste aparelho · não entra na base". |
| 36 | pendente | "Nova vistoria · Funciona sem sinal" no Início do agente. |
| 37 | pendente | Título grande que recolhe ao rolar (Início do agente e do supervisor). |
| 38 | feito | "Desempenho da equipe", "Registro de operações". |
| 39 | feito | "Agenda" e "Suporte". |
| 40 | feito | "Risco atual" e "pontos" sem caixa-alta; o banner não anima com Reduzir movimento. |
| 41 | feito | Uma barra "Pergunta x de n"; botões "Próxima" / "Ver resultado". |
| 42 | feito | Escala ao tocar só sem Reduzir movimento. |
| 43 | feito | Folhas viram `fade` com Reduzir movimento (laudo, relatório, resultado, agenda). Ainda `slide` fixo: grupos, editor de perguntas e administração interna. |
| 44 | parcial | Véus de avisos, agenda e laudo com `theme.overlay`. Mantidos de propósito: o branco do papel na prévia da ciência, o ícone do Google no perfil e o ícone branco no bloco de cor da seleção de formulário (mesma regra do `IconTile`). |
