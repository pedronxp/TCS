# Casca das páginas web (console e portal)

Itens G1, G2 e G3 de `FIDELIDADE-CONSOLE.md`. Toda página nova ou redesenhada usa estas três peças; nada de barra própria no corpo.

| Peça | Onde | Uso |
|---|---|---|
| Nome do item na migalha (G1) | `useToolbarCrumb(nome)` em `components/layout/Toolbar.tsx` | Nas telas de detalhe: `useToolbarCrumb(cliente.display_name)` mostra `Clientes › Prefeitura de Ubá`. Passe `null` enquanto carrega. Já ligado em Cliente (console), Vistoria e Pessoa da equipe (portal). |
| Busca e ações na barra (G2) | `<ToolbarActions>` e `<ToolbarSearch>` | `<ToolbarActions><ToolbarSearch value={q} onChange={setQ} label="Buscar plano" /><Button>Novo plano</Button></ToolbarActions>`. Vão para a barra de 52 px, à esquerda do sino. Fora do shell (teste de página isolada) aparecem no próprio lugar. "Novo cliente" só aparece sozinho em Visão geral e Clientes. |
| Segmentos à direita do título (G3) | `PageHeader segments={…}` | `<PageHeader title="Auditoria" segments={<Segmented … />} />`. `actions` fica só para o que não couber na barra. |

Regras: uma ação principal azul por barra; demais em cinza (`variant="secondary"`) ou ícone de 32 px; nada de preço, 2FA ou controle de protótipo ("Ver como", "Estado").
