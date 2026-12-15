# Fidelidade do console ao design renderizado

Comparação feita em 15/12/2026, página a página, entre as pranchas renderizadas (`http://127.0.0.1:4190/Web-Console-*.dc.html`) e a prévia fictícia (`http://127.0.0.1:4180/...?fixture=owner&theme=light`), em 1440×900.
Só **estrutura**: blocos a mais ou a menos, ordem, colunas, textos, ação principal, inspetor/folha/menu e estados. Ícones, fonte, cartões, indicadores, barras, botões, tabelas e espaçamentos estão com a sessão tcs-design e **não** entram aqui.
Nenhum código foi alterado. Decisão por diferença: **Corrigir**, ou **Manter** (com motivo: decisão do Pedro, dado inexistente, acessibilidade, protótipo).

## Limites desta comparação

- A prévia fictícia **não tem dados** para Clientes (`list_internal_customers` devolve vazio), Suporte, WhatsApp (a rota `/app/whatsapp` redireciona para `/app` na prévia) e Comunicados (nenhuma organização selecionada). Nesses casos a comparação usa o desenho + o código da página. **Corrigir (fixture)**: dar dados a essas telas em `tests/visual/authenticated-fixture.ts` para que a próxima rodada compare de verdade.
- A barra do desenho de Protocolo/Cliente-detalhe usa nomes de pessoas e números do protótipo; aqui só importa a estrutura.

## Diferenças que valem para todas as páginas (barra superior e cascas)

| # | Design | Tela | Decisão |
|---|---|---|---|
| G1 | Barra superior com **breadcrumb** (`Negócio › Planos`) numa linha; nas telas de detalhe, `Clientes › Nome` com a primeira parte clicável. | Duas linhas: grupo pequeno em cima e nome embaixo (`Negócio / Planos`). Nos detalhes aparece o rótulo da rota (“Visão da organização”) e não o nome do cliente. | Corrigir (AppHeader). |
| G2 | A **ação principal e a busca da página ficam na barra superior** (Buscar plano, Buscar mensagens, Novo plano, Exportar, Atualizar, Salvar rascunho/Publicar…). | Busca global “Buscar Ctrl K” em todas; a ação da página fica no corpo, ao lado do título, em quase todas. Em várias telas a barra mostra **“Novo cliente”** onde o design mostra outra coisa (Protocolos → “Nova série”, Suporte → “Novo chamado”, Indicadores/Planos → nenhuma, Pessoas → “Convidar pessoa”). | Corrigir: mapa rota → ação da barra; “Novo cliente” só em Visão geral e Clientes. |
| G3 | Segmentos de período/visão (Hoje·7·30 dias, 24 h·7 d·30 d, Comercial·Operação, Pessoas·Papéis, Tokens·Análise, Sessões·Dispositivos) **à direita do título**, no cabeçalho. | Quando existem, ficam à esquerda do título, abaixo dele ou misturados com o botão. | Corrigir (posição no `PageHeader`). |
| G4 | Detalhe do item como **folha lateral** (Inspector) a 380 px que desliza sobre a lista (Clientes, Suporte, Avisos, WhatsApp). | Clientes/Suporte já usam `Inspector`; Avisos mostra o detalhe **dentro** da página, comprimindo a tabela; WhatsApp navega para outra página. | Corrigir em Avisos e WhatsApp. |
| G5 | Menu: “Clientes” e demais nomes iguais; rodapé com a pessoa logada. | Igual. “Tokens de convite” e “Pessoas e acessos” cortados pela altura da janela (rolagem do menu), sem diferença estrutural. | Manter. |

## Página a página

