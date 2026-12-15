# Fidelidade do portal ao design renderizado

Comparação feita em 15/12/2026, página a página, entre as pranchas renderizadas (`http://127.0.0.1:4190/Web-Portal-*.dc.html`) e a prévia fictícia (`http://127.0.0.1:4180/portal/municipal/...?fixture=organization&theme=light`), em 1440×900. O Início já está aprovado e fica fora.

Decisão por diferença: **Corrigir**, ou **Manter** (com motivo: dado inexistente, decisão do Pedro, cobrança desligada, permissão, protótipo).
Regras desta rodada: só dado que já existe; sem RPC, permissão, regra de risco ou dependência nova. Agente, supervisor e administrador continuam vendo só o que veem hoje. O portal individual usa as mesmas páginas (`PortalModulePage`, `PortalAgendaPage`…): o que for corrigido no municipal vale para ele.

## Limites desta comparação

- **WhatsApp** e **Assinatura** redirecionam para o Início na prévia: o fixture `organization` não tem `whatsapp.read`, e a cobrança está desligada. WhatsApp é comparado pelo desenho + código.
- **Ciências** e **Suporte** não têm dados no fixture (estado vazio). A comparação usa o desenho + código.
- **Vistorias** mostra “—” na coluna Data porque o fixture da lista não envia `occurred_at` para todas as linhas. É fixture, não código.
- **Comunicados** abre em “Modo leitura” porque o fixture não tem `communication.write`, e o tutorial guiado aparece por cima (o `GuidedTutorial` está sendo editado por outra sessão; não mexo nele).
- Nomes, números e endereços das pranchas são do protótipo; só a estrutura importa.

## Diferenças que valem para todas as páginas

| # | Design | Tela | Decisão |
|---|---|---|---|
| P1 | Ação principal e busca da página **na barra superior** (Exportar, Novo agendamento, Novo comunicado, Convidar pessoa, Novo convite, Novo chamado, Salvar alterações, Baixar/Visualizar laudo). | A ação fica no corpo, ao lado do título. | Corrigir: `ToolbarActions` em cada página (a casca do portal já tem o `ToolbarActionsOutlet`). |
| P2 | Segmentos de período/situação **à direita do título** (30 dias, Pendentes·Encerradas, Ativos·Usados·Expirados, Em aberto·Resolvidos). | Abaixo do título, dentro do cartão de filtros. | Corrigir: `segments` do `PageHeader`. |
| P3 | Filtros como **botões compactos com menu** (Risco ⌄, Situação ⌄, Agente ⌄) ao lado da busca. | Selects largos numa grade. | Corrigir: busca de 30 px + menus compactos, os mesmos filtros de hoje. |
| P4 | Tabelas sem borda, linhas de 52 px, etiquetas de raio 6 (mesmo acerto do console). | Algumas tabelas próprias do portal (`<table>` em `PortalModulePage`) com outra altura. | Corrigir. |
| P5 | Detalhe do item numa **folha lateral** de 380 px (Documentos, Equipe, Comunicados, Suporte). | Documentos e Equipe abrem outra página ou nada. | Corrigir onde a página já tem o dado do item. |

## Página a página

### Vistorias (`Web-Portal-Vistorias`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: Exportar e “Novo agendamento”. | Os dois no corpo. | Corrigir (P1). |
| Hoje·7 dias·30 dias·Tudo à direita do título. | Abaixo do título. | Corrigir (P2). |
| Busca + Risco ⌄ · Situação ⌄ · Agente ⌄ numa linha. | Grade com selects. | Corrigir (P3). |
| Colunas Endereço e protocolo · Risco · Agente · Situação · Data (dia/hora). | Iguais; Data vazia na prévia. | Manter (fixture). |

### Detalhe da vistoria (`Web-Portal-Vistoria-detalhe`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: Baixar laudo · Visualizar laudo · ⋯. | No corpo. | Corrigir (P1). |
| Abas Resumo · Respostas · Fotos · Documentos · Histórico. | Página única. | Manter fora: o portal não recebe respostas nem fotos; Documentos e Histórico já aparecem como Laudo e Linha do tempo. |
| Resumo técnico em **blocos** (Risco, Pontuação, Responsável, Município, Formulário…). | Linhas rótulo/valor. | Corrigir: grade de blocos com os mesmos campos. |
| “Achados principais” e “Recomendação do agente”. | Não existem. | Manter fora (dado inexistente no portal). |
| Localização com mini-mapa e Linha do tempo à direita. | Igual, sem mini-mapa. | Mini-mapa: Manter fora (seria um mapa a mais por página; “Ver no mapa” já leva ao Mapa). |

