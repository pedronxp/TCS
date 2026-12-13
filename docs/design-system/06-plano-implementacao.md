# 06 · Plano de implementação do novo design (app + web)

> Fonte do visual: canvas "TCS Campo — protótipos do app mobile" (137 telas, versão 1797171545-d485).
> Regras de cor, tipo e navegação: `00-fonte-de-verdade.md`. Este documento diz **em que ordem** levar isso ao código e **quem faz**.
> Escrito em 13/12/2026 pela Frente A. Nada aqui foi implementado ainda além da fase 1.

## Princípios

- Uma fase por vez, cada uma termina com `tsc` limpo, `jest` verde e telas comparadas com o canvas.
- Primeiro o que é compartilhado (tokens e componentes), depois a navegação, depois as telas. Assim cada tela nova só monta peças prontas.
- Nada de lógica de negócio muda neste plano: rotas, permissões e serviços continuam iguais, exceto onde a navegação aprovada exige.
- Padrão Apple sempre: tamanhos iOS, barra de abas de no máximo 5, "Mais" em seções, sheets com alça, movimento que respeita "reduzir movimento".
- Telas de entrada (18–28): **ficam só no protótipo por decisão do Pedro (13/12)**. O código de login e cadastro não muda neste plano.

## Divisão por frente

| Frente | Dono de | Neste plano |
|---|---|---|
| A (design) | `design-tokens/`, `constants/`, `components/ui/`, `components/brand/`, `docs/design-system/` | Fases 1 e 2 (peças) e revisão visual de todas as outras |
| B | `app/(panel)/inspecoes/**`, `components/SignaturePad.tsx`, `utils/`, `services/` | Fase 4a (vistoria) |
| C | `dashboard/**` e navegação/telas do painel | Fases 3, 4b–4d e 5 |

Se uma fase precisar de arquivo de outra frente, quem é dono edita; a outra frente só revisa.

---

## Fase 1 · Tokens (feito)

- `design-tokens/tokens.json` v5.1 → `constants/tokens.ts`, `constants/Colors.ts`, `Typography.ts`, `Spacing.ts`, `design-tokens/dist/tcs.css`.
- Cores Apple: ação `#0B5CD5` (escuro `#5AAEFF`), fundo `#F2F2F7`; risco R1 `#1E7A4A`, R2 `#F2C230`, R3 `#DF6510`, R4 `#C62A21`; nunca "Crítico".
- Pendente: `dashboard/src/design-tokens.css` ainda está na 4.0.0 → regenerar com `scripts/build-design-tokens.mjs` (Frente C, fase 5).

## Fase 2 · Componentes base (Frente A · ~3 dias)

Novos ou reescritos em `components/ui/`, cada um com teste e entrada na `app/showcase.tsx`:

| Componente | Uso no canvas | Situação |
|---|---|---|
| `TabBar` (substitui o visual de `components/BottomNavBar.tsx`) | rodapé de todas as telas raiz: 49 pt + área segura, material translúcido, selo vermelho | novo visual; a lógica de quais abas fica na fase 3 |
| `LargeTitle` / `NavBar` | títulos 34/41, voltar com chevron, botões à direita | evoluir `AppHeader` |
| `InsetGroup` + `ListRow` | listas agrupadas com ícone em quadrado colorido (estilo Ajustes) | evoluir `ListRow`/`Card` |
| `Segmented` | 7/30/90 dias, Profissional/Prefeitura | novo |
| `Sheet` com alça e alturas média/grande | filtros, "Ver como", confirmações | evoluir `OptionSheet`/`ConfirmSheet` |
| `RiskBadge` / `RiskPill` | R1–R4 com rótulo oficial | novo (hoje espalhado em telas) |
| `MetricTile` | painéis de Início | evoluir `MetricCard` |
| `IconTile` | quadrado colorido 30 pt dos itens de Mais | novo |
| `Toast` / `StateBanner` | sincronização; banner offline **nunca bloqueia** | revisar `StateBanner` |

Critério de pronto: showcase mostra claro e escuro, contraste AA conferido (`05-contraste.md`), sem emoji, sem CPF.

## Fase 3 · Navegação aprovada (Frente C · ~2 dias)

Arquivo principal: `components/BottomNavBar.tsx` (e rotas em `app/(panel)/_layout.tsx`).