### Clientes (`Web-Console-Clientes`)
| Design | Tela | Decisão |
|---|---|---|
| Subtítulo com contagem (“47 clientes, 38 prefeituras e 9 contas individuais”) e busca à direita do título. | Subtítulo fixo; busca dentro de um cartão de filtros. | Corrigir (contagem real vem da lista; se vazio, texto neutro). |
| 4 cartões: Total da base · Operação ativa · Em onboarding · Exigem atenção, cada um com um texto de apoio (“2 em piloto”, “Uso baixo do plano”). | Ordem Total · Em onboarding · Operação ativa · Exigem atenção; apoios genéricos (“dados persistidos”, “requer revisão”). | Corrigir a ordem e os apoios. |
| Segmentos Todos·Ativos·Onboarding·Atenção·Suspensos + **UF** (select). | Chips Todos·Ativos·Onboarding·Suspensos, **sem “Atenção” e sem UF**; mais filtros de estado e de data (“Qualquer data / Ativos 7 dias / 30 dias”). | Corrigir: acrescentar Atenção e UF. Manter os filtros de data (acréscimo útil, sem prejuízo). |
| Tabela: Cliente (nome + “Prefeitura · Município (UF)”) · Plano · Usuários · Última atividade · Situação. | Colunas do código: Cliente, Tipo, Município, UF, Plano, Status, Usuários ativos, Última atividade (há ações por linha). | Corrigir: fundir Tipo/Município/UF na segunda linha do nome, como no design. |
| Inspetor à direita já aberto no primeiro cliente: Conta e plano, **Uso do plano no mês** (barra), Contato principal, “Abrir ficha completa”, “Enviar mensagem”. | Inspetor existe (Conta e plano…), mas sem **Uso do plano** e sem **Enviar mensagem**. | Uso do plano: Corrigir se a lista trouxer o consumo; senão Manter (dado inexistente). Enviar mensagem: Manter fora até existir fluxo. |
| Estado vazio com 0 em tudo. | Igual (a prévia não tem clientes). | Corrigir a fixture. |

### Cliente-detalhe (`Web-Console-Cliente-detalhe`)
| Design | Tela | Decisão |
|---|---|---|
| Cabeçalho: **ícone grande + nome + “Organização municipal · Cidade (UF) · cliente desde …”** e selo de estado (“Operação estável”) à direita. Breadcrumb na barra, ações “⋯” e **“Editar cliente”** na barra. | Migalha de pão e rótulo pequeno **dentro da página**, selo “Ativo”, botão “Editar” no corpo **e** “Editar organização” na barra (duplicado). | Corrigir (um só “Editar”, na barra). |
| Abas: Visão geral · Usuários · Assinatura · Uso · Histórico (5). | Abas: Resumo · Operação · Equipe · Assinatura · Uso do plano · Sessões · Chamados · “Mais” (7+). | Manter as abas extras que têm dado (Sessões, Chamados) agrupadas em “Mais”; Corrigir nomes e ordem para os do design. Assinatura: Manter oculta quando a cobrança está desligada (decisão do Pedro). |
| Linha de 4 cartões: Usuários (24 de 30) · Vistorias em 30 dias · Chamados abertos · Último acesso. | Primeiro um **bloco grande “Cliente sem plano atribuído” + anel de saúde 70** + 3 mini-cartões, depois 4 cartões (Vistorias recentes · Sessões ativas · Chamados · Uso do plano). | Corrigir: remover o bloco/anel de saúde (não está no design; “70 saúde” não tem fórmula documentada). |
| “Conta e plano” (6 linhas) ao lado de **“Implantação · marcos registrados”**. | “Conta e plano” + “Atividade recente” + cartão “Contato principal” em terceira coluna. | Implantação: Manter fora (dado inexistente). Corrigir: Contato principal passa para dentro de “Conta e plano” (e-mail, WhatsApp). |
| “Atividade recente” em largura total com “Ver histórico”. | Lista estreita de “eventos” no meio. | Corrigir (largura total + link para a aba Histórico). |