### Mapa (`Web-Portal-Mapa`)
| Design | Tela | Decisão |
|---|---|---|
| Coluna à esquerda (340 px) com título, busca, contagem por risco e lista com ícone R1–R4; mapa ocupando o resto da altura. | Título e filtros em cima, lista pequena e mapa embaixo. | Corrigir: duas colunas em tela cheia (mesmo padrão “flush” de Mensagens). |
| Filtros Agente ⌄ · Formulário ⌄ compactos. | Selects + datas. | Corrigir (P3); as datas vão para “Mais filtros”. |
| Legenda flutuante no canto do mapa; “Ver em lista” na barra. | Legenda dentro do mapa; botão no corpo. | Corrigir. |

### Documentos (`Web-Portal-Documentos`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: “Exportar lista”. | No corpo. | Corrigir (P1). |
| Segmento Todos · Laudos · Relatórios · Termos. | Selects de risco/situação/agente. | Manter fora o segmento: o portal só recebe laudos hoje. Corrigir os selects para P3. |
| Linhas com ícone colorido por tipo. | Sem ícone. | Corrigir (ícone de laudo). |
| Folha lateral com prévia, tipo, vistoria, gerado em, responsável, Visualizar/Baixar. | Não tem. | Corrigir sem a miniatura do PDF (não existe) e sem formato/tamanho (o dado não vem). |

### Ciências (`Web-Portal-Ciencias`)
| Design | Tela | Decisão |
|---|---|---|
| Pendentes · Encerradas · Todas à direita do título. | Não tem. | Corrigir (P2), contando com o que a página já recebe. |
| Quatro cartões (Aguardando envio, Link enviado, Concluídas, Recusadas). | Não tem. | Corrigir só com as situações que existem no dado; as demais ficam fora. |
| Tabela Destinatário (avatar) · Documento · Situação · Último envio · Reenviar/Enviar link. | Estado vazio na prévia. | Corrigir a tabela pelo desenho; ação só se a página já tem o envio hoje. |

### Relatórios (`Web-Portal-Relatorios`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: Exportar. | Exportar CSV e Exportar PDF no corpo. | Corrigir: os dois na barra. |
| 7·30·90 dias à direita do título; filtros compactos numa linha com “Atualizado hoje às 9h40”. | Período e filtros num cartão. | Corrigir (P2/P3). “Este ano” continua. |
| Cartões com variação (“+12% vs. 30 dias anteriores”). | Sem variação. | Manter fora (não há série do período anterior). |
| Gráfico “Vistorias por dia”. | Não tem. | Manter fora, salvo se a página já tiver a série diária. |
| Distribuição de risco com quadradinho R1–R4 e %. | Barras simples. | Corrigir (RiskBadge novo e %). |

### Agenda (`Web-Portal-Agenda`)
| Design | Tela | Decisão |
|---|---|---|
| Grade semanal por hora, Dia · Semana · Mês, setas e Hoje. | Lista de próximos compromissos. | Corrigir: Semana com grade horária a partir dos compromissos que já vêm; Dia e Mês reaproveitam a lista e o mini-calendário. |
| Painel à direita: mini-mês, compromissos do dia, cartão do selecionado com “Abrir vistoria”. | Mini-mês. | Corrigir com os campos existentes. |

### Equipe (`Web-Portal-Equipe`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca + “Convidar pessoa”. | No corpo. | Corrigir (P1). |
| Colunas e-mail, Vistorias (30 d), Última atividade. | Não vêm no dado da equipe. | Manter fora. |
| Folha “Resumo da pessoa” ao clicar. | Link para a página da pessoa. | Corrigir: folha com o que existe (papel, situação) e “Abrir perfil completo”. |

### Pessoa da equipe (`Web-Portal-Membro`)
| Design | Tela | Decisão |
|---|---|---|
| Cartões (Vistorias, Tempo médio, Devolvidas, Ciências) e gráfico Desempenho. | Não tem. | Manter fora, salvo “Vistorias em 30 dias”, que a página já conta. |
| Interruptores de permissão por pessoa. | Papel e situação. | Manter fora (as permissões seguem o papel no servidor). |
| “Salvar alterações” na barra; e-mail/WhatsApp no cabeçalho. | Botão no corpo; sem contato. | Botão: Corrigir (P1). Contato: Manter fora (dado inexistente). |

