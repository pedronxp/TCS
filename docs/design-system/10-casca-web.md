# Casca das páginas web (console e portal)

Itens G1, G2 e G3 de `FIDELIDADE-CONSOLE.md`. Toda página nova ou redesenhada usa estas três peças; nada de barra própria no corpo.

| Peça | Onde | Uso |
|---|---|---|
| Nome do item na migalha (G1) | `useToolbarCrumb(nome)` em `components/layout/Toolbar.tsx` | Nas telas de detalhe: `useToolbarCrumb(cliente.display_name)` mostra `Clientes › Prefeitura de Ubá`. Passe `null` enquanto carrega. Já ligado em Cliente (console), Vistoria e Pessoa da equipe (portal). |
| Busca e ações na barra (G2) | `<ToolbarActions>` e `<ToolbarSearch>` | `<ToolbarActions><ToolbarSearch value={q} onChange={setQ} label="Buscar plano" /><Button>Novo plano</Button></ToolbarActions>`. Vão para a barra de 52 px, à esquerda do sino. Com `ToolbarSearch` na página, a busca geral sai da barra (Ctrl K continua). Abaixo de 768 px, e fora do shell (teste de página isolada), aparecem no topo da página; `inlineClassName` ajusta o espaçamento nesse caso. "Novo cliente" só aparece sozinho em Visão geral e Clientes. |
| Segmentos à direita do título (G3) | `PageHeader segments={…}` | `<PageHeader title="Auditoria" segments={<Segmented … />} />`. `actions` fica só para o que não couber na barra. |

Regras: uma ação principal azul por barra; demais em cinza (`variant="secondary"`) ou ícone de 32 px; nada de preço, 2FA ou controle de protótipo ("Ver como", "Estado").

Mais peças da casca:

| Peça | Uso |
|---|---|
| Rente às bordas | Páginas em colunas, sem margem nem largura máxima: a rota entra em `FLUSH_ROUTES` do `ConsoleShell` (hoje Mensagens e Formulários, com subrotas); no portal, rotas terminadas em `/mensagens`. A página cuida do próprio espaçamento interno. |
| Esconder a busca geral | `ToolbarSearch` já tira a busca geral da barra. Sem busca própria, chame `useHideGlobalSearch()` na página (Formulários). Ctrl K continua abrindo a paleta. |
| Migalha de três níveis | `useToolbarCrumb(nome)` acrescenta o nome depois do título quando a rota pertence a um grupo: `Produto › Formulários › Vistoria de árvores`, com "Formulários" clicável. Nos detalhes de cliente continua `Clientes › Nome`. |
| Conta e sair | O rodapé inteiro da barra lateral (avatar, nome, papel e engrenagem) é um botão "Conta e sair" que abre o menu, no console e no portal. Falha ao sair mostra aviso em português e mantém a sessão visível. |

Nenhuma ação de página fica fixa no `AppHeader`: Versões ("Nova versão"), Builds ("Solicitar build") e Formulários ("Novo formulário") põem as suas com `ToolbarActions`. Detalhe de item em folha lateral (G4): `Inspector` com `className="fixed inset-y-0 right-0 z-40 …"`, aberto pelo clique na linha e fechado por Esc (ver Avisos push).