### Suporte (`Web-Console-Suporte`)
| Design | Tela | Decisão |
|---|---|---|
| Subtítulo “Fila por prioridade e prazo · atualizada às 09:40”; busca “Código ou assunto” à direita; **“Novo chamado”** na barra. | Texto longo de orientação; botão “Filtros”; “Novo cliente” na barra. | Corrigir. “Novo chamado”: Manter fora enquanto não houver criação de chamado pelo console (hoje só a equipe atende). |
| 4 cartões: Abertos · Próximos do SLA · SLA violado · Primeira resposta (min). | **Nenhum cartão.** | Corrigir (os 3 primeiros saem da fila; “Primeira resposta” só se a RPC trouxer a média, senão Manter fora). |
| Segmentos Abertos·Meus·Aguardando·Resolvidos + select “Todos os clientes”. | Segmentos **Quadro·Lista·Métricas** (kanban por coluna). | Corrigir: Lista como visão principal; Manter Quadro e Métricas como visões secundárias (já existem e têm teste). |
| Tabela: Chamado (assunto + SUP-código · cliente) · Prioridade · Responsável · SLA (“violado há 1 h”) · Situação; rodapé “6 chamados · ordenados pelo prazo do SLA”. | Cartões por coluna do quadro; sem tabela. | Corrigir (tabela na visão Lista). |
| Inspetor: Cliente/Plano/Aberto por/Responsável + “Atribuir a mim”; **Conversa** (mensagem do cliente + nota interna), abas “Mensagem ao cliente / Nota interna”, Enviar, Resolver. | Inspetor com “Atendimento” e linha do tempo; sem alternar mensagem/nota. | Corrigir a alternância mensagem·nota e os botões Enviar/Resolver se as ações já existem; senão Manter e registrar. |

### Protocolos (`Web-Console-Protocolos`)
| Design | Tela | Decisão |
|---|---|---|
| Busca no cabeçalho; **“Nova série”** + atualizar na barra. | Busca dentro de “Localizar vistoria” (5 filtros em linha); “Novo cliente” na barra e “Nova série” no corpo. | Corrigir. |
| “Séries municipais”: 4 cartões compactos (código da série, **último protocolo**, **emitidos**). | Cartões grandes com nome da prefeitura, código, “emitidos neste ano” e botão **“Trocar código”** em cada um. | Corrigir o desenho do cartão; Manter “Trocar código” num menu do cartão (ação sensível, exige senha). |
| Segmentos de estado (Todos·Concluída·Pendente·Rascunho) + selects “Todos os usuários” e “Últimos criados”. | Selects de estado, município, status e ordem; sem segmentos. | Corrigir (estado como segmento). Manter o filtro de município (há muitas séries). |
| Tabela: Protocolo · **Vistoria (endereço + bairro·tipo)** · Município · Responsável · **Risco (selo R1–R4)** · Estado · Data; paginação “Anterior/Próxima”, “1–10 de N vistorias”. | Colunas: Protocolo · Município (com série) · Responsável · Risco (texto colorido) · Estado · Data + botão “Ver vistoria”; sem endereço; sem paginação visível. | Corrigir: coluna Vistoria (quando houver endereço **e** permissão sensível; senão Manter vazia por LGPD), Risco com selo, paginação. Trocar o botão “Ver vistoria” por linha clicável. |

### Protocolo (`Web-Console-Protocolo`)
| Design | Tela | Decisão |
|---|---|---|
| Cabeçalho: selo **R4** grande + protocolo oficial + “Tipo · Local · enviada por … em …”; selos Risco/Estado à direita; barra: “Protocolos › PROT-…” com **“Abrir coleta com morador”** e **“Gerar ou editar”**. | Link “← Voltar aos protocolos” no corpo, título, selos na mesma linha; “Novo cliente” na barra. | Corrigir (migalha na barra; selo R grande). Os dois botões: Manter fora se o fluxo de coleta com morador não existir. |
| Duas colunas: à esquerda **Resumo** (Data, Responsável, Formulário, Pontuação “82 de 100 · R4”, Origem, GPS, Revisão), **Dados pessoais protegidos** (“Mostrar com justificativa”) e **Fotos registradas** (miniaturas). À direita **Evidências** (Laudo/Relatório/Termo, “Abrir”) e **Tudo que aconteceu** (Linha do tempo · Versões do laudo). | À esquerda só o Resumo (grade de 6 blocos, com muito espaço vazio); à direita Evidências com 3 cartões e botões Ver/Baixar/Área; **Tudo que aconteceu** e **Dados da execução** vão para uma segunda faixa abaixo; **Fotos** é um cartão dentro de Evidências sem miniaturas. | Corrigir a distribuição: Dados pessoais protegidos e Fotos (miniaturas quando houver URL assinada; senão contador) na coluna da esquerda; Linha do tempo na direita. Manter “Dados da execução” (GPS/sincronização, útil). |
| “Pontuação 82 de 100 · R4”. | “Pontuação 62” sem o máximo nem o nível. | Corrigir (nível); “de 100” só se a pontuação máxima estiver no dado. |

