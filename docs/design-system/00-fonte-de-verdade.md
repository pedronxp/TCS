# 00 · Fonte de verdade do design — TCS Design System 5.1 "TCS Campo · espelho Apple"

> **Este documento manda.** Quando outro documento de design contradisser este, vale este.
> Data: 2026-12-13 (5.1: padrão Apple pedido pelo Pedro) · Frente A (design) · Status: **proposta aplicada no código, aguardando aprovação visual do Pedro**.

## 1. O que vale

| Assunto | Fonte | Observação |
|---|---|---|
| Cores, risco R1–R4, tipografia, espaço, raio, toque, movimento | `design-tokens/tokens.json` | **Única fonte.** Editar só aqui. |
| Código do app | `constants/tokens.ts` (gerado) → `constants/Colors.ts`, `Spacing.ts`, `Typography.ts` | Nunca editar `tokens.ts` à mão. |
| Painel web / PDF | `design-tokens/dist/tcs.css` (gerado) | Variáveis `--tc-*`; risco em `--tc-risk-r1..r4`. |
| Contraste | `docs/design-system/05-contraste.md` (gerado) | O gerador falha se algum par ficar abaixo de AA. |
| Protótipos navegáveis | https://claude.ai/artifact/54dKFCPyhfnSseN6XzFw2w | Login, início agente/supervisor, vistorias, wizard, resultado, assinatura, perfil, offline, modo escuro. |

Para gerar:

```
node design-tokens/build.mjs          # gera tokens.ts, tcs.css e 05-contraste.md
node design-tokens/build.mjs --check  # falha se algo gerado estiver desatualizado
```

`scripts/build-design-tokens.mjs` é o gerador antigo (paleta creme/laranja) e está **obsoleto**: não rode. Ver item 8.

O teste `constants/__tests__/DesignTokensV5.test.ts` confere o hash do `tokens.json` contra `TOKENS_SOURCE_SHA256` e recalcula o contraste AA de todos os temas.

## 2. A direção: espelho Apple (iOS HIG) para uma ferramenta de campo

Decisão do Pedro em 2026-12-13: "nosso padrão é sempre a Apple" — tipografia, menus, submenus, barras e transições seguem o iOS. O app continua sendo ferramenta da Defesa Civil, usada em pé, sob sol forte, com uma mão; por isso os ajustes de contraste abaixo.

- **Estrutura iOS**: título grande (34) nas telas raiz, que recolhe para o título de 17 ao rolar; barra de abas nativa (49 pt + área segura); telas de detalhe com "‹ Voltar"; formulários e menus em **listas agrupadas inset** (raio 12, token `radiusLg`, linhas de 44 pt, separador fino recuado).
- **Uma ação principal por tela**: botão cheio de 50 pt, raio 12, no rodapé; secundárias como link azul ou botão "tinted". "Novo" é um "+" na barra, sem botão flutuante.
- **Menus e submenus**: menu suspenso (⋯) com grupos e ações destrutivas em vermelho; sheets com alça (meia altura ou tela cheia) para filtros e escolhas; alerta central para confirmar; submenu = tela empurrada com chevron.
- **Ícones**: conjunto próprio "TCS Symbols" (traço 1,75, pontas arredondadas, grade 24), na linguagem dos SF Symbols mas desenhado por nós; ícone ativo da aba fica preenchido. Menus com quadradinhos coloridos (estilo Ajustes) usam só cores com branco ≥ 4,5:1.
- **Números**: métricas grandes em SF Pro Rounded; protocolo, hora e GPS em mono tabular.
- **Cor tem um significado só**: azul = ação · R1–R4 = risco · âmbar = pendente · vermelho = erro.
- **Material translúcido só nas barras do sistema** (navegação, abas, menus, toasts); listas e cartões continuam opacos e sem sombra.
- **Sem**: gradientes decorativos, orbes, "Bom dia, Fulano", cascata de entrada, emoji, aparência Gov.br, CPF.
- **Movimento** (curva padrão `cubic-bezier(.2,.8,.2,1)`, mola `cubic-bezier(.32,.72,0,1)`): toque 0,97–0,98 em 120 ms · push 420 ms · sheet 380 ms · menu 220 ms · toast 350 ms · troca de aba sem animação. Com "Reduzir movimento", push e sheet viram fade curto (`useReducedMotion`).
- **Campo é sempre claro**: wizard, câmera e mapa usam `FieldTheme` / `useFieldTheme()` mesmo com o app no escuro.
- **Imagens de referência nas perguntas ficam e crescem**: cartão 16:9 com legenda "Imagem de referência" e botão "Ampliar".

Protótipo com todas as telas nesse padrão: https://claude.ai/artifact/54dKFCPyhfnSseN6XzFw2w (prancha "Sistema" no topo).