| Perfil (papel no código) | Abas | Hoje no código |
|---|---|---|
| Agente (`agent`) | Início · Vistorias · Mapa · Avisos · Mais | sem Mapa |
| Supervisor (`supervisor`) | Início · Vistorias · Mapa · Qualidade · Mais (selo de pendências) | sem Mapa e sem Qualidade |
| Admin municipal (`admin`) | Início · Mapa · Avisos · Mais | igual, só "Módulos" → "Mais" |
| Master (`master_admin`) | Início · Municípios · Mapa · Avisos · Mais | tem Vistorias em vez de Municípios e Mapa |
| Equipe interna (`owner`, `developer`) | Início · Municípios · Mapa · Qualidade · Mais; Avisos = sino no Início | Início · Módulos · Perfil |

Passos:
1. Trocar as constantes `TABS_*` pela tabela acima; "Módulos" vira "Mais" (a rota `/(panel)/modulos` continua, só muda o rótulo).
2. Selos: Avisos = não lidos (serviço de avisos já existente); Qualidade = pendências da fila `qe/`.
3. Manter as regras atuais: sem organização ou com avisos desligados, a aba Avisos é trocada (hoje por Mapa/Perfil) — com Mapa já na barra, a troca passa a ser por Perfil.
4. Dono em "modo operar" (`ownerMode === 'operate'`) continua vendo as abas de campo.
5. `app/(panel)/modulos.tsx` vira a tela **Mais**: seções Operação · Qualidade · Equipe · Gestão municipal · Conta, filtradas pelo papel, sem repetir o que já está na barra.
6. Sino com selo no Início da equipe interna (`app/(panel)/internal/index.tsx`).
7. Atualizar os testes de `BottomNavBar` e do `_layout`.

## Fase 4 · Telas, em lotes (seguem a ordem do canvas)

Cada lote: trocar estilos locais pelos componentes da fase 2, comparar com as pranchas, sem mudar fluxo.

| Lote | Telas (rotas) | Frente | Estimativa |
|---|---|---|---|
| 4a Vistoria | `inspecoes/` index, dados-iniciais, seleção, wizard (uma pergunta por vez com imagem de referência), foto, resultado, relatório, ciência, laudo | B | 4–5 dias |
| 4b Início e rotina | `dashboard`, `agente`, `supervisor/index`, `avisos/`, `agendamentos/`, `perfil`, `assinatura`, `treinamento/`, `suporte` | C | 3 dias |
| 4c Gestão | `mapas`, `qe/`, `equipe`, `grupos/`, `coordenacao`, `admin/*` (estatísticas, relatórios técnicos, tokens, logs, personalizar) | C | 3–4 dias |
| 4d Master e interno | `master/*`, `internal/*` | C | 2 dias |

## Fase 5 · Web (Frente C · ~5 dias)

- Regenerar `dashboard/src/design-tokens.css`.
- Estilo macOS/iCloud: barra lateral 248 px com as mesmas seções de Mais, barra de ferramentas 52 px, painel inspetor 380 px, sheets centralizadas, popovers, busca ⌘K.
- `dashboard/src/config/navigation.ts`: console interno de 7 grupos para 5 (Negócio, Comunicação, Produto, Administração e grupo sem título com Visão geral, Clientes, Suporte, Protocolos).
- `dashboard/src/config/portalNavigation.ts` + `PortalShell`/`AppSidebar`: portal da prefeitura com as seções do app.
- Comparar com as 53 pranchas `Web-*` do canvas.

## Fase 6 · Verificação e entrega (~2 dias)

- `npx tsc --noEmit` e `npx jest` verdes; testes de tokens (`DesignTokensV5.test.ts`) e de navegação.
- Revisão visual tela a tela contra o canvas (claro e escuro, 390 pt e tela pequena 320 pt).
- Acessibilidade: contraste AA, alvos de 44 pt, rótulos de leitor de tela nas abas e selos, "reduzir movimento".
- Regras fixas: nenhum CPF, rótulos de risco oficiais, banner offline não bloqueia.
- Entrega por lote (um PR por fase), para dar para voltar atrás sem perder o resto.

**Total estimado:** cerca de 4 semanas de trabalho, ou ~2,5 semanas com B e C em paralelo depois da fase 2.

## Decisões em aberto (Pedro)

1. Formato do protocolo: `PROT-2026/0412` ou `TCS-CIDADE-DATA-HASH`.
2. Papéis `support` e `auditor`: ficam com a barra da equipe interna completa ou com Início · Mais como hoje? (Pedro definiu só owner e programador.)
3. Ordem de início: recomendação é fase 2 → 3 → 4a (vistoria é o coração do app).