### Indicadores (`Web-Console-Indicadores`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca “Buscar indicador” + **Exportar**. Segmento **Comercial · Operação** no cabeçalho; “atualizado sábado, 12 de dezembro, 09:40”. | Sem busca, sem Exportar, sem segmento; subtítulo fixo. | Exportar e busca: Manter fora (dado/ação inexistente). Segmento: Manter fora enquanto houver uma só visão. Corrigir a data de atualização no subtítulo. |
| KPI: Clientes ativos (delta +2) · Novos clientes (em dezembro) · Saídas · Sem organização. | Clientes cadastrados · Sem organização · Chamados abertos (3). | Manter (a RPC não traz deltas, novos nem saídas); registrar como dado inexistente. |
| **Gráfico de linha “Clientes ativos” (6/12 meses)** + **Funil comercial** (contatos → demonstrações → implantação → ativados). | Gráfico de **barras “Vistorias por mês”** + cartão “Qualidade (QE)”. | Funil: Manter fora (dado inexistente). Linha de clientes ativos: Manter fora (sem série histórica). Barras de vistorias e QE: Manter (são o que existe) — decisão registrada. |
| “Prioridades da carteira” como lista com contagem à direita e **link por linha** (Abrir Vínculos, Ver clientes, Atender suporte). | Cartão vazio “Nenhuma prioridade retornada” + cartão lateral “Operação conectada”. | Corrigir o formato da linha (ícone, contagem, link); remover “Operação conectada” (não está no design). |

### Planos (`Web-Console-Planos`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca “Buscar plano” + **“Novo plano”**; segmento **Todos · Municipais · Individuais** à direita do título, “Todos” primeiro e selecionado. | Segmento à esquerda abaixo do título, ordem Municipais·Individuais·Todos, selecionado “Municipais”; sem busca, sem “Novo plano”. | Corrigir ordem, padrão “Todos” e posição. Busca: Corrigir. “Novo plano”: Manter fora (a edição cria versão, mas não há criação de plano). |
| Faixa de aviso: nenhuma. | Faixa “Toda alteração pede a sua senha…”. | Manter (informa exigência de senha — acessibilidade/segurança). |
| Cartão: nome + selo “Publicado” + menu **⋯**; “Municipal · versão 3”; descrição; **número grande “400 vistorias por mês”** + “Sem preço · cobrança desativada”; **tabela de limites** (Usuários e agentes, Vistorias por mês, Armazenamento, Suporte); rodapé “5 módulos habilitados · excedente: análise manual”; “Editar limites”. Grade de 3 colunas. | Cartão: selo “Ativo” + v3, nome, descrição curta, **lista com ✓** (10 usuários, 300 vistorias, suporte, vistoria padrão); “Editar limites”. Grade de 2 colunas. | Corrigir: tabela de limites (usuários, vistorias, armazenamento existem; “Suporte” só se vier do plano). Módulos habilitados / excedente: Manter fora (dado inexistente). Menu ⋯: Manter fora. |
| Sem bloco de histórico. | Bloco **“Versões publicadas”** com 3 mini-cartões e “Total de planos”. | Manter (histórico de versões pedido antes pelo Pedro) — mas mover para baixo do menu ⋯ quando existir. |