### Por que esta, e não as 9 anteriores

| Direção anterior | Por que não |
|---|---|
| Graphite Esmeralda (2026-10-17) | Escuro + verde: rejeitada pelo Pedro ("escuro demais, cores sem sentido"). Verde colide com R1. |
| iOS claro com azul-bebê `#5AC8FA` (2026-11-10) | Azul-bebê dá 1,9:1 sobre branco — ilegível ao sol. Mantivemos o espírito (claro, iOS), com azul profundo `#0B5CD5` (6,0:1). |
| Monocromático preto `#171717` (V5 anterior) | Botão preto não se distingue de texto; sem cor de ação. |
| Creme/laranja (tokens v4) | Laranja colide com R3. |
| Earth V2, Redesign Minimalista, Recomendações, Theme System, plano V5 | Cada um definia sua própria escala R1–R4; havia ~8 escalas diferentes no repositório. |

## 3. Paleta

### Claro (padrão e campo)

| Papel | Hex | | Papel | Hex |
|---|---|---|---|---|
| canvas | `#F2F2F7` | | primary (ação) | `#0B5CD5` |
| surface | `#FFFFFF` | | primaryPressed | `#0848A8` |
| sunken | `#E5E5EA` | | primarySubtle | `#E7EFFC` |
| field | `#F5F5F7` | | primaryInk (texto azul) | `#0A53C0` |
| border | `#D1D1D6` | | success / ink | `#1E7A4A` / `#1E6B42` |
| borderStrong | `#8A8A8E` | | warning / ink | `#E0A800` / `#875500` |
| text | `#111114` | | danger / ink | `#C62A21` / `#B42318` |
| textSecondary | `#5E5E66` | | textTertiary | `#6C6C72` |