### Convites (`Web-Portal-Convites`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca + “Novo convite”; Ativos · Usados · Expirados à direita do título. | No corpo. | Corrigir (P1/P2). |
| Coluna Código com copiar. | Sem código. | Manter fora (mesma regra dos Tokens: o código não é listado). |
| “Vagas do plano” com barra de progresso. | Número sem barra. | Corrigir. |

### Comunicados (`Web-Portal-Comunicados`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca + “Novo comunicado”. | No corpo (e só com `communication.write`). | Corrigir (P1), mantendo a permissão. |
| Publicados · Agendados · Rascunhos · Arquivados. | Publicados · Arquivados. | Manter os dois: o portal não tem agendamento nem rascunho. |
| Folha “Detalhes do comunicado” com entrega e comunidades do WhatsApp. | Não tem. | Corrigir com leitura e destino; comunidades só se o dado vier. |

### Mensagens (`Web-Portal-Mensagens`)
| Design | Tela | Decisão |
|---|---|---|
| Conversa entre pessoas, campo de resposta e “Nova mensagem”. | Só mensagens do sistema. | Manter (o portal não tem mensagem direta). |
| Lista + leitura em duas colunas, busca na barra. | Igual. | Manter. |

### Consumo (`Web-Portal-Consumo`)
| Design | Tela | Decisão |
|---|---|---|
| “Ampliar plano” na barra. | “Falar com a equipe”. | Manter (cobrança desligada, sem preços). Passa para a barra (P1). |
| Aviso amarelo ao passar de 80% do limite. | Não tem. | Corrigir, calculado com os mesmos números da página. |
| Cartões com anel de uso (%), valor e “de N”. | Barra linear. | Corrigir. |
| Histórico mensal, por agente e armazenamento por tipo. | Não tem. | Manter fora (não há série mensal). |

### Assinatura (`Web-Portal-Assinatura`)
| Design | Tela | Decisão |
|---|---|---|
| Cartão “Cobrança desativada”. | Rota volta para o Início. | Manter (cobrança desligada; o menu não mostra a rota). |

### Suporte (`Web-Portal-Suporte`)
| Design | Tela | Decisão |
|---|---|---|
| Barra: busca + “Novo chamado”; Em aberto · Resolvidos · Todos à direita do título. | “Abrir chamado” no corpo. | Corrigir (P1/P2). |
| Folha “Conversa” com mensagens e resposta. | Estado vazio na prévia. | Corrigir se a página já carrega as mensagens do chamado; senão Manter. |

### Configurações (`Web-Portal-Configuracoes`)
| Design | Tela | Decisão |
|---|---|---|
| Navegação lateral (Organização, Território, Protocolo, Notificações, Segurança, Integrações). | Duas seções empilhadas. | Corrigir com as duas seções existentes (Organização, Segurança); as outras ficam fora (dado inexistente). |
| “Salvar alterações” na barra. | No corpo. | Corrigir (P1). |
| Município, fuso, brasão e rodapé dos laudos. | Não tem. | Manter fora. |

### Perfil (`Web-Portal-Perfil`)
| Design | Tela | Decisão |
|---|---|---|
| Duas colunas: dados, senha e sair à esquerda; aparência e sessões à direita. | Uma coluna. | Corrigir. |
| Aparência em três cartões (Sistema · Claro · Escuro). | Segmento Claro · Escuro. | Corrigir para cartões Claro · Escuro; “Sistema” fica fora (o seletor de tema não tem esse modo). |
| WhatsApp, “Alterar senha…”, “Sair desta conta”. | Não tem. | Manter fora o WhatsApp (dado inexistente); senha e sair seguem o que a página já faz. |

### WhatsApp (`Web-Portal-WhatsApp`)
| Design | Tela | Decisão |
|---|---|---|
| Situação do serviço, comunidades, números, configurações e mensagens recentes. | Sem acesso na prévia. | Comparar no código no lote 3; Corrigir (fixture) para dar `whatsapp.read` à prévia. |

## Lotes

1. Vistorias, Detalhe da vistoria, Mapa, Documentos, Ciências, Relatórios.
2. Agenda, Equipe, Pessoa da equipe, Convites, Comunicados, Mensagens.
3. Consumo, Suporte, Configurações, Perfil, WhatsApp (e Assinatura, que fica como está).