### Assinaturas (`Web-Console-Assinaturas`)
| Design | Tela | Decisão |
|---|---|---|
| **Um cartão só**: ícone grande + “Cobrança desativada” + texto, e abaixo **3 linhas separadas por filete** (ícone colorido + título + frase). Largura ~720 px, alinhado à esquerda. Nenhuma ação na barra. | Faixa de informação + **3 cartões lado a lado**, largura total; “Novo cliente” na barra. | Corrigir (um cartão com 3 linhas). |

### Mensagens (`Web-Console-Mensagens`)
| Design | Tela | Decisão |
|---|---|---|
| Sem cabeçalho de página: coluna da lista com o título “Mensagens · 3 não lidas”, segmentos Todas·Não lidas·Alertas; **busca, “marcar tudo como lido” e “arquivar” na barra**. | Cabeçalho de página + cartão com duas colunas; busca e “Marcar lidas” dentro da lista. | Corrigir (casca de duas colunas rente às bordas). Arquivar: Manter fora (não há arquivamento). |
| Leitura: remetente + “Para: …” + selo; **título grande**, texto, caixa **Contexto**, botões **“Abrir WhatsApp e IA”** e **“Marcar como não lida”**. | Leitura dentro de um cartão aninhado; **sem Contexto e sem botões de ação**; rodapé “Mensagens do sistema não aceitam resposta…”. | Corrigir: botão de ação por tipo de mensagem (abrir a tela de origem) e “Marcar como não lida”. Manter o rodapé (esclarece o estado). Contexto: Corrigir quando a mensagem trouxer organização/número. |

### Avisos push (`Web-Console-Avisos`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca “Buscar aviso” + **“Novo aviso”**. | Busca e filtro “Todas” + atualizar dentro de “Campanhas”; “Novo aviso” no corpo. | Corrigir (barra). |
| 4 cartões (Enviados 14 no mês · Taxa de entrega · Agendados · Com falha). | Igual em estrutura, mais a linha “Prontidão de entrega: …”. | Manter a linha (útil para o envio). |
| Tabela: Aviso · Público · Entrega · Situação, **largura total**; detalhe em **folha lateral**: situação, título, texto, Categoria/Público/Plataformas/Entregues, **caixa de aviso (“Parte da audiência não recebeu…”)**, linha do tempo. | Tabela comprimida (5 colunas de texto quebrando) com **painel de detalhe dentro da página**; sem caixa de aviso; sem “Prioridade” no design (mantida). | Corrigir (folha lateral, G4). Manter “Prioridade” e “Falharam” (dado existe). |

### Comunicados (`Web-Console-Comunicados`)
| Design | Tela | Decisão |
|---|---|---|
| Lista de prefeituras já com a primeira **selecionada**, cada uma com “comunidades · publicados · números” e **ponto de estado**; rodapé explicativo. | Lista com 2 prefeituras, **nenhuma selecionada**; painel direito vazio (“Nenhuma prefeitura selecionada”). | Corrigir (selecionar a primeira por padrão). |
| Cabeçalho da prefeitura (ícone, “Defesa Civil de …”, “1 comunidade · 14 publicados · 1 número vinculado · WhatsApp online”) + abas **Nova mensagem · Comunidades · Histórico**. | Só existe a página da organização em rota própria (`/app/comunicacoes/:orgId`), sem abas. | Corrigir: trazer composição/histórico para o painel (hoje em outra rota). |
| **Nova mensagem**: título, mensagem, **Severidade** (Informação·Alerta·Emergência), **Destinos** com caixas de seleção e estado (“Pronto para envio”, “Revise os vínculos”). Coluna **Agendadas**. | Não visível na prévia (sem dados). | Corrigir/Registrar: confirmar no código se severidade, destinos e agendadas já existem na rota da organização; se não, Manter fora e descrever. |