Cinzas neutros na linha do iOS (`systemGroupedBackground` #F2F2F7). O azul do iOS `#007AFF` **não** é usado: dá 4,0:1 no branco e reprova AA em texto; `#0B5CD5` dá 6,0:1. O cinza secundário do iOS (60% de opacidade) também reprova; `#5E5E66` dá 6,4:1.

### Escuro

canvas `#000000` · surface `#1C1C1E` · sunken/field `#2C2C2E` · border `#38383A` · borderStrong `#7C7C80` · text `#FFFFFF` · textSecondary `#AEAEB2` · textTertiary `#98989F` · primary `#5AAEFF` (texto `#06182F` sobre ele) · success `#3FA672` · warning `#F2C230` · danger `#D93A2F`.

### Risco R1–R4 — **a mesma em app, painel web e PDF**

| Nível | Rótulo | Preenchimento | Texto sobre ele | Contorno | Suave / tinta (claro) | Suave / tinta (escuro) |
|---|---|---|---|---|---|---|
| R1 | Risco baixo | `#1E7A4A` | `#FFFFFF` | `#1E7A4A` | `#E3F2E9` / `#145C37` | `#12291D` / `#6FD39A` |
| R2 | Risco médio | `#F2C230` | `#2B2000` | `#A67C00` | `#FCF1CC` / `#6B4E00` | `#2E2610` / `#F5CF5A` |
| R3 | Risco alto | `#DF6510` | `#1F0E00` | `#DF6510` | `#FDE8D6` / `#9A3F00` | `#33200F` / `#FFA766` |
| R4 | Risco muito alto | `#C62A21` | `#FFFFFF` | `#C62A21` | `#FBE2E0` / `#9B1C14` | `#3A1A18` / `#FF8A80` |

Regras:
- Nunca pôr texto branco em R2 ou R3: use `riscoRxOn`.
- Nunca usar `riscoRx` (preenchimento) como cor de texto: use `riscoRxText`.
- R2 sobre fundo claro sempre leva contorno `riscoR2Outline`.
- Risco nunca é só cor: sempre acompanha o código "R3" e o rótulo.

### Temas legados

`orca`, `dracula`, `nord` e `gruvbox` continuam existindo porque o `ThemeContext` os oferece. Trocam só superfícies, texto e cor de ação; estados e R1–R4 são os oficiais. **Proposta**: reduzir a Sistema / Claro / Escuro (decisão do Pedro).

## 4. Tipografia

Fonte do sistema (SF Pro no iOS, Roboto no Android) — sem pacote novo. Mono: Menlo / monospace.

Escala do iOS (Dynamic Type, tamanho padrão "Large"). Espaçamento de letras em pt, como na Apple.

| Papel | Tamanho/entrelinha | Peso | Uso |
|---|---|---|---|
| largeTitle | 34/41 | bold, +0,37 | Título grande da barra (telas raiz) |
| title1 | 28/34 | bold, +0,36 | Título de tela de detalhe e de sucesso |
| title2 | 22/28 | bold | Estados vazios, cabeçalho de detalhe |
| title3 | 20/25 | semibold | Título de seção grande |
| headline | 17/22 | semibold, −0,41 | Título de linha, botões |
| body | 17/22 | regular, −0,41 | Texto, campos, perguntas do wizard |
| callout | 16/21 | regular | Textos de apoio em blocos |
| subhead | 15/20 | regular, −0,24 | Subtítulo de linha, metadados |
| footnote / label | 13/18 | regular, −0,08 | Cabeçalho e rodapé de grupo (label em caixa-alta) |
| caption / caption2 | 12/16 · 11/13 | regular | Legendas, rótulo da barra de abas |
| data | 28/34 | bold tabular | Métricas (protótipo usa SF Pro Rounded) |

`FontSize.base` passou de 14 para 15 e `FontSize.md` de 16 para 17.

Escala de fonte do sistema é respeitada. Teto: `FontScale.control` (1,3) em chips/badges/botões; `FontScale.fixedCta` (1,2) no CTA fixo.

## 5. Toque e acessibilidade

- Alvo mínimo 44 pt (iOS) / 48 dp (Android); opções do wizard 64; campos 52; CTA de campo 56.
- `hitSlop` padrão 12 (`HitSlop`).
- Texto ≥ 4,5:1; ícones, contornos e foco ≥ 3:1 — **verificado por cálculo** em `05-contraste.md` e no teste.
- Banner offline **nunca bloqueia** o app.
- Sem CPF em nenhuma tela. Sem padrão visual Gov.br.

## 6. Componentes (`components/ui`, `components/brand`)

- `Button`: escala 0,98 ao tocar (respeita reduzir movimento); `danger` usa `onError`; secundário com tinta azul AA.
- `Card`, `ModuleCard`: sem sombra; contorno 1 px; escala 0,98.
- `Badge`: `tone="subtle"` (padrão) ou `tone="solid"` para R1–R4 com texto `onFill` e contorno em R2.
- `StateBanner`: fundo suave + tinta AA; ação com `hitSlop` 12.
- `useReducedMotion()`, `useFieldTheme()`.
- `RISK_COLORS` / `RiskBar` (brand) vêm dos tokens.
- **Kit iOS (fase 2, 13/12/2026):**
  - `RiskBadge` (quadrado R1–R4) e `RiskPill` (rótulo oficial), com `RISK_LABELS` vindo de `tcRisk`.
  - `IconTile`: quadrado colorido estilo Ajustes, com cores `color.tile` → `tcTile`.
  - `Segmented`.
  - `InsetGroup` + `InsetRow`: lista agrupada com separador recuado.
  - `LargeTitle` (34/41).
  - `TabBar`: só o visual, no máximo 5 abas e selo "99+". Quais abas cada perfil vê continua em `components/BottomNavBar.tsx`.
  - Testes em `components/ui/__tests__/AppleKit.test.tsx`.

## 6c. Imagens: sempre WebP (Pedro, 13/12/2026)

- Imagens novas ou trocadas vão em **WebP**: ilustrações com qualidade ~80, fotos ~75. Nada de PNG ou JPG novo.
- Converter com `sharp`, que já está no projeto.
- Exceções exigidas por Expo e pelas lojas ficam em PNG: ícone do app, ícones adaptativos do Android, splash, ícone de notificação e favicon.
- Fotos de vistoria (`utils/imageCompression.ts`, hoje JPEG) só passam para WebP depois de confirmar que o PDF do laudo aceita WebP.

## 6d. Sem 2FA, cobrança desativada e sem preços (Pedro, 13/12/2026)

- **Não existe segundo fator.** Ações sensíveis pedem a **senha** da própria conta: owner e programador nas ações deles; qualquer pessoa ao criar ou revogar token ou convite. Nenhuma tela mostra "MFA", "autenticador", "código de 6 dígitos" ou "duas etapas".
- **Cobrança desativada** (`docs/roteiro/COBRANCA-DESATIVADA.md`). Telas de assinatura, faturas e retorno de checkout mostram só o estado "Cobrança desativada", com o mesmo texto de `BillingDisabled.tsx`. Elas não mostram valor nem botão de pagamento. Faturas sai do menu do console, e Assinatura sai do menu do portal.
- **Nenhum preço em lugar nenhum.** Não aparece R$, mensalidade, plano anual, período de teste, carência, MRR, ticket médio nem "valor-base". Isso vale também para o site público e para dados de exemplo.
  - Os planos são apresentados pelo que **incluem**: agentes, vistorias por mês, armazenamento e suporte.
  - A chamada é "Solicitar acesso" (profissional) ou "Falar com a equipe" (prefeitura). O acesso é liberado pela equipe TCS.
  - Indicadores comerciais usam contagens, como clientes ativos, contas sem organização e saídas, e não dinheiro.
- Religar a cobrança é decisão do proprietário. Quando acontecer, esta seção será revista.

## 6b. Navegação aprovada (13/12/2026) e versão web

**App (aprovado por Pedro em 13/12, proposta P1/P3; Mapa incluído na barra a pedido dele):** até 5 abas; a última é sempre **Mais** (antes "Módulos"), uma lista agrupada estilo Ajustes.

| Perfil | Abas |
|---|---|
| Agente | Início · Vistorias · Mapa · Avisos · Mais |
| Supervisor | Início · Vistorias · Mapa · Qualidade · Mais (Qualidade com selo de pendências) |
| Admin municipal | Início · Mapa · Avisos · Mais |
| Master | Início · Municípios · Mapa · Avisos · Mais |
| Equipe interna (owner, programador) | Início · Municípios · Mapa · Qualidade · Mais — tudo o que o master tem, mais Qualidade; Avisos fica no sino do Início e em Mais (limite de 5 abas) |

Seções fixas de **Mais**, filtradas por permissão: Operação · Qualidade · Equipe · Gestão municipal · Conta. A barra some no wizard, câmera, resultado e assinatura.

**Web (portal da prefeitura/profissional e console interno):** padrão macOS/iCloud.
- Barra lateral de 248 px com as mesmas seções do Mais: Operação, Documentos, Equipe, Comunicação, Conta.
- Barra de ferramentas fina (52 px) com migalhas, busca e uma ação principal azul.
- Título 28/34 no conteúdo, cartões raio 12 sobre #F2F2F7.
- Tabelas estilo Finder/Mail (linha 48 px).
- Inspetor à direita (380 px) para ver detalhe sem sair da lista.
- Folha centralizada para criar, editar e confirmar; destrutivo sempre confirma.
- Popover para os menus "⋯"; busca global ⌘K.
- Tipografia web: corpo 14/20, seção 17/22, legenda 12–13.
- O console interno passa de 7 grupos para 5: Negócio, Comunicação, Produto, Administração e um grupo sem título com Visão geral, Clientes, Suporte e Protocolos.

Protótipos de todas as telas (84 do app + 53 da web) estão no artefato da seção 2. As rotas reais ainda não mudaram: ver seção 8.

## 7. Documentos superados

Ficam no repositório como histórico, com aviso no topo:

- `docs/design-system/01-estrutura.md`, `02-pesquisa-uiux.md`, `03-marca.md`, `04-mobile.md`
- `docs/superpowers/specs/2026-08-11-tcs-theme-system-design.md`
- `docs/superpowers/specs/2026-10-17-identidade-visual-tcs-design.md`
- `docs/superpowers/specs/2026-11-10-tcs-mobile-ios-design.md`
- `docs/tcs-mobile-v5-implementation-plan.md`
- `docs/REDESIGN-MINIMALISTA.md`, `docs/SISTEMA-DESIGN-RECOMENDACOES.md`, `docs/TCS_Mobile_V2_Earth_Blueprint.md`

## 8. Ainda não feito (depende de aprovação ou de outras frentes)

> Plano de implementação em fases (quem faz o quê e em que ordem): [06-plano-implementacao.md](06-plano-implementacao.md).

- Aplicar no código a navegação aprovada:
  - app: barra de abas e tela Mais;
  - web: `dashboard/src/config/navigation.ts`, `portalNavigation.ts`, `PortalShell`, `AppSidebar`.
  - São arquivos das frentes B e C.
- Estilo web no código: a versão web dos protótipos ainda não foi levada ao `dashboard/src/design-tokens.css`.

- `app.json` (sem dono): splash claro `#F2F2F7`, splash escuro `#000000`, cor de notificação `#0B5CD5`.
- Apagar `scripts/build-design-tokens.mjs` (obsoleto) e decidir se `design-tokens/dist/tcs.css` entra no git (hoje o `.gitignore` ignora `dist/`).

- Reestilização tela a tela (depois da aprovação dos protótipos).
- Telas que ainda usam cor de risco própria: `utils/riscoUtils.ts`, `utils/laudoPdfBuilder.ts` e `supabase/functions/_shared/pdfDesignSystem.ts` (`PDF_RISK_COLORS`), `app/(panel)/inspecoes/laudo.tsx`, `dashboard/src/index.css`, `CustomerMap.tsx`, `components/portal` + `PortalSemanticTokens.ts`.
- Imagens de referência do formulário (`assets/formularios/imagens`, 240×120) redesenhadas em SVG.