### WhatsApp e IA (`Web-Console-WhatsApp`)
| Design | Tela | Decisão |
|---|---|---|
| Segmento **Bot · Comunidades · IA**; 3 cartões; tabela **Organização (+número) · Situação · Fila · Última atividade**; **folha “Conexão do bot”** com assistente de vinculação, “Iniciar recuperação”, “Desconectar temporariamente”, “Marcar número como banido”. | Página de resumo com 3 cartões e **lista de organizações em linhas** que navega para outra página; sem tabela, sem folha, sem segmento. Na prévia a rota redireciona para a Visão geral. | Corrigir: tabela + folha (G4). Comunidades/IA como segmentos apontam para rotas que já existem (`/app/whatsapp/:orgId/comunidades`, `/app/ia`): Corrigir o segmento. Marcar número como banido / desconectar: Manter fora até haver RPC (não inventar). |

### Formulários (`Web-Console-Formularios`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: **“Salvar rascunho”** e **“Publicar formulário”** + migalha com o nome. | “Novo formulário” na barra; salvar rascunho só dentro do editor. | Corrigir: Salvar rascunho na barra. “Publicar formulário”: Manter fora — a publicação hoje é por **status operacional** (Ativado/Manutenção/Desativado), não por versão publicada; mudar isso é mudança de regra. |
| Lista à esquerda com **+**, busca, segmento **Todos·Global·Municipal**; cada item: título, “Global · v3.2 · 9 perguntas”, selo de estado. | Lista à esquerda com busca e **select de escopo**; item mostra “Sistema”, escopo, versão e selo; sem contagem de perguntas, sem “+”. | Corrigir (segmento, contagem de perguntas, “+” na lista). |
| Centro = **construtor**: título grande + selo + “v3.2 · Global · Pontuação ponderada por fase”; abas de **etapas** (1 Identificação · 2 …) + “Adicionar etapa”; **cada pergunta num cartão recolhível** (formato em segmento, Obrigatória, **Peso no risco**, Respostas e pontuação com − e +, Imagem de referência). | Centro mostra o **resumo** (estrutura reconhecida, cálculo, fases) e, ao clicar em Editar, um editor corrido com todas as etapas empilhadas. | Corrigir: abrir direto no construtor (resumo vira cabeçalho), etapas em abas, perguntas recolhíveis. Peso no risco/pontuação por resposta: confirmar se o formato salvo (`pontos` nas opções) existe — o editor atual já edita pontuação por resposta; Manter. |
| 4 cartões de totais: **não existem** no design. | 4 cartões (Ativados/Manutenção/Desativados/Rascunhos). | Corrigir (remover) ou Manter como linha compacta — recomendo remover. |
| **Prévia no app interativa** (iPhone: toque nas respostas, “Continuar”, barra de progresso). | Prévia estática (lista de perguntas por etapa). | Manter estática (a interação é protótipo; não há motor de simulação). |

### Modelos de termos (`Web-Console-Termos`)
| Design | Tela | Decisão |
|---|---|---|
| Lista com **ícone colorido por modelo**; “Ativo · versão 3 · 10/12”. Tabs **Configuração · Prévia · Histórico**. “Estado (protótipo): Dados/Carregando/Vazio/Erro” (só do desenho). | Lista com “versão 3 · 05/10/2026” + selo; tabs **Configuração · Histórico** (sem Prévia). Faixa “O site e o PDF… ainda não leem esta configuração”. | Prévia: Corrigir se o motor de texto do termo estiver no painel; senão Manter fora. Faixa: Manter (honestidade sobre o que ainda não vale). Estado protótipo: Manter fora (só do desenho). |
| “Exigir CPF do notificado — Ligado, o campo CPF é obrigatório e confere os dígitos. **Nasce desligado.**” | Texto diferente (“CPF é dado pessoal sensível…”). | Manter (texto legal revisado). |

### Regras de risco (`Web-Console-Risco`)
| Design | Tela | Decisão |
|---|---|---|
| Subtítulo “Versão 7 · publicada em 02/12/2026 **por Marina Rocha**”; seletor de escopo como **segmento** Global·Cataguases·Leopoldina. | Subtítulo fixo; escopo num cartão “Escopo municipal” com botões e “Adicionar município”. | Corrigir: autor/data no subtítulo se a RPC trouxer o autor; escopo como segmento + “Adicionar município” (exige permissão). |
| **Barra de faixas colorida** com régua 0–100 e marcador da pontuação simulada. | Sem a barra. | Corrigir (calculável a partir das faixas). |
| Tabela Faixa·Intervalo·Conduta·Começa em com − e + (mesmo da tela). | Igual (feito no passo anterior). | — |
| **“Regras e condições”**: condições que sobem a faixa independentemente da pontuação (liga/desliga, “mínimo R3”). | **Não existe.** | Manter fora: o modelo de dados atual (`faixas`) não tem condições. Criar exige mudança de regra de negócio. |
| “Testar com respostas”: escolhe respostas por pergunta (chips), mostra **pontos + nível + regra aplicada**. | Campo numérico “Pontuação” + Simular. | Manter (a RPC `simulate_internal_risk_config` recebe pontuação). |
| Histórico de versões com **autor e hora**, “Publicada”. | Versão, situação, data. | Corrigir se houver autor no dado. |

### Versões e builds (`Web-Console-Versoes`)
| Design | Tela | Decisão |
|---|---|---|
| Segmento **Versões · Builds** (duas abas); “Solicitar build” na barra. | **Uma página rolável** com versões em cima e builds embaixo; “Nova versão” e “Solicitar build” na barra. | Corrigir: duas abas na mesma rota; “Nova versão” dentro da aba Versões. |
| 3 cartões: Em produção (**anel de 82%**) · Mínima suportada (**“Definir versão mínima”**) · Em desenvolvimento (“Preview liberado para 6 agentes”). | Cartão grande “Versões que orientam a operação” com 3 blocos + cartão lateral “Adoção observada”. | Corrigir (3 cartões irmãos; ação “Definir versão mínima” no cartão). |
| **Catálogo de versões** (tabela): Versão · Canal · Changelog (resumo) · Publicada · **Adoção (barra + %)**. | **Não existe** (o dado `rows` já traz versão, estado, changelog, publicação e adoção). | Corrigir — é a maior ausência da página. |
| “Mudanças em desenvolvimento” com selos Melhoria/Correção/Segurança. | Igual (todos “Melhoria”). | Manter. |
| Builds: histórico, painel lateral, aprovações. | Presentes (aba/bloco), com 4 cartões novos e “Para aprovar”. | Manter, passando para a aba Builds. |

### Saúde técnica (`Web-Console-Saude`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca “ID do cliente ou versão” + **Atualizar** azul. Segmento **24 h · 7 dias · 30 dias**. | Botão Atualizar no corpo, sem período e sem busca. | Corrigir (G2/G3); período só se a RPC aceitar janela, senão Manter fora. |
| 4 cartões (Eventos retornados · Erros · Avisos · Clientes afetados “4 de 37”). | Igual (valores 5/2/2/2). | Manter. |
| **Gráfico “Sincronizações em 24 horas”** (barras por hora, falhas em vermelho, taxa de sucesso) e **Armazenamento** (fotos, documentos, fila de upload). | **Não existem.** | Manter fora: dados inexistentes (sem série por hora nem consumo de armazenamento no RPC). |
| Eventos: dois segmentos (**categoria** Todas·Sincronização·Armazenamento·Logs do app; **severidade** Todas·Erros·Avisos). | Cartão **“Filtros da investigação”** com 4 campos + 2 datas. | Corrigir: segmentos no lugar do cartão; manter ID do cliente/versão/datas num “Mais filtros”. |
| Tabela Severidade·Evento·Categoria·Plataforma·Quando. | Igual. | — |

### Pessoas e acessos (`Web-Console-Pessoas`)
| Design | Tela | Decisão |
|---|---|---|
| Segmento **Pessoas · Papéis e permissões**. Ação **“Convidar pessoa”**. | Sem segmento; ação **“Adicionar membro”**. | Papéis e permissões: Manter fora (não há matriz editável no console; permissões são fixas no servidor). Texto: Corrigir para “Convidar pessoa”. |
| Filtros Todos·Owner·Developer·Suporte·**Comercial**·Auditor. | Sem **Comercial**. | Manter (o perfil Comercial não existe no cadastro). |
| Colunas Pessoa (e-mail) · Papel · Situação · **Entrada** (Senha/Convite pendente) · **Último acesso**. | Pessoa (“Atualizado em …”) · Papel · Situação · **Desde**. | Corrigir: e-mail na segunda linha, se o dado vier; Entrada e Último acesso: Manter fora até a RPC trazê-los. |

### Tokens de convite (`Web-Console-Tokens`)
| Design | Tela | Decisão |
|---|---|---|
| Coluna **Código** mascarado (`TCS-••••-7KQ2`). Ação “Revogar” em texto. | Sem coluna Código; ações **Copiar** e Revogar. | Código: Manter fora (o token não é mostrado; “Copiar” exige senha, decisão de segurança). Copiar: Manter. |
| Segmento Tokens·Análise e “Gerar token” na barra. | Segmento e “Gerar token” no cabeçalho. | Corrigir (G2/G3). |

### Sessões e dispositivos (`Web-Console-Sessoes`)
| Design | Tela | Decisão |
|---|---|---|
| Colunas Usuário (nome + e-mail) · Organização · Dispositivo (modelo + SO·app) · **Início** · Última atividade · Estado. | Usuário = “Conta 72000000…” (sem nome); **sem Início**; Dispositivo com SO duplicado. | Nome: Manter (a RPC não devolve nome; mascarado por privacidade). Início: Corrigir se existir. |
| “Atualizar” azul na barra. | “Atualizar” no corpo. | Corrigir (G2). |

### Auditoria (`Web-Console-Auditoria`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: **“Exportar”**; período **Hoje · 7 dias · 30 dias** no cabeçalho com **“Hoje” padrão**. | “Exportar trilha” na barra; período no cabeçalho, **“30 dias” selecionado**. | Corrigir o padrão para Hoje; Manter “Exportar trilha” (nome mais claro). |
| Filtros numa linha: busca + fontes (Todas·Acesso·Configuração·Eventos técnicos) + resultado (Todos·Sucesso·Exigem revisão). | Duas linhas; fonte extra **“Vínculos”**. | Corrigir (uma linha). Manter “Vínculos” (fonte existente na trilha). |
| Colunas Quando · Ação (+ “Configuração · Global”) · Responsável · **Recurso** (`risk_rules/v7`) · Resultado. | Sem coluna **Recurso**. | Corrigir se o registro trouxer o recurso (`entity`/`resource`); senão Manter. |

## As cinco páginas mais distantes do design

1. **Formulários** — construtor com etapas em abas e perguntas recolhíveis, ações Salvar rascunho/Publicar na barra, lista com segmento e contagens; a tela atual é um resumo com editor empilhado.
2. **Suporte** — o design é fila em tabela + KPIs + inspetor de conversa; a tela é kanban sem KPIs e sem tabela.
3. **Cliente-detalhe** — cabeçalho, abas (5 vs 7+), bloco grande com anel de saúde fora do design, Implantação ausente.
4. **Versões e builds** — falta o catálogo de versões em tabela com adoção; versões e builds deveriam ser duas abas, não uma página longa.
5. **Protocolos** — busca/ação da barra, cartões de série, tabela com Vistoria/Risco em selo, paginação e a casca da folha.

Próximas na fila: Planos (tabela de limites e grade de 3), Comunicados (composição e agendadas), WhatsApp e IA (tabela + folha), Mensagens (ações de leitura), Avisos (folha lateral).
