# Fidelidade do app do celular ao design renderizado

Comparação feita em 15/12/2026, tela a tela, entre as pranchas renderizadas (`http://127.0.0.1:4190/<Nome>.dc.html`, todas as que não começam com `Web-`) e o código do app (`app/**/*.tsx` e os componentes que essas telas usam).

## Limites desta comparação (leia primeiro)

- **Nenhuma tela foi vista no aparelho.** A versão web do Expo e a porta 8081 continuam proibidas; tudo foi lido no código. O que só se confirma no celular está marcado `[CELULAR]` e resumido no roteiro da seção 5.
- Cada prancha foi aberta renderizada (PNG, 390 px de largura) e o HTML lido para textos e estados. Nas pranchas com folha, alerta ou toast, esses estados vieram do HTML, não de imagem.
- Nenhum código foi alterado nesta etapa. Decisão por diferença: **Corrigir** (estrutura, aparência ou texto, sem tocar regra) ou **Manter** (com o motivo). Onde design e app divergem em regra, dado, permissão ou funcionamento sem internet, **vale o app** (seção 4); só cinco pontos ficam como decisão do Pedro.
- Regras que continuam valendo e foram conferidas em toda tela: sem preços e cobrança desativada; sem 2FA/MFA; protocolo nunca como id técnico; CPF configurável no Termo; risco R1–R4 com nome e cor oficiais.
- **Pranchas `Proposta-*` ficaram de fora** (`Proposta-Mais`, `Proposta-Navegacao`, `Proposta-Rotas`, `Proposta-Rotas-regras`, `Proposta-Demo-navegacao`): são estudos. A fonte da verdade (`00-fonte-de-verdade.md`, seção 6b) só incorpora a navegação aprovada em 13/12 ("proposta P1/P3", com Mapa na barra a pedido do Pedro); as demais propostas não estão lá. A matriz de abas e a tela Mais foram comparadas com a seção 6b, não com as pranchas de proposta.
- `Main` (Sistema) e `Regras` também ficaram de fora: são o kit e as regras de linguagem, usados como referência de medidas.
- Cobertura: 80 pranchas, 6 grupos. Três pranchas não têm tela própria no app (`Vistoria-Risco` e as duas do Termo de Interdição, que no app é um modal copiado em três telas). A prancha `Assinatura` é a captura de assinatura do Termo (equivale a `ciencia.tsx` + `SignaturePad`), não a tela de plano; o plano é `Rotina-Assinatura-plano`. `Rotina-Modulos` é a tela "Mais".

## 1. O que vale para todas as telas

Cada item abaixo se repete em muitas telas; corrigir **uma vez no componente compartilhado** resolve a maioria. Os arquivos citados são os do app.

| # | Tema | Design | App hoje | Decisão |
|---|---|---|---|---|
| T1 | Cabeçalho | "‹ Rótulo" (nome da tela anterior, em azul), título grande 34/41 nas listas ou título 17 centralizado nos detalhes, subtítulo como legenda, X para sair nos fluxos | `AppHeader` com seta só de ícone, título 20 bold à esquerda e borda inferior (`components/ui/AppHeader.tsx:34-60`); progresso `FlowProgress` com "ETAPA" em caixa-alta e segmentos (`FlowProgress.tsx:13-46`) | **Corrigir** uma vez no componente (afeta quase todas as telas). `[CELULAR]` rolagem do título grande que recolhe |
| T2 | Barra de abas | Até 5 abas por perfil, última sempre **Mais**; "Mais" fica ativa nas telas abertas a partir dele; some no wizard, câmera, resultado e assinatura | Matriz do master e do agente confere com a seção 6b. Trocar de aba usa `router.push`, que empilha telas (`components/BottomNavBar.tsx:130`); Perfil, Relatórios e Estatísticas ficam sem aba ativa (`:128`); `/equipe` e três telas de master/interno ficam sem barra (`:95-100`); reserva de rolagem ainda é a da barra antiga, 68 em vez de 49 | **Corrigir** o comportamento (push, aba ativa, reserva). Perfis fora da seção 6b (owner em "operar", programador, suporte/auditor) = `[MANTER · vale o app]` |
| T3 | Cartões de métrica | Cartão sem borda, raio 12, rótulo colorido com ícone em cima, número 30 arredondado, nota embaixo, às vezes tocável com seta | `MetricCard`: borda 1 px, raio 10, número 24, barrinha colorida (`components/ui/MetricCard.tsx:27-47`); `Card` com contorno 1 px e sem sombra (`Card.tsx:73`) | **Corrigir** o componente. Cor de detalhe com tinta dos tokens, nunca `theme.warning` direto sobre branco (contraste ~2:1) |
| T4 | Listas | Um grupo inset (estilo Ajustes) com cabeçalho "SEÇÃO · N" em caixa-alta, linha curta, separador fino e chevron; detalhe e ações numa folha | Um cartão por item; filtros como linha sempre visível; banners azuis ou âmbar onde a prancha tem rodapé cinza de 13 pt | **Corrigir** usando `InsetGroup/InsetRow` |
| T5 | Etiquetas | Selo de 22 px, raio 6, sem ícone, texto 13/600; cores semânticas fixas | Pílula 999 de 26 px com ícone (`contratacoes.tsx:312`, `treinamentos.tsx:452`); algumas variantes de `Badge` não coincidem (ex.: "Em atendimento" âmbar em vez de azul no Suporte) | **Corrigir** |
| T6 | Risco R1–R4 | Quatro níveis, cada um com nome (Risco baixo / Risco médio / Risco alto / Risco muito alto) e cor próprios | Correto em `tcRisk`, `RiskBadge`, `RISCO_LABELS`. Mas R3 e R4 aparecem **juntos** com a cor do R4 em `admin/index.tsx:215-246`, `estatisticas.tsx:156-176`, `equipe.tsx:348-357`, `master/index.tsx:310-335`; R3 em vermelho em `relatorios.tsx:153-161` e `treinamento/index.tsx:179` | **Corrigir** onde o dado já traz a contagem por nível (como `supervisor/index.tsx:61-77`). Onde o RPC não devolve a quebra, ver seção 4 |
| T7 | Botões | Primário de 50 pt, raio 12, 17/600, **fixo no rodapé**, desabilitado até o formulário ser válido | `Button lg` 56 pt, raio 10 (`Button.tsx:178-179`), geralmente dentro da rolagem | **Corrigir** (rodapé fixo é `[CELULAR]` por safe area e teclado) |
| T8 | Folhas e alertas | Folha com barra "Cancelar · Título · OK", lista inset com ✓; `FormSheet` para criar/editar; menu ⋯ → folha → alerta; toast pelo topo; destrutivo sempre confirma | `OptionSheet` sem Cancelar/OK (`OptionSheet.tsx:50-110`); **não existem** `FormSheet`, `ActionMenu` nem `Toast`; criação em `Modal` com X; `Alert.alert` do sistema em muitas confirmações; lixeira exposta em Agenda, Grupos e Grupo-detalhe | **Corrigir**: criar os três componentes que faltam na base e migrar as telas |
| T9 | Formulários | Grupo estilo Ajustes com rótulo à esquerda na mesma linha, sem borda e sem asterisco; **Switch** nos aceites | `FormField` com rótulo acima, borda e asterisco (`FormField.tsx:43`); checkbox Feather em termos, senha e convite; dois campos de senha copiados à mão em login, cadastro e reset | **Corrigir** |
| T10 | Espaçamento e texto | Corpo e metadados ≥ 13 pt; textos em caixa de frase; "convite" (não "token") | Metadados de 9 a 12 pt fixos em Agenda, Planos, Treinamento, Assinatura; "Novo Agendamento", "Novo Grupo" com maiúscula; "token" visível em `tokens.tsx`, `gerar-token.tsx`, `logs.tsx` | **Corrigir**. O raio de grupo é 12 no app e nos tokens; as pranchas renderizam 10: **Manter 12** (segue a seção 3/6 da fonte da verdade e o token `radiusLg`) |
| T11 | Escuro | Superfícies e texto por tokens; estados e R1–R4 oficiais | Sem hex fixo na maior parte das telas. Exceções: pílula flutuante "Modo offline" com sombra `#000` fora dos tokens; `SecaoFaturas.tsx:138` com `#FFFFFF`; cor de notificação em `app.json:69` é `#2F7D6D`, o design pede `#0B5CD5` | **Corrigir** as exceções. Contraste real no escuro é `[CELULAR]` |
| T12 | Sincronização | Linha "Salvo no aparelho · envia ao conectar" / "N na fila" com verbo "Sincronizar" | Só banner de conexão e uma linha "N vistorias para enviar" enviada ao toque (`dashboard.tsx:216-229`) | `[MANTER · vale o app]` (offline) |

### Onde o design contraria as regras (revisar a prancha antes de usá-la como referência)

- `Interno-Console` mostra a aba "Faturas" e "Guia de cobrança e faturas"; `Interno-Administracao` traz "Teste 30 dias", "Em teste" e "Fim do período"; `Interno-Inicio` traz "Contas em teste". Com cobrança desativada e sem período de teste, essas partes **não** devem ser levadas ao app.
- `Admin-Personalizar` (e `personalizar-dashboard.tsx:110`) citam "cobrança" nos avisos automáticos.
- `Gestao-Mapa`, `Gestao-QE-fila`, `Gestao-QE-revisao` e `Admin-Relatorios` usam protocolo "PROT-2026/0412"; o oficial é a série do município, o ano e 6 dígitos (por exemplo `TCS-CAT-2026-000001`; séries CAT, UBA, AST e IND para contas individuais), emitida pelo servidor; sem internet aparece "Pendente de sincronização". Protocolos antigos já emitidos continuam válidos e não são renumerados. A prancha `Admin-Protocolo` também mostra o formato antigo (cidade + data + hash) e precisa ser trocada.
- `Resultado` e afins mostram pontuação 0–100 ("82 pts"); o app calcula em 0–10 (`utils/riscoUtils.ts:20-38`).
- `Comp-Menu-mais` usa títulos de seção diferentes da seção 6b aprovada ("Trabalho em campo" etc.); o app segue a 6b e foi mantido.
- `Inicio-agente-escuro`: nomes dos cartões em cores claras fixas sobre `#1C1C1E`, contraste de 2,5 a 3:1.
- `Entrada-Codigo` e o segmentado WhatsApp em `Entrada-Recuperar`/`Entrada-Cadastro` supõem um canal de código que o app não tem (a recuperação por WhatsApp está declarada "em manutenção" em `forgot-password.tsx:113`).

## 2. Tabelas por tela

Notação nas tabelas: **Corrigir** / **Manter** + motivo; `[MANTER · vale o app]` e `[CELULAR]` onde couber; arquivo e linha do app na última coluna. Defeitos de código que não são de aparência estão reunidos na seção 3.

### 2.1 Entrada, login e estados

### Entrada-Abertura ↔ `app/(auth)/index.tsx` (+ `OpeningBoot` em `app/_layout.tsx:173`)
Prancha: tela de abertura azul escura (topografia + casinhas R1–R4), logo, "TCS / Relatório de Risco para a Defesa Civil", barra R1–R4, 3 selos (Funciona sem sinal, Risco R1–R4, Laudo com ciência), botões "Entrar" (branco) e "Criar conta" (translúcido), links "Experimentar sem conta" e "Conhecer o TCS". Tela existe no app, mas com outra composição (fundo claro, lista de ações).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Fundo azul-escuro com ilustração topográfica e casinhas de risco; hero ocupa a tela | Fundo `theme.background` claro, hero `ProductIdentity` + `RiskBar` + frase; sem ilustração | Corrigir — aplicar o hero escuro da prancha (a ilustração já existe como componente de marca? [CELULAR] confirmar `components/brand`) | `app/(auth)/index.tsx:26,54-58,113-115` |
| 3 selos informativos (Funciona sem sinal / Risco R1–R4 / Laudo com ciência) | Chip de conexão (Modo offline / Conexão disponível / limitada) + versão `vX.Y.Z` no topo; sem selos | Corrigir — trocar pelos selos da prancha; chip de conexão é do app (útil, pode ficar discreto) | `index.tsx:19-23,35-52` |
| 2 botões: "Entrar" (primário claro) e "Criar conta" (secundário), ambos botões | "Acessar sistema" (primário, ícone seta) + "Criar conta" como linha de lista com IconTile | Corrigir — rótulo "Entrar" e "Criar conta" como botão (altura 50, raio 12) | `index.tsx:61-76` |
| 2 links de texto ao rodapé: "Experimentar sem conta", "Conhecer o TCS" | Dois grupos de lista Ajustes com 5 linhas: Experimentar o TCS (com subtítulo "Preview com até 2 vistorias…"), Sala de treinamento, Conhecer a plataforma, Conhecer planos | Corrigir — enxugar a abertura; "Sala de treinamento" e "Conhecer planos" saem desta tela (a prancha de Treinamento acessa por Entrar/Mais). Manter acesso a Planos? `[MANTER · vale o app]` se "Conhecer planos" deve continuar público | `index.tsx:71-101` |
| Sem rodapé | Rodapé "Acesso protegido por perfil e organização" | Manter — texto inofensivo, sem regra | `index.tsx:104-107` |
| Splash entre carregamento e abertura | `OpeningBoot` enquanto `loading \|\| trainingLoading \|\| !appReady` | Manter — fluxo de boot, comportamento [CELULAR] | `app/_layout.tsx:172-174` |

### Entrada-Apresentacao ↔ `app/onboarding.tsx`
Prancha: topo com ilustração topográfica, "Bem-vindo ao TCS", subtítulo "Da vistoria em campo ao laudo assinado, no mesmo aplicativo", 4 itens com IconTile (Vistoria guiada, Funciona sem sinal, Risco claro de R1 a R4 com selos R1–R4, Cada perfil vê o que precisa), nota LGPD "Saiba mais…", botão "Continuar" — **uma tela só**.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Uma única tela de apresentação | Carrossel de 4 slides paginados (`FlatList horizontal`) com "N de 4", "Pular apresentação", barra de progresso e botão Continuar/Entrar no TCS | Corrigir — reduzir a uma tela; remover chip "N de 4", "Pular", segmentos de progresso | `onboarding.tsx:33-82,110-125,127-159,164-174` |
| Ilustração topográfica no topo | Sem ilustração; só `ProductIdentity` compacto no 1º slide | Corrigir | `onboarding.tsx:138` |
| 4 itens de texto (título+descrição, ícone em quadrado colorido, sem cartão) | Itens dentro de `InsetGroup` (lista agrupada branca com separador) | Corrigir — layout de itens soltos sobre o fundo, como a prancha | `onboarding.tsx:145-156` |
| Conteúdo: Vistoria guiada / Funciona sem sinal / Risco claro (selos R1–R4) / Cada perfil | Conteúdo diferente: Vistoria, GPS, Laudo; Modo offline, Evidências, Território, Sincronização; R1–R4 com rótulos; Agente/Supervisor/Municipal/Gestão TCS | Corrigir — textos da prancha. Slide 3 já usa nome/cor oficiais dos riscos (`RISK_LABELS`, `RiskBadge`) — manter nessa linha | `onboarding.tsx:33-82,148-153` |
| Nota "Seus dados são tratados conforme a LGPD. Saiba mais…" | Ausente | Corrigir — incluir; destino do "Saiba mais" `[MANTER · vale o app]` (abre os Termos? qual texto?) | `onboarding.tsx` (inexistente) |
| Texto da prancha "enviado quando a conexão voltar" | Slide 2 promete "Retomada automática" de sincronização | `[MANTER · vale o app]` — confirmar se há envio automático em segundo plano; hoje o dashboard só envia ao toque (ver Offline) | `onboarding.tsx:55`; `app/(panel)/dashboard.tsx:218-226` |
| Bottom bar fixa com `Continuar` (altura 50) | Bottom bar absoluta com safe area explícita | Manter — correto; [CELULAR] safe area/teclado | `onboarding.tsx:161-183` |

### Entrada-Cadastro ↔ `app/(auth)/register.tsx` (etapa `form`)
Prancha (passo 1 de 3): "Cancelar" + "1 de 3", ícone-tile azul, "Criar conta", segmentado **Profissional | Prefeitura** (Prefeitura ativo), célula "Convite K7QD-82MN-4XTA" + nota "Cataguases (MG) · convite válido até 31/12/2026", grupo Nome/E-mail/WhatsApp (opcional, nota "só para entrar com código"), grupo Senha/Confirmar, checklist de senha (parcialmente visível), botão "Continuar" fixo.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Tipo de conta em **segmentado** de 2 opções (Profissional / Prefeitura) | Lista de 3 `ChoiceRow` com IconTile e check (Conta profissional / Individual com token / Pela minha organização) | Corrigir — controle segmentado. A 3ª opção ("Individual com token", chave `IND-…`) não existe na prancha: `[MANTER · vale o app]` manter, fundir em "Profissional" ou remover | `register.tsx:532-561,563-576` |
| Convite = 1 célula inline com nota "Cataguases (MG) · válido até…" (organização vem do convite) | Seletor de organização (`SignupOrganizationPicker`) **mais** campo de convite; nota genérica "verificaremos se o token pertence à organização" | `[MANTER · vale o app]` — a prancha deduz a prefeitura do convite (sem escolher organização). Exige RPC que devolva organização/validade a partir só do token; hoje `prepare_organization_token_signup` pede `p_organization_id` (`register.tsx:209`). Não propor mudar sozinho | `register.tsx:194,209,577-593` |
| Campos em grupos Ajustes com **rótulo à esquerda** na mesma linha (Nome / E-mail / WhatsApp / Senha / Confirmar), sem asterisco | `FormField` com rótulo acima, borda e asterisco vermelho; senha com componente próprio `PasswordField` | Corrigir — usar linha inline agrupada (padrão do kit); ver lista (a) | `register.tsx:596-666,752-805`; `components/ui/FormField.tsx:43` |
| Nota do WhatsApp: "usado só para entrar com código. Nunca é compartilhado" | "Usado apenas para login via WhatsApp e nunca compartilhado" | `[MANTER · vale o app]` — "login via WhatsApp/código" **não existe no app** (login é só e-mail+senha ou Google; recuperação por WhatsApp está "em manutenção", `forgot-password.tsx:113`). Também conflita com a regra "sem 2FA" se for segundo fator. Decidir o texto/se o canal existe | `register.tsx:633`; `login.tsx:95` |
| Checklist de requisitos da senha (✔ 8 caracteres, letras e números, conferem) | Barra de 3 segmentos "Fraca/Média/Forte" + texto "Mínimo de 8…" + "As senhas conferem." | Corrigir — checklist; barra de força é outro padrão. Nota: força no registro (`calcularForca`, 8/10 caracteres+símbolo) difere da de reset (`calcularForcaSenha`) — duas regras para a mesma coisa | `register.tsx:50-53,644-655`; `reset-password.tsx:30,159-177` |
| Barra superior: "Cancelar" à esquerda e "1 de 3" em texto | "Voltar" + indicador de 3 pontinhos | Corrigir — rótulo "Cancelar" e texto "1 de 3" | `register.tsx:518-521,686-723` |
| Ícone-tile grande + título "Criar conta" (Large Title) | `ProductIdentity` compacto + título largeTitle | Corrigir — tile azul com ícone | `register.tsx:523-529` |
| Botão "Continuar" fixo no rodapé | "Prosseguir para os termos" no fim do formulário (rola) + link "Voltar ao login" | Corrigir — CTA fixo "Continuar"; remover link duplicado | `register.tsx:670-676` |
| Sem botão de treinamento | Botão "Entrar em uma turma de treinamento" no meio do formulário | Corrigir — retirar do cadastro (a prancha Entrada-Treinamento cobre esse caminho) | `register.tsx:594` |
| Sem CPF | Sem CPF | Manter — conforme prancha e regra (CPF só no Termo do laudo) | `register.tsx` (inexistente) |

### Entrada-Cadastro-Termos ↔ `app/(auth)/register.tsx` (etapa `termos`) e `app/(auth)/customer-onboarding.tsx:157-169`
Prancha (passo 2 de 3): "Voltar · 2 de 3", tile verde de escudo, "Termos e privacidade", cartão branco rolável com 5 blocos curtos (Quem trata seus dados, O que coletamos, Para quê, Com quem compartilhamos, Seus direitos) e botão "Continuar" **desabilitado**.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título "Termos e privacidade"; texto resumido em 5 blocos em 1 cartão | Título "Política de privacidade", subtítulo "LGPD · Lei nº 13.709/2018", 10 seções longas sem cartão, bloco "Seu acesso" no topo | Corrigir — estrutura de cartão e títulos; **texto jurídico** é `[MANTER · vale o app]` (resumo 5 blocos substitui as 10 seções? qual versão vale?) | `register.tsx:56-97,429-464` |
| "Voltar · 2 de 3", tile verde | Botão voltar + indicador de pontos, sem tile | Corrigir | `register.tsx:430-437` |
| Rodapé: só "Continuar" (desabilitado até concluir a leitura) | Rodapé com aviso "Role até o final", checkbox "Li e concordo…", Turnstile, erro e "Aceitar e criar conta" | Manter checkbox/rolagem — é o registro do aceite (regra); trocar o rótulo do botão para "Continuar" só se o aceite continuar registrado. `[MANTER · vale o app]` | `register.tsx:466-502` |
| Sem CPF | Sem CPF | Manter — CPF "configurável no Termo" refere-se ao Termo do laudo (`laudo.tsx:115`), não ao cadastro; **a prancha não define CPF no cadastro** | — |
| (não mostrado) registro da versão aceita | Texto diz "Versão 1.0 · Abril/2026" (`register.tsx:461`), mas `customer-onboarding.tsx:30` grava `customer-terms-2026-08`; o `signUp` do cadastro **não envia versão nem data do aceite** (`register.tsx:266-281`) | `[MANTER · vale o app]` — qual versão vale e onde registrar o aceite do cadastro por e-mail | `register.tsx:461,266-281`; `customer-onboarding.tsx:30,81` |
| Passo 3 de 3 | Etapa `permissoes` (câmera/localização) está **morta**: `handleAceitarTermos` chama `handleRegistrar` direto e nada leva a `setEtapa('permissoes')`; o indicador "de 3" fica sem passo 3 | Corrigir — decidir o passo 3 (hoje seria tela "Conta criada"). Permissões ficam pedidas no uso (comentário `register.tsx:223-226`) — manter. [CELULAR] solicitação de permissão | `register.tsx:222-226,341-422` |
| Tela de sucesso: ícone, "Conta criada", botão "Ir para o login" | Existe, sem tile; fala de "Convites administrativos podem depender de aprovação da organização" | Manter — regra de aprovação é negócio | `register.tsx:319-336` |

### Entrada-Codigo ↔ `app/(auth)/verify-otp.tsx`
Prancha: "Voltar", tile azul com cadeado, "Digite o código", "Enviamos 6 dígitos para an••••@cataguases.mg.gov.br.", **6 caixas** separadas, "Dica do protótipo: 482913", "Reenviar código em 0:42", teclado numérico. Sem botão (confirma ao completar).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Tela de código de 6 dígitos por e-mail | A tela existe (OTP por e-mail com `verifyOtp` type `email`, reenvio com `signInWithOtp`), mas **nenhuma tela navega para ela** (`grep verify-otp`: só `_layout.tsx:14` e `rootRouting.ts:48`). O fluxo real de recuperação usa **link** (`forgot-password.tsx:40,61`) | `[MANTER · vale o app]` — qual o papel desta tela? (a) recuperação por código no lugar do link; (b) login por código (seria 2º canal/2FA, **conflita com "sem 2FA"**); (c) remover a tela morta. Nada a corrigir sem essa decisão. O app **não** faz verificação de segundo fator no login | `verify-otp.tsx:45-53,63-75`; `login.tsx:95` |
| 6 caixas individuais | 1 campo único mono, `letterSpacing: 8`, centralizado | Corrigir (se a tela for mantida) — 6 caixas; `[CELULAR]` preenchimento automático do SMS/e-mail (`oneTimeCode`) e foco | `verify-otp.tsx:112-133,200-209` |
| Verifica automaticamente ao completar; sem botão | Botão "Verificar código" desabilitado até 6 dígitos | Corrigir — auto-envio; manter acessibilidade (rótulo) | `verify-otp.tsx:139-148` |
| Reenvio "0:42" (mm:ss) | "Reenviar código em 60s" | Corrigir — formato m:ss, `TabularNums` | `verify-otp.tsx:15,151-156` |
| E-mail mascarado "an••••@dominio" | Máscara `an***@…` por asteriscos | Corrigir — usar "•" | `verify-otp.tsx:77-79` |
| "Dica do protótipo: 482913" | — | Manter fora — é só do protótipo (nunca exibir código no app) | — |
| Título "Digite o código", tile azul de cadeado | "Verificação", sem tile; link extra "Usar outro e-mail" | Corrigir título/tile; link extra pode ficar | `verify-otp.tsx:101-107,172-179` |
| Após validar | Vai para `reset-password` (`router.replace`) | Manter | `verify-otp.tsx:53` |

### Entrada-Concluir-cadastro ↔ `app/(auth)/customer-onboarding.tsx`
Prancha "Quase lá": "Cancelar", tile verde, "Sua conta Google foi verificada. Falta só escolher o tipo de acesso.", cartão da conta Google (avatar AS, nome, e-mail, "Trocar"), "Tipo de acesso" segmentado (Profissional | Prefeitura), célula de convite com erro "Este convite expirou em 30/11/2026. Peça um novo à prefeitura.", linha com **switch** "Aceito os termos e a privacidade" (links), botão "Entrar na equipe" desabilitado.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título "Quase lá" + tile verde | "Concluir cadastro" + `ProductIdentity` | Corrigir | `customer-onboarding.tsx:109-113` |
| Cartão com a conta Google (avatar, nome, e-mail) + "Trocar" | Ausente; só o botão ghost "Usar outra conta" no fim | Corrigir — cartão no topo; dados vêm de `session.user` (já disponível via `useAuth`) e "Trocar" = `signOut` | `customer-onboarding.tsx:45,174` |
| Segmentado Profissional / Prefeitura | Lista `InsetGroup` de 2 `ChoiceRow` ("Conta profissional" / "Acesso municipal") | Corrigir — segmentado | `customer-onboarding.tsx:115-132` |
| Convite: célula inline; erro com **data de expiração** | `FormField` rótulo acima; mensagens de `inviteReasons` sem data ("Este convite expirou. Solicite outro à prefeitura.") | Corrigir (layout). A data só aparece se o RPC devolver (`result.reason` não traz a data) → `[MANTER · vale o app]` sobre incluir a data no retorno | `customer-onboarding.tsx:33-40,134-150` |
| Aceite com **switch** + "termos e privacidade" como link | Checkbox, texto "Li e aceito os termos de uso e privacidade." **sem link** — o usuário não consegue abrir o termo nesta tela | Corrigir — link para o termo (mesmo texto do cadastro); decidir tipo de controle (switch vs checkbox) `[MANTER · vale o app]` só se afetar o registro do aceite; aceite grava `TERMS_VERSION` (`:81`) | `customer-onboarding.tsx:157-169,30` |
| Botão "Entrar na equipe" fixo (só no modo Prefeitura) | "Criar conta profissional" / "Ativar acesso municipal", no fim da rolagem | Corrigir — CTA fixo no rodapé; rótulos conforme prancha | `customer-onboarding.tsx:171-173` |
| "Cancelar" no topo | Sem barra de navegação | Corrigir — "Cancelar" (= `signOut`) | `customer-onboarding.tsx:106-113` |
| (não mostrado) cadastro individual desabilitado, offline | Banner "Cadastro individual indisponível" e erro "Conecte-se à internet para concluir o cadastro." | Manter — regra de negócio/offline; `[MANTER · vale o app]` se concluir cadastro deve funcionar sem rede (hoje exige) | `customer-onboarding.tsx:60-62,152-154` |

### Entrada-Nova-senha ↔ `app/(auth)/reset-password.tsx`
Prancha: "Cancelar", tile verde-água de chave, "Nova senha", "Crie uma senha que você não usa em outros serviços.", grupo Nova/Confirmar (inline), checklist (8 caracteres ou mais / Letras e números / As duas senhas conferem), switch "Sair dos outros aparelhos" (ligado) + nota "Outros celulares e computadores voltam para a tela de entrada.", botão "Redefinir senha".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Campos em grupo inline sem rótulo acima | Campos com rótulo acima e borda individual; olho só no primeiro | Corrigir — padrão (a) | `reset-password.tsx:130-202` |
| Checklist de 3 requisitos | Barra de 3 segmentos + rótulo de força; erros só após enviar | Corrigir — checklist | `reset-password.tsx:159-179` |
| Switch "Sair dos outros aparelhos" + nota | Checkbox "Encerrar minhas outras sessões após redefinir a senha" (padrão ligado, igual ao design) | Corrigir — switch + rótulo da prancha; comportamento (`revokeOtherSessions` padrão true) já confere | `reset-password.tsx:27,204-219` |
| "Cancelar" + tile + subtítulo | "Voltar" (`router.back()`), sem tile; subtítulo "Crie uma senha forte com letras e números." | Corrigir. `[CELULAR]` para onde "Voltar" leva quando a tela foi aberta por deep link/recuperação (pode não haver tela anterior) | `reset-password.tsx:103-121` |
| Botão fixo "Redefinir senha" | Botão no fim do formulário; mostra "Alterando senha..." ao enviar; desabilitado se o link é inválido | Manter estados (a prancha não os cobre); fixar rodapé | `reset-password.tsx:221-230` |
| (não mostrado) link inválido/expirado, sucesso | Banner danger no topo e tela "Senha redefinida" (círculo 80 pt com ícone, botão "Ir para o login") | Manter — estados necessários; padronizar com tile de ícone do kit | `reset-password.tsx:35-40,71-94,123-127` |

### Entrada-Planos ↔ `app/(auth)/planos.tsx` → `components/subscription/PlanCatalogScreen.tsx` (mode `public`)
Prancha: "Voltar", tile roxo de camadas, "Planos", segmentado Profissional | Prefeitura, lista única de planos selecionáveis (radio), selo "Mais escolhido", resumos curtos ("Até 300 vistorias · coordenação · 20 GB"), nota "A cobrança está desativada. Os planos definem só recursos e limites.", botão "Solicitar Municipal Profissional", "Sem preço nem pagamento. A equipe TCS libera o acesso." **Sem preço, sem ciclo mensal/anual.**
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Sem preço em nenhum lugar | Preço, "/mês", "/ano", "a partir de", "2 mensalidades de economia" e o seletor Mensal/Anual existem, **escondidos** por `billingActive` (padrão falso sem sessão/contexto) | Manter escondido, mas o plano anual e valores continuam no código e em `COMMERCIAL_PLANS`/`formatPlanPrice`. `[MANTER · vale o app]` — remover de vez o código de preço/ciclo (regra: cobrança desativada, sem plano anual) ou deixar para quando a cobrança ligar | `PlanCatalogScreen.tsx:64,221-238,253-262`; `utils/subscription.ts:8` |
| Banner/nota "A cobrança está desativada…" | Banner `StateBanner` "Acesso por solicitação — A equipe TCS analisa a solicitação antes da ativação." | Corrigir (texto) — usar a nota da prancha, em rodapé de grupo | `PlanCatalogScreen.tsx:187-192` |
| Lista **única** em grupo Ajustes com seleção por radio; 1 CTA fixo "Solicitar <plano>" | Cartões grandes (raio 20, borda), cada um com descrição, divisor, lista de features com check e **botão próprio** ("Solicitar proposta"/"Solicitar acesso") | Corrigir — lista agrupada com seleção + CTA único fixo | `PlanCatalogScreen.tsx:240-281,345-358` |
| Cabeçalho: tile + "Planos" + voltar | `AppHeader` "Planos TCS" + subtítulo "Estrutura adequada para cada operação", `ProductIdentity` centralizado | Corrigir | `PlanCatalogScreen.tsx:174-186` |
| Segmentado **Profissional \| Prefeitura** | Segmentado artesanal (`TouchableOpacity`, ícones) **Individual \| Defesa Civil**; raio 14, fonte 13/800 | Corrigir — usar `components/ui/Segmented`, rótulos "Profissional/Prefeitura" | `PlanCatalogScreen.tsx:204-219,336-338` |
| Selo "Mais escolhido" pequeno ao lado do nome (fundo tinte) | Selo sólido cheio no topo do cartão, 9 pt, `letterSpacing 1` | Corrigir — usar `Badge` do kit | `PlanCatalogScreen.tsx:246-250,346-347` |
| Solicitar abre... (não mostrado) | Folha modal (`Modal`) com formulário de contato (responsável, e-mail, telefone, órgão, município, observações) e `Alert.alert` para validar; título "Sem cobrança nesta etapa" | Manter o conteúdo (regra: pedido via RPC `submit_plan_purchase_request`). Corrigir validações para erro inline em vez de `Alert` (kit). Pedido exige rede (`:151`) — `[MANTER · vale o app]` se solicitação deve ficar na fila offline | `PlanCatalogScreen.tsx:113-158,291-327` |
| Tipografia do kit | Tamanhos e pesos literais (`fontSize 22/900`, `13/800`, cores por `theme` mas sem `TextStyles`); `TouchableOpacity` no lugar de `Pressable` | Corrigir — migrar para `TextStyles`; peso 900 não existe no kit | `PlanCatalogScreen.tsx:332-371` |

### Entrada-Preview ↔ `app/(auth)/preview.tsx`
Prancha: "Voltar", tile azul grande **centralizado** (play), título centralizado "Experimente uma vistoria", "Faça o fluxo completo sem criar conta. Nada entra na operação oficial.", grupo de valor à direita (Vistorias de demonstração **2 de 2**, Onde ficam os dados **Neste aparelho**), nota "O limite é contado por rede e aparelho.", botão "Iniciar demonstração" e "Agora não".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho centralizado: tile play + título + subtítulo curto | Cabeçalho alinhado à esquerda com `ProductIdentity`; subtítulo mais longo | Corrigir | `preview.tsx:65-71` |
| 2 linhas de valor: "2 de 2" e "Neste aparelho" | 1 linha com IconTile "Até 2 vistorias de demonstração" + "N tentativa(s) disponível(is) nesta rede e aparelho." | Corrigir — 2 linhas valor-à-direita ("n de 2"); limite 2 e regra por rede/aparelho já conferem. Contagem "restantes" vs "n de 2" é só apresentação | `preview.tsx:46,73-79` |
| "Iniciar demonstração" | "Iniciar preview" | Corrigir — rótulo | `preview.tsx:98` |
| "Agora não" (link) | Ausente; estado bloqueado mostra banner "Preview concluído" + botão "Criar conta" | Corrigir — incluir "Agora não". Estado de limite esgotado fica (a prancha não cobre) | `preview.tsx:81-87,90-105` |
| Botões ancorados no rodapé | Botões no fim do conteúdo (rolam) | Corrigir — rodapé fixo; [CELULAR] | `preview.tsx:90,121` |
| Sem consulta de rede | Consulta `getPublicPreviewAccess(deviceId)` ao abrir; falha → banner "Não foi possível consultar o preview agora." | `[MANTER · vale o app]` — preview sem internet: hoje precisa consultar o limite no servidor; offline o botão fica desabilitado até a consulta terminar (`loading`) ou erro | `preview.tsx:22-29,95` |

### Entrada-Recuperar ↔ `app/(auth)/forgot-password.tsx`
Prancha "Esqueceu a senha?": "Entrar" (voltar), tile laranja de chave, "Enviaremos um link para você criar uma nova senha.", segmentado **E-mail | WhatsApp**, célula E-mail inline com nota "Use o e-mail cadastrado na sua conta.", botão "Enviar link".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Segmentado E-mail \| WhatsApp | Só e-mail; helper "A recuperação por WhatsApp está em manutenção." | `[MANTER · vale o app]` — canal WhatsApp: a prancha o mostra como opção ativa; o app o declara em manutenção e não há serviço no código. Não criar sem decisão | `forgot-password.tsx:113` |
| Título "Esqueceu a senha?" / subtítulo "Enviaremos um link…" | "Recuperar acesso" / "Enviaremos um link seguro para você criar uma nova senha." | Corrigir — título e texto da prancha | `forgot-password.tsx:92-95` |
| Voltar rotulado "Entrar" + tile | "Voltar" sem tile; link extra "Lembrou a senha? Voltar ao login" no fim | Corrigir — "Entrar" no topo; remover o link duplicado | `forgot-password.tsx:79-135` |
| E-mail inline (rótulo à esquerda) | `FormField` "E-mail cadastrado" com rótulo acima; nota "…WhatsApp em manutenção" | Corrigir — padrão (a); nota da prancha "Use o e-mail cadastrado na sua conta." | `forgot-password.tsx:99-114` |
| Botão "Enviar link" fixo | "Enviar link de recuperação" no fim do formulário | Corrigir — rótulo e rodapé fixo | `forgot-password.tsx:124-126` |
| (não mostrado) confirmação enviada | Tela cheia com ícone mail 48 pt, "Confira seu e-mail", resposta neutra para não revelar se a conta existe | Manter — comportamento de segurança correto; `[CELULAR]` deep link do e-mail volta ao app (`app/_layout.tsx:82-98`) | `forgot-password.tsx:46-67` |
| Sem 2FA | Só link por e-mail (sem código) | Manter | `forgot-password.tsx:40` |

### Entrada-Treinamento ↔ `app/(auth)/treinamento.tsx`
Prancha: "Voltar", tile laranja de capelo, "Treinamento", "Turmas usam o app de verdade, sem o limite da demonstração.", grupo numerado "Como participar" (1 Entre na sua conta, 2 Abra Mais › Treinamento, 3 Digite o código da turma — exemplo TRN-CTG-24), botões "Entrar" e "Experimentar sem conta". **É uma tela explicativa; não há campo de nome/código.**
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Tela de orientação: 3 passos (entrar na conta → Mais › Treinamento → digitar código) | Tela de **entrada direta** sem conta: campos "Seu nome" + "Código da turma" (`XXXX-XXXX-XXXX`) + "Entrar no treinamento" | `[MANTER · vale o app]` — a prancha supõe treinamento só **com conta**, dentro do app (Mais › Treinamento). O app tem um fluxo público (sem conta) que a prancha não mostra. Decidir qual vale; a prancha também fala de código no formato `TRN-CTG-24` (o app usa 12 caracteres em 3 blocos de 4) | `treinamento.tsx:77-107`; `services/TrainingService` (`formatTrainingToken`) |
| Botões "Entrar" e "Experimentar sem conta" | "Entrar no treinamento" (envio) | Corrigir só depois da decisão acima | `treinamento.tsx:106` |
| Tile laranja de capelo + título "Treinamento" | `ProductIdentity` + "Sala de treinamento" | Corrigir (rótulo e tile) | `treinamento.tsx:71-75` |
| Subtítulo curto | Subtítulo longo (prazo e vagas da turma) | Corrigir (texto) | `treinamento.tsx:74` |
| (rota legada) | `treinamento-loading.tsx` só redireciona para `treinamento` | Manter — compatibilidade; pode ser removida (sem prancha) | `treinamento-loading.tsx:4-8` |

### Login ↔ `app/(auth)/login.tsx`
Prancha "Entrar no TCS": "Início" (voltar), logo (na captura aparece o texto alternativo "Símbolo TCS", imagem não carregou), "Use o e-mail cadastrado pela sua organização.", grupo E-mail/Senha inline com olho, "Esqueceu a senha?" à direita, botão "Entrar", "Continuar com Google", "Recebeu um convite? Criar conta".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Campos em grupo inline (E-mail, Senha com olho) | E-mail via `FormField` (rótulo acima, asterisco); Senha com campo próprio (rótulo + borda) | Corrigir — padrão (a) | `login.tsx:195-237` |
| "Esqueceu a senha?" **alinhado à direita**, logo abaixo dos campos | Link centralizado **abaixo do botão Entrar** | Corrigir — posição | `login.tsx:260-267,330` |
| "Entrar" e "Continuar com Google" ancorados no rodapé, ambos botões cheios; Google branco com borda | "Entrar" + (se o servidor liberar) divisor "ou" + "Entrar ou criar com Google" (ghost com override de cor) | Corrigir — rótulo "Continuar com Google" e sem divisor "ou". Visibilidade condicionada a `capabilities.googleAuth` (`:43-45`): manter (feature flag do servidor). Cores via override inline → `variant` próprio no kit | `login.tsx:249-289` |
| "Recebeu um convite? Criar conta" (linha única) | "Ainda não tem conta?" + botão "Criar conta" | Corrigir — texto | `login.tsx:292-302` |
| Voltar rotulado "Início" | "Voltar" (`router.back()`) | Corrigir — rótulo | `login.tsx:175-186` |
| Subtítulo "Use o e-mail cadastrado pela sua organização." | "Use a credencial vinculada ao seu perfil ou organização." + `ProductIdentity` | Corrigir — texto da prancha | `login.tsx:188-192` |
| Sem nota de segurança | Nota "Sessão protegida e acesso controlado por perfil" | Manter | `login.tsx:304-307` |
| Sem Turnstile/erro | Turnstile condicional (`turnstile.enabled`), banner danger "Não foi possível entrar", bloqueio por tentativas (`getLoginBlockedUntil`) | Manter — segurança; `[CELULAR]` renderização do Turnstile/teclado | `login.tsx:239-247,84-90` |
| Funciona sem sinal | Sem rede: bloqueia o login com mensagem ("Uma sessão já validada continua disponível offline ao reabrir o aplicativo") e Google idem | `[MANTER · vale o app]` — login offline: hoje só reabre sessão salva; o primeiro login e o login de outra conta exigem rede. Conferir com a mensagem da prancha Offline ("pode continuar trabalhando") | `login.tsx:49-52,71-74` |
| Sem 2FA | `signInWithPassword` só; sem etapa de código | Manter — confere com "sem 2FA" | `login.tsx:95` |

### Offline ↔ `app/(panel)/dashboard.tsx` (Início do agente) + `components/ConnectivityBanner.tsx`
Prancha "Estado offline" (Início): faixa âmbar "Sem conexão · 3 vistorias guardadas neste aparelho"; linha "Nova vistoria — Funciona sem sinal"; seção "Fila de envio — 0 de 3 enviadas" com barra de progresso, 3 itens (selo R4/R3/R2, endereço, hora · fotos · assinaturas, etiqueta "Guardada"), "Tentar enviar agora"; texto "Pode continuar trabalhando… enviadas sozinhas quando o sinal voltar."; faixa de simulação "Protótipo"; estado final "Tudo enviado — 3 vistorias chegaram ao painel".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Faixa âmbar com ícone wifi-off, "Sem conexão" + quantidade de vistorias guardadas | `StateBanner` warning "Modo offline ativo — Você pode criar vistorias normalmente. A sincronização retorna com a conexão." (sem contagem) | Corrigir — título "Sem conexão" + "N vistorias guardadas neste aparelho" (a contagem `pendingSync` existe) | `dashboard.tsx:47,202-204` |
| Fila de envio com **lista** de itens (risco, endereço, hora/fotos/assinaturas, etiqueta "Guardada"), barra "0 de 3 enviadas" e botão "Tentar enviar agora" | Uma só linha "N vistoria(s) para enviar" / "Tudo sincronizado" com IconTile; toque envia (`syncNow`); sem lista, barra de progresso, nem etiquetas por item | `[MANTER · vale o app]` — lista da fila e progresso por item. Os dados locais existem (`getVistoriasNaoSincronizadas()`, filtrados por `agente_uid`), mas a prancha também mostra **contagem de fotos e assinaturas por item** e estado intermediário ("Guardada" → enviando → enviada); o app só tem total e `syncing` boolean. Não inventar sem decisão sobre o que a fila deve mostrar | `dashboard.tsx:118-146,216-229` |
| "Tentar enviar agora" como ação explícita sempre visível quando há fila | Só habilita quando `isOnlineReal` e `pendingSync>0`; ação é o toque na própria linha (sem rótulo de botão) | Corrigir — botão/linha de ação rotulada "Tentar enviar agora"; comportamento de rede fica | `dashboard.tsx:224-226` |
| "…enviadas **sozinhas** quando o sinal voltar" (sincronização automática) | Não há aviso equivalente; envio é no toque (`syncNow`); existe `syncPendentes` mas não conferi gatilho automático em segundo plano | `[MANTER · vale o app]` — confirmar se há (e se deve haver) envio automático ao voltar a conexão; a prancha promete isso. Texto não pode prometer o que o app não faz | `dashboard.tsx:134-146`; `onboarding.tsx:55` |
| Estado "Tudo enviado — 3 vistorias chegaram ao painel" | "Tudo sincronizado — Nenhuma vistoria esperando envio neste aparelho." | Corrigir (texto/visual: faixa de sucesso); "chegaram ao painel" implica confirmação do servidor — `[MANTER · vale o app]` se o app pode afirmar isso | `dashboard.tsx:218-223` |
| Item "Nova vistoria · Funciona sem sinal" em destaque abaixo da faixa | Ação "Nova vistoria" existe no cabeçalho/atalhos do dashboard (não detalhado neste grupo) | `[CELULAR]` verificar posição e acesso offline (ver notas do grupo Início) | `dashboard.tsx` (cabeçalho, linhas ~150-200) |
| Faixa de simulação "Protótipo — Simula a perda e a volta do sinal" | — | Manter fora — só do protótipo | — |
| (extra do app) Pílula flutuante "Modo offline · dados locais" / "Conexão restaurada" acima da barra de abas, animação de mola | Existe; fundo `theme.warning` com texto `theme.onPrimary`; sombra fixa `#000` (cor literal, sem token) | Corrigir — a prancha comunica offline só pela faixa do Início; a pílula duplica a informação e tem cor/sombra fora dos tokens. Decisão de remover/manter é de produto; `[CELULAR]` contraste texto-sobre-âmbar e animação | `components/ConnectivityBanner.tsx:62-86,103-108` |
| Sem rede no login | Mensagens dedicadas (ver Login) | `[MANTER · vale o app]` ver Login | `login.tsx:71-74` |

### Comp-Estados ↔ `components/ui/*` (Button, FormField, InsetGroup/InsetRow, StateBanner, Badge, RiskBadge, Segmented, MetricCard, LoadingState, EmptyState, ErrorState) e `components/ConnectivityBanner.tsx`
Prancha: kit nos temas claro e escuro: botões (Enviar cheio, Salvar tintado, Cancelar texto, Enviar desabilitado, Enviar vistoria largo), células (Agenda com contagem, switch "Fotos com GPS", linha com selo de risco e etiqueta "Rascunho", pessoa com avatar, "Exportar laudo", "Excluir rascunho" destrutivo), campos inline (Logradouro, Bairro com erro, Município bloqueado com cadeado), selos R1–R4 com rótulo, etiquetas de status (Rascunho/Na fila/Enviada/Devolvida/Novo/Arquivada) e contador 3, segmentado (Lista/Mapa/Agenda), métricas (cartão "Hoje" e anel 72%), e **carregamento em esqueleto (skeleton)**. Não há banner de erro, estado vazio nem estado offline nesta prancha (o offline está na prancha Offline).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Campos: rótulo à esquerda na mesma linha, em grupo Ajustes; erro em vermelho abaixo; campo bloqueado com cadeado | `FormField`: rótulo em cima (`subhead` semibold), caixa com borda, erro/ajuda abaixo; asterisco vermelho para obrigatório | Corrigir — variante inline do kit (`FormField` + `InsetGroup`) usada em Login/Cadastro/Recuperar/Nova senha/Concluir; manter acessibilidade (rótulo, dica) | `components/ui/FormField.tsx:25-90` |
| Carregamento em **esqueleto** (cartão com blocos cinza que cintilam) | `LoadingState` = `ActivityIndicator` (small/large) | Corrigir — esqueleto para listas/cartões; spinner só em botões. `[CELULAR]` animação (respeitar `useReducedMotion`) | `components/ui/LoadingState.tsx:26,38` |
| Botões: cheio, tintado ("Salvar"), texto ("Cancelar"), desabilitado cinza | `Button` com variantes primary/secondary/ghost e tamanhos sm/md/lg por `TouchTarget` | Manter base; mapear `secondary`=tintado e `ghost`=texto. Login ainda sobrescreve `ghost` com fundo/borda inline para o Google | `components/ui/Button.tsx:158-179`; `login.tsx:276-286` |
| Selos R1–R4 e etiquetas de status por variável; modo escuro com a mesma cor de risco | `RiskBadge` + `RISK_LABELS`; `StateBanner` por tokens (`warningLight`, `errorLight`…) | Manter — usa tokens; risco com nome/cor oficiais nas telas de entrada (`onboarding.tsx:149-152`) | `components/ui/StateBanner.tsx:19-25` |
| Banner de estado: faixa tintada com ícone (visto na prancha Offline) | `StateBanner` (ícone 20, fundo tinte, raio `radiusMd`, ação opcional) | Manter — equivalente | `components/ui/StateBanner.tsx:28-48` |
| Estado vazio e de erro de tela (não aparecem na prancha) | `EmptyState` (ícone 32 em círculo `surfaceVariant`) e `ErrorState` (ícone 32 em círculo `errorLight`, botão "Tentar novamente" sm) | `[MANTER · vale o app]`/coordenador — a prancha não define esses estados; não comparar. Se o design aprovar um padrão, aplicar aos dois | `components/ui/EmptyState.tsx:22-37`; `components/ui/ErrorState.tsx:16-50` |
| Segmentado, métricas, células | `Segmented`, `MetricCard`, `InsetRow` | Sem diferença estrutural relevante verificável aqui (cobertos nos grupos das telas que os usam); `PlanCatalogScreen` **não** usa `Segmented` do kit (`PlanCatalogScreen.tsx:204-219`) | — |
| Modo escuro | Telas de entrada usam `theme.*` (sem hex fixo), exceto `ConnectivityBanner` (sombra `#000`) e `PlanCatalogScreen` (tamanhos literais) | Manter; ver itens acima. [CELULAR] contraste real no escuro | `ConnectivityBanner.tsx:104` |

---

### 2.2 Início, Perfil, navegação e componentes

### Comp-Navegacao-perfis ↔ `components/BottomNavBar.tsx` + `app/(panel)/_layout.tsx` (§6b)
Resumo: matriz de abas por perfil. O código segue §6b quase linha a linha. Desvios abaixo.
| Design / §6b | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Agente: Início·Vistorias·Mapa·Avisos·Mais; Supervisor: …Qualidade…; Admin: Início·Mapa·Avisos·Mais; Master: Início·Municípios·Mapa·Avisos·Mais; Interno: Início·Municípios·Mapa·Qualidade·Mais | Idêntico. Sem organização ou Avisos desligado, Avisos vira Perfil (igual ao seletor "Conta sem organização" da prancha) | Manter — sem diferença estrutural relevante | BottomNavBar.tsx:52-78 |
| Equipe interna (owner, programador) = Início·Municípios·Mapa·Qualidade·Mais | Owner em modo "acompanhar" = igual. Owner em modo "operar" = Início·Vistorias·Mapa·Mais. Programador = Início·(Mapa)·Mais (sem Municípios/Qualidade). Suporte/auditor = Início·Perfil·Mais | Manter por ora — `[MANTER · vale o app]` (papel/permissão): o "modo operar" e o recorte do programador não estão na prancha nem em §6b. O comentário do código diz que rota e servidor recusam Municípios/Qualidade para o programador | BottomNavBar.tsx:52-70 |
| Prancha mostra "Equipe interna: owner · suporte" com as 5 abas | Suporte não tem Municípios/Qualidade no app | `[MANTER · vale o app]` — a prancha diz suporte, §6b diz owner e programador. Confirmar quem vê o quê | BottomNavBar.tsx:65 |
| Ícones: Início casa, Vistorias prancheta, Mapa mapa dobrado, Qualidade prancheta com lupa, Municípios prédio, Mais grade 2×2 | Feather: `home`, `clipboard`, `map-pin`, `check-square`, `map`, `more-horizontal` (três pontos) | Corrigir — Mais deve ser grade (`grid`), Mapa `map`, Municípios um ícone de prédio. Trocar também os mesmos ícones em `modulos.tsx` quando repetirem | BottomNavBar.tsx:33-39 |
| Troca de aba não empilha | `router.push` a cada toque: cada aba vira uma tela nova na pilha e o "voltar" percorre o histórico. A `Stack` anima slide entre abas | Corrigir — usar `router.replace`/`navigate` e `animation: 'none'` nas telas raiz. `[CELULAR]` confirmar o efeito do voltar e do gesto | BottomNavBar.tsx:130; _layout.tsx:156 |
| Em telas abertas a partir de Mais (Perfil, Relatórios, Estatísticas, editor) a aba **Mais** fica ativa | `activeKey` só casa os `matchPaths` da própria aba; `/perfil` (agente), `/admin/relatorios`, `/admin/estatisticas`, `/avisos` (owner, via sino) ficam sem aba ativa | Corrigir — cair em "modulos" quando a rota está na barra mas não é de nenhuma aba | BottomNavBar.tsx:128 |
| Barra aparece nas telas principais, incluindo Equipe (Gestao-Equipe tem a barra); some no wizard, câmera, resultado, assinatura (ciência), Agenda, Grupos, detalhe de revisão | Lista branca `NAVBAR_VISIBLE_PATHS`. Wizard, câmera, resultado, ciência, Agenda, Grupos, QE detalhe estão fora (certo). **`/equipe` está fora** (a prancha Gestao-Equipe mostra a barra) | Corrigir — incluir `/equipe`. Observação: `/admin/form-editor` e `/admin/editor-perguntas` estão na lista mas são só-web para quem não é owner | BottomNavBar.tsx:95-99 |
| Barra 49 pt + área segura | `TabBar` 49 + `insets.bottom`. Mas o espaço reservado nas telas usa 68 + inset (valor da barra antiga) | Corrigir — sobra ~19 pt de vazio no fim das listas; Android: barra usa inset real, o cálculo usa piso 16 | utils/useBottomTabPadding.ts:15,25 |
| Selo de Qualidade com pendências; selo 99+ | Existe (`qe_fila`, `badgeText`). Sem internet o selo fica 0 ou no último valor | Manter — `[MANTER · vale o app]` só se quiserem o selo também offline (hoje depende de RPC) | BottomNavBar.tsx:139-150 |

---

### Comp-Menu-mais ↔ `app/(panel)/modulos.tsx` (tela Mais)
Resumo: lista agrupada com busca, cartão do perfil, seções por perfil. Existe no app e já é lista Ajustes.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Títulos de seção da prancha: "Trabalho em campo", "Operação da equipe", "Acompanhamento municipal", "Operação técnica", "Conta". §6b aprovado: Operação · Qualidade · Equipe · Gestão municipal · Conta | App usa as seções de §6b (filtra as vazias) | Manter o app — a prancha diverge do §6b. `[MANTER · vale o app]` se a prancha deve ser atualizada para §6b | modulos.tsx:76-108 |
| Cabeçalho de grupo com contagem ("CONTA · 3") e rodapé por grupo ("Acesso rápido à sua operação"); subtítulo "Operação de campo · 6 módulos" | Sem contagem; subtítulo só com o papel; rodapés próprios ("O trabalho de campo do dia." etc.) | Corrigir — contagem no subtítulo e no cabeçalho; alinhar textos dos rodapés com a prancha ou atualizar a prancha | modulos.tsx:77-83,166,221 |
| Cartão do perfil: avatar 60, nome em 2 linhas, "Operação de campo · Defesa Civil de Cataguases" | Avatar 44, fundo `primarySubtle`, subtítulo "Perfil · município" | Corrigir — avatar maior (hoje a linha tem 60 de altura, a prancha ~88) e subtítulo igual | modulos.tsx:187-198 |
| Busca com placeholder "Buscar módulo" | Placeholder "Buscar" (o rótulo de acessibilidade é "Buscar módulo") | Corrigir — texto do placeholder | modulos.tsx:174 |
| Agenda com tile laranja; Treinamento com tile marrom e capelo; Relatórios com tile cinza | Agenda `red`; Treinamento `orange` + `book-open` | Corrigir — Agenda `orange`, Treinamento `brown` + ícone capelo (não existe no Feather; usar `award` ou SVG) | modulos.tsx:46,56 |
| Relatórios técnicos sempre listado ao agente | Só aparece se o plano tem `reports_*` | Manter — `[MANTER · vale o app]` (permissão por plano) | modulos.tsx:128-130 |
| "Meu perfil" fica em Conta mesmo quando Perfil entra na barra | App remove o que já está na barra (dedupe) | Manter — melhor que a prancha | modulos.tsx:122,127 |
| "Minha assinatura · Plano, consumo e situação da conta" | Igual à prancha | `[MANTER · vale o app]` — com cobrança desativada (§6d) a tela deve mostrar só "Cobrança desativada". `assinatura.tsx` ainda tem "Recursos do plano" e "Conhecer planos" (fora deste grupo). Manter a linha? Trocar a descrição? | modulos.tsx:55; assinatura.tsx:119,264 |
| Selo vermelho "Revisão (QE) 5" dentro de Mais (prancha Comp-Notificacoes) | Avisos mostra a contagem como texto cinza (`value`), não como selo; Qualidade não mostra nada | Corrigir — selo vermelho nas linhas com pendência. Dado existe (`qe_fila`, `badgeCount`) | modulos.tsx:228 |
Regras conferidas: sem preço, sem 2FA, sem protocolo técnico.

---

### Inicio-agente ↔ `app/(panel)/dashboard.tsx`
Resumo: painel do agente com 4 cartões de métrica, cartão de sincronização, Coleta, Pendências, Agenda de hoje e Recentes. App tem a tela, com a anatomia dos cartões e vários blocos diferentes.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Ordem: título → 4 cartões → cartão Sincronizado → Coleta → Pendências → Agenda de hoje → Recentes | App: título → sincronização → "Seu turno" (cartões) → Alertas de risco → Coleta → Agenda/Recentes. A ordem vem do layout salvo (`buscarLayoutDashboard`) | Corrigir a ordem padrão (cartões antes da sincronização). Layout personalizável pelo admin: Manter o mecanismo — `[MANTER · vale o app]` | dashboard.tsx:216-316; utils/dashboardLayout.ts:40-46 |
| Barra do título: "+" (nova vistoria) e avatar de 2 letras ("AS") | Botão do guia, calendário com selo, avatar de 1 letra (`firstName[0]`) na cor `primary`. Sem "+" | Corrigir — "+" no lugar do guia; avatar com `iniciais()` (já existe em modulos.tsx). Agenda sai da barra (a prancha tem "Agenda de hoje · Ver tudo"). O guia (`DashboardGuide`, texto antigo com "badge amarelo") vira item de ajuda em Perfil/Suporte | dashboard.tsx:172-199,155; DashboardGuide.tsx |
| Subtítulo: só a data | "Data · organização · Agente/Conta profissional" (pode quebrar em 2 linhas) | Corrigir — só a data (o município já aparece no Perfil) | dashboard.tsx:171 |
| Cartão de métrica: ícone + nome colorido no topo (15/600), número 30 arredondado com unidade ("4 vistorias"), rodapé cinza, seta nos cartões que abrem algo (Para enviar, Devolvidas), raio 12, sem borda | `MetricCard`: número, rótulo cinza, detalhe colorido 12/600, borda 1 px, raio 10, sem ícone, sem toque | Corrigir — novo layout do cartão e toque em Para enviar (abre a fila) e Devolvidas (abre a vistoria) | components/ui/MetricCard.tsx:15-33; dashboard.tsx:241-246 |
| Texto do detalhe: "2 na agenda", "Envia ao conectar", endereço da devolvida, "Risco alto ou muito alto" | "Vistorias registradas", "Neste aparelho", "Pela qualidade", "Últimos 7 dias". Devolvidas some se a consulta falhar | Corrigir textos. "Devolvidas" com o endereço da mais recente: dado existe em `revisoes_qe` | dashboard.tsx:241-246 |
| Contraste do detalhe | Cor do detalhe usa `theme.warning` (#E0A800) sobre branco ≈ 2:1, texto de 12 px, abaixo de 4,5:1 | Corrigir — usar tokens de tinta (`warningInk`, `dangerInk`, `successInk`) | MetricCard.tsx:19 |
| Cartão "Sincronizado · 14:02 · 1 vistoria na fila" com link azul "Sincronizar" sempre visível | Linha "Tudo sincronizado / N vistorias para enviar"; só toca se houver pendência e internet. Não mostra horário. Sem link | Corrigir o formato (verbo "Sincronizar" visível). Horário da última sincronização: não há dado guardado → `[MANTER · vale o app]` (offline/sincronização) | dashboard.tsx:216-228 |
| Coleta: "Nova vistoria · Funciona sem sinal" + linha de **rascunho** ("Av. Astolfo Dutra, 845 · Rascunho · Deslizamento · barra 7/18") | Só "Nova vistoria" com pílula "Principal". Rascunhos ficam em `AsyncStorage` por chave `@draft_wizard_…` sem índice | `[MANTER · vale o app]` (offline) — mostrar rascunhos exige guardar um índice local (título, etapa, total). Não proponho mudar sozinho. A pílula "Principal" não existe na prancha: Corrigir (remover) | dashboard.tsx:258-273; wizard.tsx:212-236 |
| "Pendências": "R4 · Coletar ciência do morador · PROT-2026/0412" | Sem esse bloco. No lugar, "Alertas de risco recentes" (últimas R3/R4), em cartões com borda vermelha, 13/800 maiúsculas, `TouchableOpacity`, e mostra `R4` cru | `[MANTER · vale o app]` — "pendência de ciência" é dado/regra (a ciência é por vistoria, há `inspecoes/ciencia`). Estilo do widget atual: Corrigir (lista agrupada com `RiskBadge`/nome oficial) | components/dashboard/widgets.tsx:32-60,101-110 |
| Agenda de hoje: título à esquerda, "Ver tudo" à direita, linhas com hora grande ("15:30") e "tipo · atribuída por Fulano" | Grupo "Agenda de hoje" com tile de calendário vermelho, título + "hora · endereço", linha final "Abrir agenda" | Corrigir (hora em destaque, "Ver tudo" no cabeçalho). "Atribuída por" não vem de `AgendamentoLocal` → `[MANTER · vale o app]` se o dado existir | dashboard.tsx:279-292 |
| Recentes: RiskBadge, endereço, "bairro · ontem", **status** à direita (Enviada/Aprovada/Interditada), rodapé "Toque numa vistoria…" | RiskBadge, endereço, "Risco alto · há 1 dia", seta. Sem bairro, sem status | Corrigir — status à direita (Enviada/Aprovada/Interditada) se o dado existir (`status`, revisão QE). `[MANTER · vale o app]` se não existir. Nome oficial do risco: OK | dashboard.tsx:293-309 |
| Sem internet: cartões do dia | `metricsLoading` começa `true` e `fetchMetrics` só roda online; offline o "Hoje" fica "—" e "Semana" também. A fila local (`pendingSync`) funciona | `[MANTER · vale o app]` (offline) — o "Hoje" poderia contar vistorias locais. Hoje o aviso "Modo offline ativo" aparece mas os números ficam em "—" | dashboard.tsx:40,109,241-246 |
| Faixa de modo offline e de vínculo | Existem (`StateBanner` warning). Texto "Você pode criar vistorias normalmente" | Manter — a prancha não mostra, mas é regra de offline | dashboard.tsx:202-214 |

### Inicio-agente-escuro ↔ `dashboard.tsx` (tema escuro)
Resumo: mesma tela em #000 com cartões #1C1C1E.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Fundo #000, cartão #1C1C1E, separador #38383A, azul #5AAEFF | `tcDark` tem os mesmos valores (canvas, surface, border, primary) | Manter — sem diferença estrutural relevante (verificado em constants/tokens.ts:48-75) | constants/tokens.ts:48 |
| Nome dos cartões ("Hoje", "Para enviar"…) nas cores claras fixas (#0B5CD5, laranja, vermelho, roxo) sobre #1C1C1E: contraste ≈ 2,5–3:1 | Defeito **da prancha**. O app não deve copiar: usar os tokens de tinta do tema escuro (`primaryInk` #7DBDFF, `dangerInk` #FF8A80, `warningInk`, `successInk`) | Corrigir a prancha, não o app. Aviso ao coordenador | Inicio-agente-escuro.dc.html |
| Etiqueta "Principal" e `StateBanner` no escuro | `primarySubtle`/`primaryText` do tema; `StateBanner` usa o tema | Manter | dashboard.tsx:266 |
| Barra de abas: fundo `rgba(22,22,24,.92)` com linha clara 15% | `TabBar` usa `surface` com 94% + `border` | Manter. `[CELULAR]` ver o material translúcido (sem blur) | TabBar.tsx:57-60 |
| Tema escuro só no app, não em wizard/foto/mapa | `useFieldTheme` devolve sempre o claro — existe | Manter. A tela de Perfil precisa dizer isso (ver abaixo) | components/ui/useFieldTheme.ts |
Nota: o seletor de tema do app tem 7 opções (ver Perfil), o escuro da prancha é o `Colors.dark`.

---

### Inicio-supervisor ↔ `app/(panel)/supervisor/index.tsx`
Resumo: painel do supervisor com 4 cartões, cartão de Risco com segmentado e barras, "Para revisar" e "pedidos sem agente". Existe no app, com mais blocos.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| 4 cartões: Hoje (18, "4 a mais que ontem"), Em campo ("6 de 8", "2 agentes sem rota"), Fila do QE (5, "Mais antiga: 13:40"), R4 aberto (3, "Risco muito alto sem desfecho") | 6 cartões: Vistorias hoje, Em campo, Fila do QE, R3 e R4 (total do município, de sempre), Vistorias (total), Agentes ativos | Corrigir para 4. "R3 e R4 · Total do município" conta tudo desde sempre e não é "R4 aberto"; `[MANTER · vale o app]` — definir "aberto/sem desfecho" (regra de negócio, precisa de estado da vistoria). "Sem rota" não existe como dado → `[MANTER · vale o app]`. "Mais antiga" e "de 8" têm dado (`fila[].criado_em`, `agentesAtivos`); "a mais que ontem" exige 2ª consulta | supervisor/index.tsx:231-240 |
| Faixa vermelha "N vistorias R3 ou R4 … Ver mapa" não existe | Existe (e repete o cartão) | Corrigir — remover a faixa (a prancha não tem) ou `[MANTER · vale o app]` se for alerta de segurança | supervisor/index.tsx:214-223 |
| Barra do título: só avatar "ML" | Calendário com selo + ícone `user` (não é avatar) + guia do painel embaixo | Corrigir — avatar com iniciais; agenda sai da barra | supervisor/index.tsx:179-196 |
| Subtítulo "data · Cataguases" | "data · município · Supervisor · Conectado/Offline" | Corrigir — só data e município | supervisor/index.tsx:178 |
| Risco: um cartão com título "Risco" + total ("94 vistorias"), segmentado 2 opções (7/30 dias), 4 linhas com RiskBadge, nome oficial, **barra horizontal** colorida e número; nota "Vistorias concluídas no período, pelo risco final." | Título "Distribuição de risco", segmentado 3 opções (Hoje/7/30), linhas de lista sem barra, sem total, sem nota | Corrigir — barras, total e nota; 2 opções. Nomes e cores R1–R4 oficiais: OK | supervisor/index.tsx:242-259 |
| Para revisar: RiskBadge, endereço, "agente · tipo", **hora** à direita | RiskBadge, endereço, "agente · há 2 h", seta, linha "Abrir fila (N)". Sem tipo (a RPC não devolve) | Corrigir o formato (hora à direita). "Tipo" (ex.: Deslizamento) → `[MANTER · vale o app]` se faltar na RPC `qe_fila` | supervisor/index.tsx:261-279 |
| "2 pedidos sem agente · Toque para atribuir" (uma linha) | Grupo com cada pedido listado e rodapé "Agendamentos pendentes sincronizados neste aparelho" | Corrigir — uma linha com contagem. Origem é SQLite local → `[MANTER · vale o app]` (offline: só vê o que sincronizou) | supervisor/index.tsx:281-293 |
| Não existe na prancha: "Desempenho da equipe" (meta mensal fixa de 10) e "Registro de operações" | Presentes | Manter por ora. `[MANTER · vale o app]` — a meta de 10/mês está fixa no código (`META_MENSAL`) e é regra de negócio; os blocos são do layout personalizável | supervisor/index.tsx:159,297-337 |
| Margens: conteúdo a 16, título a 4 (`largeTitle.paddingHorizontal: 4`); o agente usa 20 | Alinhamento diferente entre agente e supervisor | Corrigir — padronizar (título a 20, como `LargeTitle`) | supervisor/index.tsx:354-357; dashboard.tsx:336 |

---

### Perfil ↔ `app/(panel)/perfil.tsx`
Resumo: tela com avatar central, 3 números, grupos Conta/Aparência/Notificações/Segurança/Suporte e Sair. Existe, mas com cabeçalho e cartão de perfil antigos.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Perfil" (34/41), sem seta, Mais ativa na barra | `AppHeader` com seta, título 20/700 e ícone de ajuda; nenhuma aba ativa para o agente | Corrigir — `LargeTitle`; ícone de ajuda sai (há linha "Suporte") ; ver ativa "Mais" em BottomNavBar | perfil.tsx:264-272 |
| Avatar redondo 84, nome 22/700 centralizado, "Agente · Defesa Civil de Cataguases" | Cartão horizontal: avatar quadrado arredondado 58 (raio 18), nome 19 com lápis, e-mail, selo do papel (verde/amarelo/vermelho por papel), ponto de status | Corrigir — layout da prancha. Selo colorido por papel e ponto de "conta ativa" saem. E-mail some do topo (vai para Dados pessoais) | perfil.tsx:285-360,619-643 |
| 3 números num cartão só com divisórias (Vistorias, Nota do QE, Não enviadas), 22/700 | 3 cartões separados com gap 10; "Nota do QE" some se não houver nota; só agente/supervisor | Corrigir (um cartão, divisórias). Esconder a nota sem dado: Manter | perfil.tsx:362-379,615-618 |
| Conta: **uma** linha "Dados pessoais — Nome, e-mail e WhatsApp" que abre folha grande (Cancelar/Salvar) com Nome, E-mail, WhatsApp e nota "O WhatsApp é usado só para entrar com código" | Nome editável direto no cartão (lápis); WhatsApp em linha com edição inline; sem e-mail editável; sem folha | Corrigir — folha "Dados pessoais" (nome e WhatsApp têm RPC: `update_my_display_name`, `update_my_phone`). E-mail editável: não há RPC → `[MANTER · vale o app]`. A frase "entrar com código" por WhatsApp: o app não usa o número para entrar → `[MANTER · vale o app]` (não prometer o que não existe; não é 2FA) | perfil.tsx:144-182,381-442 |
| Aparência: **Segmentado** Sistema/Claro/Escuro inline + nota "Wizard, fotos e mapa ficam sempre no claro" | Linha que abre folha com 7 temas (Sistema, Claro, Escuro, **Orca, Dracula, Nord, Gruvbox**), sem a nota | Corrigir para Segmentado de 3. Os 4 temas extras: `[MANTER · vale o app]` (produto) — não existem na prancha | perfil.tsx:45-57,444-453; context/ThemeContext.tsx:7 |
| Notificações: **Switch** "Avisos no celular" + "Devoluções do QE, agenda e sincronização." | Linha "Notificações do aplicativo": só pede permissão; depois de ativada fica desabilitada, sem como desligar | Corrigir parcial — Switch que abre as configurações do aparelho para desligar. `[CELULAR]` (permissão do sistema). Preferência salva no servidor: não existe campo → `[MANTER · vale o app]` | perfil.tsx:220-240,455-472 |
| Segurança e dados: "Alterar senha" e "Sincronização — Em dia / N na fila" (abre tela Offline) | "Senha — Enviar link de redefinição", **"Conta Google"** (vincular), **"Privacidade e LGPD"** (cartão expansível). Sem linha de Sincronização | Corrigir — acrescentar "Sincronização" (dado `naoEnviadas` já existe). Google e LGPD: Manter — `[MANTER · vale o app]` (função de conta e texto legal que a prancha não mostra) | perfil.tsx:474-509,531-545 |
| Suporte: linha com ícone azul | Grupo "Suporte → Ajuda e suporte / Fale com a equipe TCS" | Manter (equivalente) | perfil.tsx:511-519 |
| Sair da conta: linha vermelha; alerta "Sair da conta?" com mensagem **conforme houver vistorias não enviadas** ("Elas ficam neste aparelho até você entrar de novo") | Alerta fixo: "Você precisará entrar novamente…". Não avisa de vistorias locais pendentes | `[MANTER · vale o app]` (offline) — o que acontece com vistorias não sincronizadas ao sair? A prancha diz que ficam no aparelho; confirmar no `signOut`. Só então trocar o texto | perfil.tsx:213-218 |
| Rodapé "TCS 1.4.0 · Cataguases (MG)" | Não existe | Corrigir — versão do app via `expo-constants` (município vem do perfil) | perfil.tsx:547-549 |
| Cartão LGPD e edição inline usam `TouchableOpacity`, raio 12 e fontes fixas (12/11/14 px) fora da escala | Estilos antigos | Corrigir — escala tipográfica (`TextStyles`) | perfil.tsx:646-677 |
Regras: sem 2FA (a senha é por link de e-mail — OK), sem preço, sem CPF — OK.

---

### Comp-Notificacoes ↔ `avisos/index.tsx`, `NotificationService.ts`, `NotificationContext.tsx`, `TabBar.tsx`
Resumo: prancha-vitrine com 3 abas (Push, Comunicados, Toasts e selos). Só "Comunicados" é uma tela; "Push" e "Toasts/selos" são especificação de comportamento.

**Aba Comunicados ↔ `app/(panel)/avisos/index.tsx`**
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra: ⚡ (simula push, só protótipo) e ⋯ (menu: Marcar todos como lidos, Ajustes de notificação) | Sem ⋯. "Marcar todos como lidos" é uma linha de ação dentro do grupo | Corrigir — menu ⋯ (precisa do componente de menu, ver Comp-Sheets). Ajustes de notificação abre o Perfil. Ícone ⚡ é só do protótipo | avisos/index.tsx:485-502,599-601 |
| Subtítulo "N não lidos" / "Tudo lido" | "N não lidos" ou nome da organização | Manter | avisos/index.tsx:499-501 |
| Permissão de push: grupo com linha vermelha "Receba avisos no aparelho" + linha azul "Ativar notificações" | `StateBanner` azul com ação "Ativar" | Corrigir — grupo da prancha (mesma linguagem das listas). `[CELULAR]` prompt do sistema | avisos/index.tsx:518-526 |
| Um grupo "Comunicados · N" com ponto azul de não lido à esquerda, etiqueta de severidade (Emergência/Alerta/Informação em pílula), destino e hora na mesma linha, título 17 (600 se não lido), texto até 2 linhas | Segmentado Todos/Não lidos + grupos "Não lidos"/"Lidos", `IconTile` por severidade, ponto à direita, subtítulo "Severidade · destino · data" | Corrigir — linha com pílula de severidade e título em negrito quando não lido; remover o segmentado (não está na prancha) | avisos/index.tsx:574-604 |
| Detalhe: folha "Comunicado" (Cancelar/OK), pílula, título, "Destino: …", "Publicado 13/12 06:40 · expira em 14/12 06:40", texto | `Modal` centralizado com cartão, botão X, meta "Severidade · destino · data"; sem expiração | Corrigir — folha grande; incluir "expira em" (o dado `expira_em` já vem da RPC) | avisos/index.tsx:607-663 |
| Sem internet | Lê cache local e enfileira leituras (funciona offline) | Manter — funciona offline | avisos/index.tsx:161-218,397-400 |

**Aba Push ↔ `services/NotificationService.ts`**
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Canal "Alertas" com som e vibração **só** para falha de envio, missão urgente e vistoria R3/R4; o resto em canal padrão **silencioso** | Canal `default` já com importância MAX, vibração e som; `alertas` chama "Alertas Críticos"; `tokens` chama "Tokens de Acesso"; nome do canal padrão "TCS - Relatório de Risco" | Corrigir — canal padrão com importância média/sem vibração; renomear "Alertas" e "TCS". `[CELULAR]` testar som/vibração | NotificationService.ts:14-16 |
| Títulos sem emoji, frase normal: "Nova missão urgente", "Sincronização falhou", "Vistoria de alto risco salva", "Sincronização concluída", "Vistoria devolvida pelo QE", "Agendamento amanhã" | "Nova Missão URGENTE", "Sincronização Falhou", "Vistoria salva: Risco muito alto", "Sincronização Concluída", "Vistoria Salva", "Laudo Técnico Gerado", "Tentando Sincronizar", "Lembrete — TCS - Relatório de Risco" | Corrigir — maiúsculas/textos. "Tentando Sincronizar" e "Laudo Gerado" não existem na prancha: remover ou `[MANTER · vale o app]` | NotificationService.ts:111-130 |
| Corpo: "Rua Coronel Vieira, 120 · R4 Risco muito alto." e "PROT-2026/0411 · Av. …" (código TCS legível) | "endereço — Risco muito alto" (sem o código R4). Notificação de QE vem do servidor (título/corpo do inbox); não confirmei se leva o protocolo | Corrigir o corpo do alto risco ("R4 Risco muito alto"). Protocolo no corpo de devolução/aprovação: `[CELULAR]`/conferir texto do servidor | NotificationService.ts:111 |
| "Agendamento amanhã" | Existe `notificarLembrete` com texto livre | Manter — `[MANTER · vale o app]` regra de lembrete (quando dispara) | NotificationService.ts:132 |
| Cor da notificação #0B5CD5 | `app.json` tem `#2F7D6D` (verde) | Corrigir em `app.json` (item já listado em §8 como sem dono) | app.json:68 |

**Aba Toasts e selos**
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Toast dentro do app: desce do topo, não bloqueia, some em 3 s (Sincronização concluída, Devolvida pelo QE, Sem conexão, Falha no envio) | Não existe componente de toast. Com o app aberto o handler mostra o banner do sistema (`shouldShowBanner: true`) | Corrigir — criar `Toast`; com o app em primeiro plano, usar o toast em vez do banner do sistema. `[CELULAR]` animação, reduzir movimento, leitor de tela | NotificationService.ts:8-10 |
| Selo da aba Avisos = não lidos; "zera ao abrir" | Selo = contagem de não lidos, atualizada ao abrir cada comunicado | Manter — conferir "zera ao abrir": na prancha a contagem baixa um a um (igual ao app). Ajustar o texto da prancha | avisos/index.tsx:360-362,430-452 |
| Ícone do app = "Pendências do aparelho" (3) | `setBadgeCount` usa o mesmo número dos não lidos de Avisos | `[MANTER · vale o app]` — o que conta no ícone: avisos não lidos ou pendências (vistorias a enviar, devolvidas)? Define dado e regra | NotificationContext.tsx:104-111 |
| Selo "Revisão (QE) 5" em Mais; "selo vermelho só para contagem" | Mais sem selo; Qualidade sem selo dentro de Mais | Corrigir (ver Comp-Menu-mais) | modulos.tsx:228 |

---

### Comp-Sheets ↔ componentes `OptionSheet`, `ConfirmSheet`, `Alert.alert` (não é uma rota)
Resumo: vitrine de folha média (escolher), folha grande (formulário), alerta (confirmar), menu ⋯ e toast. O app tem 2 dos 5 tipos.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Folha média: barra de ferramentas com **Cancelar / título centralizado 17/600 / OK**, alça 36×5, raio superior 12, fundo agrupado, opções numa **lista inset** com 1 marca de seleção e subtítulo, nota de rodapé | `OptionSheet`: alça 52×5, título à esquerda 20/700, opções em cartões com borda, ícone em quadrado e círculo de seleção, raio 16, escolher já fecha (sem OK) | Corrigir — refazer o `OptionSheet` como lista inset com Cancelar/OK (a escolha só vale no OK). Usos: perfil (tema), relatórios, mapas, QE, resultado | components/ui/OptionSheet.tsx:41-120,125-150 |
| Folha grande de formulário ("Dados do imóvel": Cancelar/Salvar, campos em lista inset de 52 pt, campo bloqueado "Município vem da organização", Switch "Imóvel ocupado", nota) | Não existe componente | Corrigir — criar `FormSheet`. É a base de "Dados pessoais" no Perfil. Editar dados do imóvel numa vistoria local: `[MANTER · vale o app]` (offline: edição local antes de sincronizar) | — |
| Alerta para confirmar destrutivo (Cancelar em negrito, tocar fora fecha sem agir) | Mistura: `ConfirmSheet` (folha inferior com botões, 13 telas) e `Alert.alert` (~200 chamadas, incluindo "Excluir formulário", "Sair da conta") | Corrigir — padronizar em alerta nativo; `ConfirmSheet` só para escolhas com mais de 2 ações. Exemplo na prancha: "Excluir vistoria local?" ↔ `inspecoes/index.tsx:603` (usa `ConfirmSheet`) | components/ui/ConfirmSheet.tsx; inspecoes/index.tsx:603-608 |
| Menu ⋯ (popover) com Continuar vistoria, Modelo do relatório, Editar dados, Copiar protocolo, Excluir | Não existe componente | Corrigir — criar `ActionMenu` (iOS: `ActionSheetIOS`/menu nativo). `[CELULAR]` háptico e posição | — |
| Linha de rascunho: "Não sincronizada · etapa 7 de 9" e menu ⋯ na linha | Lista de vistorias locais existe em `inspecoes/index.tsx` (outro grupo) | Fora do grupo; só registro. "Copiar protocolo" copia o **código TCS** (PROT-2026/0411), nunca id técnico | — |
| Toast "Gerando PDF" / "Protocolo copiado" | Sem toast | Corrigir (ver Notificações) | — |
Regras: textos de apagar dizem "não podem ser recuperados" e o número de fotos — bom; conferir que o app diz o mesmo.

---

### 2.3 Vistoria completa (formulário ao Termo)

### Vistorias ↔ app/(panel)/inspecoes/index.tsx
Lista agrupada por dia, busca, segmentado, folha de filtros. Tela existe; estrutura parecida, conteúdo e regras diferentes.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Vistorias" + subtítulo "Sincronizado às 13:42 · 1 na fila"; botões filtro e "+" no topo | Título grande OK; subtítulo "N registros na operação"; só "+" no topo, filtro dentro da busca; mostra "Voltar" extra quando não é aba | Corrigir o subtítulo para estado de sincronização — mas mostrar "na fila" é [MANTER · vale o app] (fila offline). Filtro dentro da caixa de busca: Manter (acessível, 44 pt) | app/(panel)/inspecoes/index.tsx:432-460, 517-526 |
| Segmentado "A fazer · 3 / Enviadas · 4 / Todas" (por situação) | "Todas / Pendentes / R3 e R4 (/ Arquivadas só owner)"; sem contagens | [MANTER · vale o app] — conceito diferente (situação do trabalho x risco/sync); "A fazer" depende de rascunho e devolução, que a lista não conhece | app/(panel)/inspecoes/index.tsx:528-538 |
| Linha: selo R4 + endereço (headline) + hora; bairro · tipo; etiqueta de situação + protocolo mono (PROT-2026/0412) | Selo R + "Risco muito alto 82 pts" + endereço + município + metadados (agente · data · "Protocolo: …") + selo Sincronizada/Pendente. Sem hora na 1ª linha, sem tipo de formulário | Corrigir — enxugar a linha (tirar pontos e agente da lista, pôr protocolo em fonte mono, hora à direita). Protocolo: nunca id; `InspectionMetadata` mostra "Protocolo pendente de sincronização" quando não há código oficial — Manter | app/(panel)/inspecoes/index.tsx:103-152; components/InspectionMetadata.tsx:21 |
| Linha "Rascunho" com barra "Etapa 7 de 9 · 78%" e botão Continuar | Não existe: rascunho do wizard vai só para AsyncStorage e aparece como Alert ao reabrir o formulário | [MANTER · vale o app] — rascunho/lista offline; não propor mudar | app/(panel)/inspecoes/wizard.tsx:220-254 |
| Linha "Devolvida" (revisão de qualidade) com nome do revisor, parecer e "Corrigir agora" | Não existe na lista; devolução só aparece em resultado.tsx | [MANTER · vale o app] — dado de QE e o reenvio "ainda não está disponível" (resultado.tsx:1266) | app/(panel)/inspecoes/index.tsx (ausente) |
| Menu de contexto "…" por linha (Abrir, Continuar coleta, Copiar protocolo, Compartilhar, Excluir rascunho) e folha de filtros com risco em marcação + "Ordenar por" | Toque abre a vistoria; lixeira só nas pendentes; folha de filtros única (OptionSheet) com risco único + ordem; exclusão via ConfirmSheet | Manter a exclusão (ConfirmSheet) e a regra de descarte (`canDiscardUnsynchronizedInspection`); menu "…" e copiar protocolo: Corrigir só se o Pedro quiser — [MANTER · vale o app] por envolver permissão (owner arquivar) | app/(panel)/inspecoes/index.tsx:129-141, 573-610 |
| Rodapé "3 vistorias · toque em … para mais ações"; estado vazio "Nada com esses filtros" + "Mostrar todas" | Vazio: "Nenhum resultado" + "Limpar filtros" (equivalente); sem rodapé | Manter (equivalente) | app/(panel)/inspecoes/index.tsx:551-569 |

### Vistoria-Selecao ↔ app/(panel)/inspecoes/selecao-formulario.tsx
Passo 2 de 3: escolha do modelo. Tela existe e é muito próxima.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho "‹ Local / Tipo de vistoria / endereço" + X | Seta sem rótulo; subtítulo "Nova vistoria" (não mostra o endereço); sem X | Corrigir (rótulo "Local", endereço no subtítulo, X). Sair/descartar dados é [MANTER · vale o app]? Não — só UI; X pode reutilizar `voltar` | app/(panel)/inspecoes/selecao-formulario.tsx:343-348 |
| Aviso "Disponível offline. Os modelos técnicos do TCS continuam acessíveis sem conexão." (cinza, neutro) | StateBanner azul "Disponível também offline" | Corrigir (texto e tom neutro). Funcionamento offline em si: Manter | app/(panel)/inspecoes/selecao-formulario.tsx:353-359 |
| Cabeçalho de seção "MODELOS TÉCNICOS TCS · 7" (contagem, sem subtítulo) | Título + subtítulo "Selecione o modelo…" | Corrigir (pôr contagem; contagem muda com ativo/inativo da administração e com modelos da equipe) | app/(panel)/inspecoes/selecao-formulario.tsx:361-364 |
| Linhas com ícone colorido 30 pt, título, 2 linhas de descrição; seleção sem rádio visível; lista rola dentro da folha | Ícone 44 pt, marcador circular de rádio à direita, fundo azul-claro na linha marcada; lista inteira rola com a página | Manter o rádio (acessibilidade `role=radio`); ícones: só 4 têm cor própria, 3 usam o padrão — Corrigir cores por modelo é opcional | app/(panel)/inspecoes/selecao-formulario.tsx:131-163, 366-382 |
| Rodapé: dica "Escolha um modelo para continuar" + um botão "Iniciar avaliação" (cinza até escolher) | Dois botões: "Voltar" (ghost) + "Iniciar avaliação" com seta; sem dica | Corrigir (um botão; voltar fica no cabeçalho) | app/(panel)/inspecoes/selecao-formulario.tsx:419-429 |
| Sem aviso de assinatura/plano | `BLOQUEIO_POR_ASSINATURA = false` (cobrança desativada) | Manter — correto com a regra de cobrança desativada | app/(panel)/inspecoes/selecao-formulario.tsx:128, 320 |

### Vistoria-Dados-iniciais ↔ app/(panel)/inspecoes/dados-iniciais.tsx
Passo 1 de 3: local e identificação. Tela existe.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Mapa com ponto azul e etiqueta "GPS 13:38" no alto do grupo | Sem mapa; linha "Posição do aparelho" com ícone | [MANTER · vale o app]/[CELULAR] — mapa depende de biblioteca e de tiles (offline); não propor sem decisão | app/(panel)/inspecoes/dados-iniciais.tsx:270-279 |
| Lista: Latitude, Longitude, Precisão (selo verde "±6 m") e linha-link "Atualizar localização" com nota abaixo | Latitude/Longitude só depois do GPS; botão secundário largo "Atualizar localização"; precisão em banner verde/amarelo | Corrigir (selo de precisão e linha-link dentro do grupo). Limite 20 m do aviso: Manter (regra) | app/(panel)/inspecoes/dados-iniciais.tsx:277-296 |
| Grupo "Endereço" tipo Ajustes: rótulo à esquerda, valor à direita, "Obrigatório" em vermelho, CEP com "Buscar" como texto | Campos empilhados `FormField` com rótulo em cima; CEP + botão "Buscar" secundário; Número e Bairro lado a lado | Corrigir (linhas inline) — consultar CEP usa internet (ViaCEP): Manter o comportamento | app/(panel)/inspecoes/dados-iniciais.tsx:302-381 |
| Município com ajuda "detectado pelo GPS / pelo CEP / manual" | Igual, e aviso se diferir do município do perfil | Manter (regra de escopo do município) | app/(panel)/inspecoes/dados-iniciais.tsx:360-381 |
| Solicitante: "Nome — Obrigatório; Aparece no documento… não informe documentos pessoais" | Igual em substância; exige nome válido | Manter (também mantém CPF fora desta etapa) | app/(panel)/inspecoes/dados-iniciais.tsx:383-395, 228 |
| Rodapé: só "Escolher formulário"; X no cabeçalho com folha "Sair da vistoria? Os dados desta etapa serão descartados" ; contagem "N para continuar" | Rodapé "Cancelar" + "Escolher formulário"; validação por Alert; sem folha de saída | Corrigir (X + folha de confirmação; erros inline). | app/(panel)/inspecoes/dados-iniciais.tsx:399-409, 218-232 |

### Wizard ↔ app/(panel)/inspecoes/wizard.tsx (+ referência, câmera, rascunho)
Pergunta com imagem de referência e opções com miniatura. Tela existe.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho: X à esquerda, título do formulário, endereço, ícone verde "salvo" à direita; barra única + "Pergunta 3 de 18 · Terreno" | Seta voltar, título = formulário, subtítulo "Coleta de campo"; barra e "Pergunta N de M · elemento…" dentro da rolagem; grupo/fase como etiqueta separada | Corrigir (X + endereço + barra fixa). Ícone "salvo"/rascunho automático: [MANTER · vale o app] (rascunho local no AsyncStorage) | app/(panel)/inspecoes/wizard.tsx:890-911, 915-920, 220-226 |
| Imagem de referência com lupa sobreposta (toque amplia) | Cartão com legenda "Imagem de referência · X" + botão "Ampliar"; ampliação em folha com zoom por toque e Anterior/Próxima | Corrigir a lupa; folha: "Referência" com botão "Escolher" (design) — Manter Anterior/Próxima; folha em Modal próprio vs folha padrão: [CELULAR] (zoom/arraste) | app/(panel)/inspecoes/wizard.tsx:935-953, 1140-1181 |
| Opções em lista: miniatura 32 pt + título + descrição, separador, sem cartões | Grade de cartões com imagem em cima (`layout cards`) ou lista (`lista`/só texto); marca de seleção no canto | Corrigir (usar lista com miniatura à esquerda para perguntas com imagem) | app/(panel)/inspecoes/wizard.tsx:956-995, 389-390 |
| Rodapé: botão quadrado "‹" + "Próxima" (cinza até responder); no fim "Ver resultado" | "Voltar" texto + "Próxima →"; em cima, faixa "Risco atual · Risco muito alto · 82 pontos" em tempo real | Corrigir botões. Faixa de risco ao vivo: o design NÃO mostra — [MANTER · vale o app] se mantém (evita induzir o agente) | app/(panel)/inspecoes/wizard.tsx:1095-1138 |
| Bloco "Evidências desta pergunta: Fotos / Localização ±4 m" | Pergunta tipo `foto` com `InspectionPhotoGallery`; sem bloco de localização | [MANTER · vale o app] — dado/regra de evidência por pergunta; câmera: [CELULAR] | app/(panel)/inspecoes/wizard.tsx:1066-1082 |
| Folha "Sair da coleta? As respostas ficam salvas como rascunho" | Seta volta direto (no passo 0 volta à seleção); ao reabrir: Alert "Rascunho encontrado" | [MANTER · vale o app] — rascunho; texto do Alert pode ficar | app/(panel)/inspecoes/wizard.tsx:893, 238-254 |

### Vistoria-Foto ↔ app/(panel)/inspecoes/foto.tsx (+ components/InspectionPhotoGallery.tsx)
Passo 3 de 3 com visor de câmera dentro do app. No app não há visor.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Visor ao vivo com grade, selo "GPS ±4 m", carimbo (coordenadas, data/hora, PROT-…), obturador e "Galeria" | Sem visor: Alert "Adicionar Foto → Câmera/Galeria", câmera do sistema (`ImagePicker.launchCameraAsync`) e carimbo gravado depois | [MANTER · vale o app] + [CELULAR] — câmera própria x do sistema; carimbo é regra de evidência | app/(panel)/inspecoes/foto.tsx:472-478; services/georeferencedPhotoService.ts:284, 319 |
| Cabeçalho "‹ Formulário / Evidências / PROT-…" + X; barra "Etapa 3 de 3 · Formulário" + "2 de 3 fotos" | Seta; subtítulo "PROT · N disponíveis · N pendentes"; ação câmera no cabeçalho; sem barra de etapa | Corrigir (barra de etapa, contagem "2 de 3"). Protocolo: OK, vem de `getVistoriaById().protocolo` (se vazio, some — não cai para id) | app/(panel)/inspecoes/foto.tsx:482-492 |
| Grade de 3 miniaturas (ponto verde/amarelo/vermelho de situação, hora) + slot tracejado "+ Foto 3"; legenda de pontos | Cartões grandes (210 pt) em coluna, com Substituir/Remover; legenda com 3 ícones "Sincronizado / Local / Erro" | Corrigir (grade 3 colunas; ação por folha — "Substituir foto / Remover da vistoria / Tentar enviar de novo") | components/InspectionPhotoGallery.tsx:88-110; app/(panel)/inspecoes/foto.tsx:529-558 |
| Dica "Sem sinal, as fotos ficam protegidas neste aparelho até a próxima sincronização" | StateBanner "Captura offline" (offline) ou "Registro técnico" (online) | Manter (equivale); fila offline é [MANTER · vale o app] | app/(panel)/inspecoes/foto.tsx:511-523 |
| Rodapé "Salvar 2 evidências" (cinza até alterar); folha "Sair da vistoria?" | Rodapé aparece só com fotos/alteração; mesmo rótulo; sem folha de saída | Manter rótulo; folha: [MANTER · vale o app] (rascunho) | app/(panel)/inspecoes/foto.tsx:561-574 |
| Limite 3 fotos | `MAX_INSPECTION_PHOTOS = 3` | Manter | utils/inspectionPhotos.ts:2 |

### Vistoria-Risco ↔ (sem tela dedicada) app/(panel)/inspecoes/wizard.tsx:finalizar → app/(panel)/inspecoes/resultado.tsx
Prancha "Classificação de risco" (passo 3 de 3, antes de salvar) com escala R1–R4 e "Confirmar e coletar ciência". O app não tem essa tela: "Ver resultado" salva e vai direto ao resultado.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Passo próprio: selo R4, "Calculado pelo formulário", 18 respostas, faixa de 75 pts ou mais, 82 pontos, barra 0/25/50/75 | Não existe; resultado mostra selo, nome e "N pontos" | [MANTER · vale o app] — é um passo novo de fluxo; o app salva ao tocar "Ver resultado" | app/(panel)/inspecoes/wizard.tsx:1130, 846 |
| Pontuação 0–100 com faixas 0–24 / 25–49 / 50–74 / 75+ | App calcula 0–10 (R1 ≤2,0; R2 ≤3,9; R3 ≤6,9; R4 ≤10) e usa faixas proporcionais 2,4/4,9/7,4 em modelos personalizados | [MANTER · vale o app] — escala do cálculo; o design não pode mostrar "82 pts" se o dado é 0–10. Não alterar regra | utils/riscoUtils.ts:20-38, 97-100 |
| Escala de risco: 4 cartões R1–R4 com descrição, faixa e "Conduta indicada" ao tocar; R4 "Calculado" | Não existe; só o cartão de conduta da árvore (`condutaCard`) | [MANTER · vale o app] — textos de conduta são conteúdo técnico; só existem para a metodologia da árvore (`apresentacao.conduta`) | app/(panel)/inspecoes/resultado.tsx:1284-1292 |
| Botão "Confirmar e coletar ciência"; aviso "Termo de interdição" na conduta R3/R4 | Rodapé do resultado "Concluir e voltar ao painel" | [MANTER · vale o app] — ordem do fluxo (ver Resultado) | app/(panel)/inspecoes/resultado.tsx:1396-1403 |

### Resultado ↔ app/(panel)/inspecoes/resultado.tsx
Pós-salvamento. Tela existe, bem diferente na ordem.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho "‹ Vistorias · PROT-2026/0412 · tipo · data" + compartilhar + "…" | "Resultado da vistoria" + subtítulo protocolo (nunca id; se não há código: "Protocolo pendente de sincronização"); seta sem rótulo; sem ações | Corrigir (protocolo como título). Compartilhar/"…": Corrigir só com decisão de quais ações | app/(panel)/inspecoes/resultado.tsx:1186-1191; utils/protocoloDisplay.ts:6-14 |
| Selo R4 56 pt + "Risco muito alto" + "Pontuação 82 · Deslizamento" + barra 4 faixas com marcador | Selo 56 pt + nome + "N pontos"; depois "Coleta concluída" + endereço + agente/data | Corrigir (sem barra de faixas); barra 0–100 conflita com escala 0–10 — [MANTER · vale o app] | app/(panel)/inspecoes/resultado.tsx:1195-1223 |
| "Endereço" (grupo com ícone vermelho) e "Coordenadas" (mono, ±4 m, copiar) | Endereço dentro do cartão do resumo; sem coordenadas no resultado (estão no detalhe) | Corrigir (grupo Endereço); coordenada com copiar: dado existe (`latitude/longitude`) | app/(panel)/inspecoes/resultado.tsx:1215-1217 |
| "Fatores determinantes" (3 itens com +24, +22, +18) | Não existe | [MANTER · vale o app] — dado existe em `calculoRisco.itens[].pesoRisco` (`riscoUtils.ts:61-71`) mas na escala 0–10; não existe ranking pronto | utils/riscoUtils.ts:61-71 |
| "Andamento": Salva no aparelho 13:40 / Enviada ao painel (selo "Pendente") | "Situação da vistoria": Coleta salva / Sincronização e fotos / Revisão de qualidade / Ciência do morador, com mensagens de mídia e QE | Manter o conteúdo (mais completo; sincronização e QE independentes) — ajustar visual: [MANTER · vale o app] por envolver fila offline | app/(panel)/inspecoes/resultado.tsx:1226-1282 |
| CTA fixa "Assinar e coletar ciência" (azul; escuro: azul claro) | Rodapé "Concluir e voltar ao painel"; ciência fica em "Documentos", exige documento gerado antes | [MANTER · vale o app] — ciência exige versão do documento (regra de negócio) | app/(panel)/inspecoes/resultado.tsx:1314-1324, 1396-1403 |
| Termo de interdição não aparece no resultado | Linha "Termo de interdição — Documento oficial" para R3/R4, abre modal | Ver Termo-Interdicao | app/(panel)/inspecoes/resultado.tsx:1326-1334 |

### Resultado-escuro ↔ app/(panel)/inspecoes/resultado.tsx (tema escuro)
Mesma estrutura; fundo preto, cartões #1C1C1E, CTA azul claro com texto escuro.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cores só por token escuro; barra de faixas com versões escuras (verde/âmbar/laranja apagados, vermelho cheio) | Tudo por `theme.*`/`tcRisk` (`risco{N}Light`, `.dark.subtle/ink`); sem barra | Manter — usa tokens; tema escuro do app vem de `ThemeContext`. Conferir contraste do selo R2 (texto escuro sobre amarelo): [CELULAR] | app/(panel)/inspecoes/resultado.tsx:1195-1223; constants/tokens.ts:74-90 |
| Botão primário claro | `Button` primário (`theme.onPrimary`) | Manter | app/(panel)/inspecoes/resultado.tsx:1397-1403 |

### Vistoria-Ciencia ↔ app/(panel)/inspecoes/ciencia.tsx
Ciência do morador. Tela existe e é a que mais bate com o design.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho "‹ Voltar / Ciência do morador / Laudo técnico · versão 1" + X; barra "Última etapa · Ciência" | "Ciência eletrônica" + "Versão N · Laudo técnico"; sem X nem barra | Corrigir (título "Ciência do morador", barra). X: sair com dados digitados — [MANTER · vale o app]? só UI | app/(panel)/inspecoes/ciencia.tsx:356-361 |
| Aviso amarelo "Registro offline. A ciência fica salva neste aparelho. O protocolo definitivo sai após a sincronização." NO TOPO | Mesmo aviso, mas no fim da tela, antes do botão | Corrigir (subir ao topo). Conteúdo offline: Manter | app/(panel)/inspecoes/ciencia.tsx:612-617 |
| "Documento apresentado": linha com protocolo mono (PROT-…) e data; "Integridade SHA-256 7f3a…e21b" + "Verificar" (selo "Confirmada") | Grupo com linha do documento + "Verificar integridade desta versão" (Alert com o resultado); sem hash visível, sem selo | Corrigir (mostrar hash curto e selo) — hash é dado do documento preservado | app/(panel)/inspecoes/ciencia.tsx:379-412, 276-280 |
| Segmentado "Ciente / Recusa / Impossibilidade" | `Segmented` com os mesmos três | Sem diferença estrutural relevante (verificado em ciencia.tsx:521-532) | app/(panel)/inspecoes/ciencia.tsx:77-81, 521 |
| "Destinatário": Nome (Obrigatório) e Relação (grupo tipo Ajustes) | Dois `FormField` com rótulo em cima | Corrigir (linhas inline) | app/(panel)/inspecoes/ciencia.tsx:536-563 |
| Declaração com nota "não substitui assinatura digital qualificada"; "Li e aceito"; assinatura abre em tela cheia | Declaração + interruptor "Confirmo…"; `SignaturePad` inline no meio da rolagem (desativa a rolagem ao desenhar) | Corrigir a nota. Assinatura em tela cheia: [CELULAR] (gesto, rotação); some a barra de abas — já some | app/(panel)/inspecoes/ciencia.tsx:566-584 |
| "Sem o morador no local? Enviar link para ciência" (e testemunha) | Botão "Enviar link para ciência" logo abaixo do documento (só online); testemunha em interruptor | Manter a regra (link só online, expira 72 h, ciencia.tsx:310). Posição: Corrigir | app/(panel)/inspecoes/ciencia.tsx:413-424, 598-610 |
| Botão fixo "Registrar resultado" | Botão dentro da rolagem, no fim | Corrigir (rodapé fixo) | app/(panel)/inspecoes/ciencia.tsx:618 |

### Vistoria-Laudo ↔ app/(panel)/inspecoes/laudo.tsx
Laudo em "folha" de papel. Existe, mas o app é lista de grupos, não pré-visualização.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho "‹ Vistoria / Laudo técnico / PROT-2026/0405" + compartilhar | "Laudo técnico / Relatório oficial da vistoria"; ação de download no topo; protocolo NÃO aparece na tela | Corrigir — pôr o protocolo (código TCS) no subtítulo; hoje só vai para o PDF (laudo.tsx:257, 346) | app/(panel)/inspecoes/laudo.tsx:421-430 |
| Aviso "Laudo já gerado · 12/12/2026 09:46 · neste aparelho" | StateBanner verde equivalente | Manter | app/(panel)/inspecoes/laudo.tsx:443-448 |
| Cartão-papel: órgão, "Laudo técnico de vistoria", protocolo mono, selo R3 + pontos, tabela Identificação (rótulo cinza + valor), "Itens vistoriados · 6" com +14 por item | Cartão de nível (selo 56 + "NÍVEL DE RISCO" + pts) + grupos Identificação (com ícones) + "Itens vistoriados" com respostas e observação do agente; sem peso por item | Corrigir o visual para "papel"; peso por item: [MANTER · vale o app] (dado na escala 0–10) | app/(panel)/inspecoes/laudo.tsx:432-440, 451-526 |
| CTA "Coletar ciência do morador" (azul) | Botões "Gerar termo de interdição" (vermelho, R3/R4) e "Gerar relatório de vistoria"; nenhum leva à ciência | [MANTER · vale o app] — onde começa a ciência; o design põe a ciência como ação principal do laudo | app/(panel)/inspecoes/laudo.tsx:527-548 |
| Termo de interdição não aparece no laudo | Botão e modal de Termo (cópia 2 de 3) | Ver Termo-Interdicao | app/(panel)/inspecoes/laudo.tsx:308-386, 551- |

### Vistoria-Relatorio ↔ app/(panel)/inspecoes/relatorio.tsx
Relatório técnico editável. Existe e é o mais parecido em estrutura.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| "‹ Vistoria / Relatório técnico / PROT-…" + compartilhar | "Relatório técnico" + "PROT · Risco alto" (usa `protocolDisplay`); sem ação no topo | Manter o subtítulo (protocolo legível); compartilhar no topo: Corrigir | app/(panel)/inspecoes/relatorio.tsx:648-652 |
| Selo R3 + "Risco alto" + "16 perguntas · 3 elementos avaliados" + 58 pontos | Cartão "hero" com logo, risco e dados | Manter; pontuação 0–100 x 0–10: [MANTER · vale o app] | app/(panel)/inspecoes/relatorio.tsx:657- |
| "PROTOCOLO OFICIAL": Órgão "TCS · Cataguases", Código "20261212 · 7F3A" | "Protocolo oficial" com Órgão e Código (quando o protocolo é lido); senão "Protocolo" com mensagem de pendência | Sem diferença estrutural relevante (verificado em relatorio.tsx:682-689) | app/(panel)/inspecoes/relatorio.tsx:682-689 |
| "DADOS DA VISTORIA" com Solicitante, Data e hora, Formulário | Mesmos campos (Endereço, Município, Solicitante, Data/Hora, Agente, Formulário) | Sem diferença estrutural relevante (verificado em relatorio.tsx:691-697) | app/(panel)/inspecoes/relatorio.tsx:691-697 |
| Itens por grupo com "peso 1,5" e selo "+14" | Grupos "Grupo · Peso N" | Manter (peso vem do formulário) | app/(panel)/inspecoes/relatorio.tsx:701-735 |
| Um botão "Baixar PDF da vistoria" fixo | Quatro botões no fim da rolagem: "Gerar documento de intervenção" (termo, R3/R4), "Baixar PDF Vistoria", Imprimir, Compartilhar; seções "Conteúdo editável" e "Assinatura" | Corrigir: rótulo "Gerar documento de intervenção" deveria ser "Termo de interdição" (nome oficial) e CTA fixo único; editar/assinar: Manter | app/(panel)/inspecoes/relatorio.tsx:737-850 |

### Vistoria-Detalhe ↔ app/(panel)/inspecoes/[id].tsx
Detalhe com abas Resumo/Histórico. Existe, sem abas.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| "‹ Vistorias / PROT-2026/0405" + "…" | Título `vistoria.protocolo || 'Vistoria'` (nunca id) + subtítulo de status; ação "Abrir laudo" | Manter protocolo; ação "…" Corrigir só com decisão de quais ações | app/(panel)/inspecoes/[id].tsx:275-290 |
| Cartão: selo R3 56 pt, "Risco alto", endereço, etiquetas "Concluída" e "Inundação", 58 pontos | Cartão com selo 44 pt, "Nível de risco" + nome, "N pts" | Corrigir (selo 56 + etiquetas) | app/(panel)/inspecoes/[id].tsx:296-314 |
| Segmentado "Resumo / Histórico" (histórico de eventos: envio, revisão, ciência, correções) | Sem abas; "Ciência eletrônica por versão" em grupo | [MANTER · vale o app] — histórico unificado depende de dados de auditoria/QE | app/(panel)/inspecoes/[id].tsx:347-378 |
| "SITUAÇÃO": Envio ao painel / Revisão de qualidade (nota 9/10, revisor) / Ciência do morador (CIE-2026/0188) | Só banner "Sincronização pendente" quando aplicável; sem QE | Corrigir/[MANTER · vale o app] — QE já existe em resultado.tsx; não duplicar sem decisão | app/(panel)/inspecoes/[id].tsx:380-386 |
| Fotos: 3 miniaturas com hora + "Ver tudo" + "Com carimbo de GPS e hora" | Faixa horizontal de miniaturas, sem hora nem "Ver tudo" | Corrigir (hora, ver tudo) | app/(panel)/inspecoes/[id].tsx:322-343 |
| Dados da vistoria (inclui GPS −21,39…, ±5 m) e "Documentos e evidências" | Dados (Endereço, Município, Responsável, Agente, Data) — sem GPS nem Formulário; documentos: Laudo, Resultado/revisão/ciência, Relatório, Fotos, Traçar rota (com ícones coloridos) | Corrigir (linhas de GPS e Formulário); CTA "Traçar rota até o local" fixo (hoje é linha de grupo, só com coordenada válida) | app/(panel)/inspecoes/[id].tsx:316-325, 387-420 |
| Rótulo humano da ciência | Linha usa `document.documentType` cru ("report", "technical_report", "interdiction_term") como título | Corrigir — bug de apresentação; usar os nomes de `DOCUMENT_LABELS` (ciencia.tsx:89-93) | app/(panel)/inspecoes/[id].tsx:366 |

### Termo-Interdicao ↔ modal em app/(panel)/inspecoes/resultado.tsx:1441-1571 (cópias em app/(panel)/inspecoes/laudo.tsx:551-640 e app/(panel)/inspecoes/relatorio.tsx:860-986)
No app é um Modal de formulário; o design é tela cheia "Termo de interdição" (passo antes de assinar). Não há rota própria; as três cópias duplicam o formulário.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Tela cheia com "‹ Resultado / Termo de interdição / PROT-…" | Modal deslizante com ícone de alerta, título "Termo de Interdição", "Preencher os dados do notificado" e X; sem protocolo | Corrigir (tela própria; protocolo no subtítulo). Três cópias: unificar é refactor — Corrigir | app/(panel)/inspecoes/resultado.tsx:1441-1463 |
| Faixa vermelha "R4 · Interdição total. Rua …, 120 · Centro" | Sem faixa; botão aparece para R3 **e** R4 ("Documento oficial — Risco alto/alto") | [MANTER · vale o app] — o design fala em "Interdição total" só com R4; app emite para R3 também (`isAltoRisco`) e o PDF não diferencia | app/(panel)/inspecoes/resultado.tsx:1050, 1326-1334; laudo.tsx:527; relatorio.tsx:806 |
| Grupo "NOTIFICADO": Nome, Telefone (inline) + nota "Nenhum CPF é pedido nem gravado" | Campos empilhados: Nome do Notificado*, (CPF), Rua + Nº, Complemento + Bairro, Cidade + Telefone | Corrigir (linhas inline; Telefone junto do nome). Complemento não está no design — Manter (existe no PDF) | app/(panel)/inspecoes/resultado.tsx:1466-1554 |
| Grupo "IMÓVEL": Rua, Número, Bairro, Cidade (MG) | Rua, Nº, Complemento, Bairro, Cidade (texto livre) | Corrigir (rótulos "Cidade (MG)" etc. só com dado UF) | app/(panel)/inspecoes/resultado.tsx:1492-1542 |
| "O QUE VAI NO PDF": Notificado, Endereço, Telefone, Risco e interdição, Assinatura do agente; "Modelo 'Termo de interdição' · versão 3. Termos já gerados não mudam." | Não existe | Corrigir só o texto; número de versão do modelo vem de `document_term_settings.version` — [MANTER · vale o app] se mostrar | supabase/migrations/20261213130000_document_term_settings.sql:48-58 |
| CTA "Gerar termo e colher assinatura" | Modal: "Cancelar" + "Gerar Termo" (vermelho, perigo) → abre outro modal "Assinatura do agente" | Corrigir (rótulo e cor primária azul, fluxo igual); assinatura do agente: Manter (exige ser o autor, resultado.tsx:826-832) | app/(panel)/inspecoes/resultado.tsx:1558-1567, 1573-1625 |
| Modelo desativado pela administração | Linha some quando `terms.interdiction_term.enabled` é falso; laudo mostra "Modelo desativado" para o relatório | Manter | app/(panel)/inspecoes/resultado.tsx:1326; utils/documentTerms.ts:40 |

### Termo-Interdicao-CPF ↔ mesmo modal, com `requireCpf` ligado
O design acrescenta a linha "CPF" no grupo Notificado e a nota "CPF obrigatório… a equipe TCS ligou 'Exigir CPF' no modelo do termo".
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| CPF aparece só se "Exigir CPF" estiver ligado, entre Nome e Telefone, formato 123.456.789-09 | `exigirCpf = terms.interdiction_term.requireCpf`; `FormField` "CPF*" só nesse caso, máscara 000.000.000-00, entre Nome e Rua | Manter a lógica (condicional). Corrigir posição/visual | app/(panel)/inspecoes/resultado.tsx:281, 1476-1488; laudo.tsx:115; relatorio.tsx:258, 892 |
| Obrigatório + confere dígitos antes de gerar | `erroDoCpf`: vazio → "Campo obrigatório"; dígitos errados → "CPF inválido" (11 dígitos, sequência repetida recusada); só barra a geração quando exigido | Manter (regra correta) | utils/documentTerms.ts:89-93; utils/cpf.ts:1-12; app/(panel)/inspecoes/resultado.tsx:779-781, 823-826 |
| Nota "CPF obrigatório: o app confere os dígitos…" | Sem nota; só o erro no campo | Corrigir (nota explicativa) | app/(panel)/inspecoes/resultado.tsx:1476-1488 |
| Sem CPF: "Nenhum CPF é pedido nem gravado" | Desligado: campo oculto e `dadosDoNotificado` zera o CPF no PDF/registro (`cpfNotificado: ''`). Padrão do banco: `require_cpf DEFAULT false`; só o termo de interdição pode exigir (CHECK `document_term_cpf_only_interdiction`) | Manter. Por quê: CPF é opcional por padrão (CONTEXT.md) e só se torna obrigatório se a equipe TCS ligar no modelo do termo | utils/documentTerms.ts:30, 52, 96-98; supabase/migrations/20261213130000_document_term_settings.sql:15, 21 |
| (não mostrado) | Pré-preenche o CPF a partir de respostas do formulário ("CPF do Responsável"/"CPF") em laudo e relatório; o resultado não pré-preenche | [MANTER · vale o app] — copiar CPF digitado em outra pergunta contradiz "nenhum CPF gravado" se o campo estiver desligado (o valor é descartado na geração, mas fica em memória/rascunho) | app/(panel)/inspecoes/laudo.tsx:137; app/(panel)/inspecoes/relatorio.tsx:341 |
| Onde se liga "Exigir CPF" | Não existe tela no app (só leitura; alteração por RPC, owner/developer) | [MANTER · vale o app] — a tela de configuração deve existir na Administração/Console? o gate da migração usa `private.has_aal2`, que só confere a senha recente (não é MFA, sem conflito) | supabase/migrations/20261213130000_document_term_settings.sql:1-3 |

---

### 2.4 Rotina: agenda, avisos, grupos, suporte, treinamento, plano

### Rotina-Agenda ↔ `app/(panel)/agendamentos/index.tsx`
Prancha: Agenda do supervisor com faixa semanal, segmentado Pendentes/Concluídas/Todas, lista do dia com horário, linha "agora", ações por folha, criação em folha. A tela existe, com estrutura bem diferente (lista plana de cartões).

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| "‹ Início", título grande "Agenda", subtítulo "Cataguases · 7 tarefas · supervisão"; à direita ícone lista/dia e "+" | `AppHeader` seta + "Agenda" + "N tarefas"; só "+" (e só para supervisor/admin/master/owner) | Corrigir (cabeçalho). Subtítulo com município/papel: Manter ou corrigir, sem regra envolvida | `agendamentos/index.tsx:356-366` |
| Faixa semanal D S T Q Q S S com dia selecionado, ponto nos dias com tarefa, "Hoje", setas de semana; alterna "por dia"/"lista de todos os dias" | Não existe. Lista única ordenada por `data_agendada` | Corrigir — dados já existem (`data_agendada`) | `agendamentos/index.tsx:368-459` |
| Segmentado "Pendentes 4 / Concluídas 2 / Todas 7" | Dois `MetricCard` altos (minHeight 112) "Pendentes"/"Concluídas" + `SectionHeader` "Próximas tarefas" (cancelada não aparece em contador) | Corrigir — trocar por `Segmented` que filtra | `agendamentos/index.tsx:374-388, 582-583` |
| Linha: coluna de horário mono "10:00" + ponto de status; título 17/600 (cancelada riscada); endereço com pin; agente (âmbar "Sem agente atribuído"); pílula de status; pílula "Feito na web"; pílula "Salvo no aparelho · envia ao conectar" quando pendente de envio; linha vermelha "11:20" de agora | Cartão com título 15/700 + pílula de status + "Feito na web" + lixeira 15px; linhas "relógio dd/mm/aaaa hh:mm", "pin endereço", "user agente/Sem agente atribuído" em 12px; sem indicador de pendente de sincronização (campo `sincronizado` existe) | Corrigir (estrutura, tamanhos 12→15/13, indicador "Salvo no aparelho"). Linha "agora": opcional | `agendamentos/index.tsx:398-455, 586-589` |
| Lixeira não existe na linha: "⋯" abre folha (Ver detalhes / Excluir agendamento / Cancelar) e depois alerta "Excluir agendamento? … Sem conexão, a exclusão é enviada quando o sinal voltar." | Lixeira vermelha direto no cartão (hitSlop 8 → alvo ~31 pt, 1 toque do excluir) + `Alert.alert` "Excluir agendamento?" sem a frase de offline | Corrigir — alvo < 44 pt e exclusão a um toque; acrescentar frase offline. Regra de quem exclui: Manter (já `canCreate`) | `agendamentos/index.tsx:414-423, 195-221` |
| Vazio: "Nenhuma tarefa pendente / Nada para <dia>…" + botão "Novo agendamento" | `EmptyState` "Nenhum agendamento" (texto diferente para agente) | Manter — equivalente; ajustar texto por filtro se houver segmentado | `agendamentos/index.tsx:389-397` |
| Novo agendamento em folha iOS: barra "Cancelar / Novo agendamento / Salvar", campos em grupo, data já preenchida com o dia selecionado, erros no rodapé do campo, seletor de agente em lista com check e legenda "Opcional…", rodapé "Sem conexão, o agendamento fica salvo no aparelho…" | `Modal` slide, raio 28, título "Novo Agendamento" (A maiúsculo) + X, `FormField` empilhados, Data/Hora vazios, seletor de agente que expande dentro de `InsetGroup`, botão "Salvar agendamento" no fim da rolagem | Corrigir (barra Cancelar/Salvar, data inicial = dia selecionado, rodapé offline, caixa do título). Teclado/rolagem: `[CELULAR]` | `agendamentos/index.tsx:462-572, 226-238, 475` |
| Agente da folha lista "Sem atribuição" + agentes com área | Busca via RPC `list_operational_users` com `p_municipio: null` (todos os municípios) e só online; offline a lista fica vazia sem aviso | `[MANTER · vale o app]` — escopo do seletor (só município do supervisor?) e comportamento offline (lista em cache?). Não mexer sem decisão | `agendamentos/index.tsx:181-193` |
| (prancha não define) agente vê tarefas atribuídas a ele **e as sem agente** | `agente_uid.eq.<uid>,agente_uid.is.null` | `[MANTER · vale o app]` — regra de visibilidade para agente | `agendamentos/index.tsx:110` |

### Rotina-Agenda-detalhe ↔ `app/(panel)/agendamentos/[id].tsx`
Prancha: detalhe "Tarefa 12/12 · 10:00" com pílulas, título, banner de pendente de sincronização, grupos Quando/Local/Pessoas, observações, botão fixo "Concluir tarefa" e menu "⋯". Existe no app, ordem e controles diferentes. (O segmentado "Ver como (protótipo)" é só do protótipo; ignorar.)

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Agenda · Tarefa / 12/12 · 10:00 · ⋯" | `AppHeader` "Detalhe da tarefa" + data completa; lixeira no topo (se pode agir) | Corrigir — "⋯" com Concluir/Cancelar/Excluir em vez de lixeira solta | `agendamentos/[id].tsx:228-234` |
| Pílulas "Pendente" + "Feito na web" acima do título 22; data por extenso abaixo | Título 22/800 primeiro, `Badge` com ponto e "Feito na web" empilhados abaixo | Corrigir (ordem). Rótulos: detalhe usa "Concluído/Cancelado" (masc.) e a lista "Concluída/Cancelada" | `agendamentos/[id].tsx:23-28, 238-244`; `index.tsx:413` |
| Banner âmbar "Pendente de sincronização" logo abaixo do título | Mesmo banner, mas no **fim** da tela, depois das ações | Corrigir (posição) | `agendamentos/[id].tsx:269-276` |
| QUANDO: Data (tile vermelho) e Hora (tile azul) em linhas; LOCAL: endereço + "bairro · cidade (UF)" e linha GPS mono "-21.39177, -42.68904"; PESSOAS: agente com avatar + "Criou … · supervisor" | `InsetGroup` único: "Data e hora agendada", "Localização" (endereço), "Município", "Agente atribuído"; criação em outro grupo ("Criado por"); sem GPS (lat/lng existem em `AgendamentoLocal`); observações em `Card` com rótulo caixa-alta | Corrigir (separar em grupos, mostrar GPS quando houver, observações em grupo). Município/UF: dado existe | `agendamentos/[id].tsx:246-267, 254-259` |
| Rodapé fixo: "Concluir tarefa" (azul, 50 pt). Cancelar e Excluir só no "⋯". Agente atribuído: "Iniciar vistoria" + legenda "Endereço e GPS já vêm preenchidos." | Dois botões largos empilhados na rolagem: "Concluir" e "Cancelar" (vermelho cheio, risco de toque errado); "Iniciar vistoria" só se `agente_uid === profile.uid` | Corrigir (botão fixo, Cancelar para o menu, legenda). Quem pode agir/iniciar: `[MANTER · vale o app]` se mudar | `agendamentos/[id].tsx:279-316` |
| Alertas: "Concluir tarefa? … Voltar / Concluir"; "Cancelar tarefa? … Voltar / Cancelar tarefa" | `Alert.alert` "Confirmar ação" com "Cancelar / Confirmar" (o "Cancelar" do diálogo se confunde com cancelar a tarefa) | Corrigir (rótulos) | `agendamentos/[id].tsx:126-133` |
| Excluir offline: apenas marca e envia depois (mesmo texto da lista) | Online: RPC e, se falhar, erro (sem tombstone); offline: tombstone. Na lista o tombstone vem sempre primeiro | `[MANTER · vale o app]` — exclusão online que falha deveria cair em fila como na lista? | `agendamentos/[id].tsx:176-187` vs `index.tsx:207-213` |
| Toast "Tarefa concluída / Registrado no histórico operacional." | Sem retorno visual além de trocar o banner final | Manter provisório; feedback tátil/visual `[CELULAR]` | `agendamentos/[id].tsx:152-153` |

---

### Rotina-Avisos ↔ `app/(panel)/avisos/index.tsx`
Prancha: título grande, subtítulo "Defesa Civil de Cataguases · 3 não lidos", menu "⋯", cartão "Receba avisos no aparelho", segmentado, lista única "COMUNICADOS · 5" com pílula de severidade, data relativa, prévia, destino/expira, folha de detalhe. Existe; estrutura de linha diferente.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Subtítulo "<Organização> · 3 não lidos"; "⋯" (Marcar todos como lidos / não lidos / Ativar notificações) | `LargeTitle` ok; subtítulo "N não lidos" (some o nome da organização quando há não lidos); sem "⋯" (só "‹ Início" se não for aba) | Corrigir (subtítulo, menu). "Marcar todos como não lidos" exige RPC inexistente | `avisos/index.tsx:485-502` |
| Cartão branco com tile vermelho de sino + "Receba avisos no aparelho" + botão "Ativar" em pílula | `StateBanner` info "Receba **novos** avisos no aparelho" com ação "Ativar" | Manter função; Corrigir aparência/texto. Permissão de push: `[CELULAR]` | `avisos/index.tsx:518-526` |
| Segmentado "Todos / Não lidos 3" | `Segmented` "Todos / Não lidos (3)" (parênteses) | Corrigir (formato) | `avisos/index.tsx:573-581` |
| Uma lista "COMUNICADOS · 5" | Duas seções "Não lidos" e "Lidos" (sem contagem) + linha "Marcar todos como lidos" no fim de Não lidos | Corrigir (lista única com contagem; ação vai ao "⋯") | `avisos/index.tsx:404-408, 585-604` |
| Linha: pílula de severidade (Emergência vermelho / Alerta âmbar / Informação cinza), data relativa "Hoje/Ontem/10/12", "⋯", título 17 (negrito se não lido), **prévia de 2 linhas**, pin + destino + "· expira 13/12", ponto azul à esquerda | `InsetRow`: tile quadrado com ícone de severidade, título, subtítulo "Severidade · destino · dd/mm/aaaa", ponto azul 10px à direita; sem prévia; sem "expira" (campo `expira_em` existe) | Corrigir (pílula, prévia do `conteudo`, expira, data relativa). Severidade por cor+rótulo já existe | `avisos/index.tsx:587-598, 454-455` |
| Ação por linha "⋯": Abrir aviso / Marcar como (não) lido | Não existe | Manter para "marcar como não lido" (sem RPC) `[MANTER · vale o app]`; "marcar como lido" por linha: Corrigir | `avisos/index.tsx:430-452` |
| Detalhe em folha: pílula, título, "destino · publicado dd/mm/aaaa", "Expira em", texto, "Marcar como não lido", rodapé "A leitura foi registrada ao abrir. Sem conexão, ela é enviada depois." | `Modal` central (fade) com ponto de cor, título, X, meta "Severidade · destino · data", texto; sem expira nem nota de offline; botão extra **"Disparar nas comunidades"** (admin/master/owner) | Corrigir (folha, expira, nota de leitura offline). Botão Disparar: Manter `[MANTER · vale o app]` (permissão; o design não o mostra) | `avisos/index.tsx:607-663` |
| Nota no fim da lista: "A leitura é registrada ao abrir o aviso. Sem conexão, ela fica guardada e é enviada depois." | Fila offline existe (`enfileirarLeitura`) mas sem texto ao usuário | Corrigir (só texto) | `avisos/index.tsx:196-199, 430-452` |
| Vazio "Tudo lido / Você está em dia… / Ver todos" | `EmptyState` "Tudo lido / Nenhum aviso esperando leitura." sem botão | Corrigir (ação "Ver todos") | `avisos/index.tsx:582-584` |
| Só comunicados | O app também baixa a caixa do sistema (`get_my_inbox`: suporte, cobrança, retenção…) e a **soma no selo**, mas a lista só renderiza comunicados: o selo pode contar itens que o usuário nunca vê | `[MANTER · vale o app]` — mostrar a caixa do sistema ou tirá-la do selo (e conferir que mensagens de "cobrança" não apareçam com cobrança desativada) | `avisos/index.tsx:285-310, 350-362, 573-604` |
| Regra offline (design: leitura guardada) | Cache por usuário/organização e fila de leituras; sem cache offline mostra "Conecte-se à internet…"; polling de 45 s | Manter — funciona offline; texto de erro: `[MANTER · vale o app]` se quiser outro tratamento | `avisos/index.tsx:38, 391-400` |

---

### Rotina-Grupos ↔ `app/(panel)/grupos/index.tsx`
Prancha: "‹ Mais", "Editar" e "+", título "Grupos", subtítulo "Cataguases · 4 grupos", lista com tile índigo, nomes dos 3 primeiros membros, contagem à direita. Existe.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| "‹ Mais", **"Editar"** + "+", título grande "Grupos" | `AppHeader` seta + "Grupos de campo" + subtítulo `município · N grupos` + "+" | Corrigir (título "Grupos", Editar, cabeçalho grande) | `grupos/index.tsx:96-104` |
| Seção "GRUPOS · 4" | Cabeçalho "Grupos" sem contagem | Corrigir | `grupos/index.tsx:119-122` |
| Linha: nome + "Ana Souza, Marcos Lima e mais 3" + **número** à direita + chevron | Nome + "N membro(s)" + chevron + lixeira vermelha 44pt solta ao lado da linha | Corrigir (subtítulo com nomes; número em `trailing`) | `grupos/index.tsx:124-143` |
| Excluir só no modo Editar (círculo vermelho à esquerda), alerta "Excluir grupo? … Os agentes continuam na equipe." | Lixeira sempre visível + `ConfirmSheet` "Os membros serão removidos de “X”." (sem "Os agentes continuam na equipe") | Corrigir (modo Editar; frase). | `grupos/index.tsx:134-141, 183-192` |
| Rodapé "…O número à direita é a quantidade de integrantes. Grupos ficam salvos neste aparelho." | Rodapé sem a frase do número | Corrigir (texto) | `grupos/index.tsx:121` |
| Criar: folha "Cancelar / Novo grupo / Criar", campo Nome, ajuda "Use um nome curto…", erro no rodapé | `Modal` slide com X, `FormField` "Nome do grupo", botão "Criar grupo" desabilitado se vazio, título "Novo Grupo" | Corrigir (barra Cancelar/Criar, caixa do título). Teclado: `[CELULAR]` | `grupos/index.tsx:149-181` |
| Dados | Grupos e membros só no SQLite do aparelho (nunca sincronizados); a prancha também diz "salvos neste aparelho" | Manter — igual ao design; `[MANTER · vale o app]`: grupos só locais (outro aparelho/supervisor não os vê) é intencional? | `grupos/index.tsx:41-47, 64` |

### Rotina-Grupo-detalhe ↔ `app/(panel)/grupos/[id].tsx`
Prancha: "‹ Grupos · Equipe Norte · Editar", cabeçalho com tile 72, "Grupo de campo · 5 membros", integrantes com avatar de iniciais coloridas e "Agente · Centro", "Adicionar agente", folha para adicionar. Existe.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra central com nome + "Editar"; bloco hero (tile índigo 72, nome 22 bold, "Grupo de campo · N membros") | `AppHeader` com nome + "N membros" + ícone `user-plus` | Corrigir | `grupos/[id].tsx:94-102` |
| Avatar 36 com **2 iniciais** em paleta de cores por pessoa; segunda linha "Agente · <bairro>" | Avatar 40 com 1 inicial em `primarySubtle` (todos iguais); só o nome (o dado local `GrupoMembro` tem uid+nome) | Corrigir (2 iniciais, cores). Segunda linha "Agente · área": `[MANTER · vale o app]` — dado de área não existe no membro local | `grupos/[id].tsx:119-126, 169-171` |
| Remover só no modo Editar; alerta "Remover membro / Remover X do grupo? / Cancelar Remover" | "x" vermelho sempre visível em cada linha; `Alert` com o mesmo texto | Corrigir (modo Editar); texto Manter | `grupos/[id].tsx:127-134, 70-82` |
| "Adicionar agente" em linha azul com ícone ⊕ dentro de cartão próprio; rodapé idêntico | `InsetRow tone="action"` dentro do mesmo grupo (sem ícone) ; rodapé igual | Corrigir (ícone/cartão separado) | `grupos/[id].tsx:137-141, 114-117` |
| Folha: "Cancelar / Adicionar agente / OK", cabeçalho "Agentes aprovados fora do grupo", linhas com avatar; vazio "Todos já estão no grupo" | `OptionSheet` "Adicionar Agente" com ícone `user-plus`; busca RPC `list_operational_users` (**todos** os municípios, só online). **Offline ou erro**: lista vazia e a folha diz "Todos os agentes já são membros." (mensagem falsa) | Corrigir (mensagem de erro/offline distinta). Escopo e offline: `[MANTER · vale o app]` | `grupos/[id].tsx:49-62, 147-161` |

---

### Rotina-Modulos (tela "Mais") ↔ `app/(panel)/modulos.tsx`
Prancha: título "Mais", busca, cartão de perfil (avatar 60, nome, "Operação de campo · Defesa Civil de Cataguases"), seções Operação (Nova vistoria "Principal", Agenda), Qualidade (Relatórios técnicos), Conta (**Plano, Suporte, Treinamento**), cada seção com legenda; linhas de **uma linha só**.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Linhas só com título (descrição serve só para a busca) | Cada linha traz subtítulo ("Iniciar coleta técnica", etc.) | Corrigir (opcional; densidade) | `modulos.tsx:223-235` |
| Conta = Plano · Suporte · Treinamento | `CONTA = [Treinamento, Minha assinatura, Meu perfil]` — **Suporte não aparece em Mais** (só via Perfil/Assinatura/Planos) | Corrigir — Suporte em Mais; "Minha assinatura" → "Plano" com subtítulo "Consumo e situação da conta" | `modulos.tsx:55, 68` |
| Legenda da Conta "Seu plano, ajuda e treinamento." | "Seus dados, treinamento e suporte." | Corrigir (texto) | `modulos.tsx:82` |
| Cartão de perfil: avatar 60, nome, "Operação de campo · Defesa Civil de Cataguases" | Avatar 44, "Perfil · <município>", `InsetGroup` sem papel/órgão (o `roleLabel` vai no subtítulo do título grande) | Corrigir (tamanho/texto) | `modulos.tsx:186-200, 166, 259` |
| Seções por papel: agente (Operação/Qualidade/Conta); supervisor também vê **Equipe** (“Desempenho dos agentes”); Grupos fica em Operação | App: supervisor tem só `GRUPOS` em Equipe e nenhum "Equipe"; Grupos em Equipe | `[MANTER · vale o app]` — quem vê o quê por papel (permissão); não mexer | `modulos.tsx:104-107` |
| Banner admin "…configurações não são feitas pelo aplicativo." | "…configurações **administrativas** não são feitas…" | Corrigir (texto) | `modulos.tsx:202-210` |
| Busca: campo 36, "Buscar", vazio "Nada encontrado / Nada com “q” para este perfil. / Limpar busca" | Igual (textos idênticos) | Sem diferença estrutural relevante (`modulos.tsx:168-184, 238-248`) | |
| Selo no item Avisos | `value` com contagem em Avisos (se Avisos não estiver na barra) | Manter | `modulos.tsx:228` |

---

### Rotina-Assinatura-plano ("Plano") ↔ `app/(panel)/assinatura.tsx`
Prancha: "‹ Mais", título "Plano", cartão **"Cobrança desativada — Faturas, comprovantes e checkout estão desligados. Nenhuma fatura é gerada e nenhum acesso é bloqueado por assinatura. Os dados já registrados foram preservados."**, grupo "SUA CONTA" com "Plano · Municipal Pro" e "Situação · Liberado", nota "Os limites do plano continuam valendo. Nenhuma função é bloqueada por pagamento." Nenhum R$, mensalidade, anual, teste, fatura ou consumo.

O que o app mostra HOJE (cobrança desativada, isto é `billing_active !== true`, `utils/subscription.ts:8-9`) e onde:
- `app/(panel)/assinatura.tsx:117-125` título "Minha assinatura" + "Plano, consumo e recursos" + botão atualizar.
- `:164-176` cartão herói: ícone pacote, selo **"Cobrança desativada"** (`:174`; mas se não houver assinatura e a cobrança estiver desligada o selo diz "Migração sem bloqueios" `:173`; com erro "Dados não atualizados" `:171`), "PLANO ATUAL" (10 pt), nome do plano (ou **"Compatibilidade"** `:180`), organização ou "Conta individual".
- `:195-219` seção **Consumo** (cartões "Agentes/Vistorias/Convites/Sessões  x / y, N% utilizado" com barra; "Armazenamento" é excluído).
- `:221-235` **Recursos do plano** (lista com check verde; "Modo de compatibilidade" se vazia).
- `:148-163` (sem organização) cartão "Ativar acesso por chave" para chave `IND-…`; `:237-251` cartão "Entrar em uma prefeitura / Aceitar convite".
- `:253-276` botões "Coordenação municipal" (se pode), **"Conhecer planos"**, "Abrir chamado".
- NÃO aparece (protegido por `billingActive`): `:182-189` Mensalidade (R$ via `formatPrice` `:50-52`), **Teste (N dias)**, **Carência**, Renovação; `:191` banner "Renovação pendente"; `:193` `SecaoFaturas` (fatura com R$, "Anexar comprovante de pagamento", `components/billing/SecaoFaturas.tsx:79-139`; texto "a primeira cobrança aparece perto do fim do **teste**" `:86`). Quando a cobrança estiver ligada no servidor tudo isso reaparece; `components/billing/BillingBanner.tsx` ("Assinatura suspensa", "Pague por PIX…") também.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| "‹ Mais", título grande "Plano" | Seta + "Minha assinatura" | Corrigir (nome "Plano") | `assinatura.tsx:117-125` |
| Cartão explicativo "Cobrança desativada…" com tile cinza e texto completo | Só um selo "Cobrança desativada" dentro do herói; sem a explicação | Corrigir | `assinatura.tsx:169-175` |
| "SUA CONTA": Plano / **Situação: Liberado** (2 linhas + nota) | Cartão herói + Consumo + Recursos + formulários de chave/convite + 3 botões; sem linha "Situação" | `[MANTER · vale o app]` — remover Consumo/Recursos/chave/convite/Coordenação da tela ou mantê-los; são regras/fluxos de negócio (convite e chave individual são funcionais) | `assinatura.tsx:148-276` |
| Sem nenhum valor, mês, ano, teste, carência, fatura | Ramos com R$/Teste/Carência/Faturas existem no código atrás de `billingActive` | `[MANTER · vale o app]` — apagar de vez esses ramos (e `SecaoFaturas`, `BillingBanner`, `utils/billing`) ou deixá-los dormentes; hoje, desligada, não aparecem | `assinatura.tsx:50-58, 182-193, 283-290` |
| Tipografia ≥ 13 | Rótulos de 9 e 10 pt ("PLANO ATUAL", métricas) e 11 pt | Corrigir (acessibilidade) — só se os ramos permanecerem | `assinatura.tsx:301, 306, 312` |

### Rotina-Planos ↔ `app/(panel)/planos.tsx` → `components/subscription/PlanCatalogScreen.tsx`
Prancha: "‹ Plano", título "Planos", **mesmo conteúdo da prancha Plano** (cartão Cobrança desativada + Sua conta). Sem catálogo.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Tela só informativa (igual a "Plano") | Catálogo comercial completo: "Planos TCS / Estrutura adequada para cada operação", banner "Acesso por solicitação" (com cobrança ligada: "Contratação assistida… configurar pagamento"), segmentado Individual / Defesa Civil, cartões de plano com "Mais escolhido", descrição, lista de recursos, botões "Solicitar acesso / Solicitar proposta", folha "Solicitar <plano> — **Sem cobrança nesta etapa**", formulário (responsável, e-mail, telefone, órgão), RPC `submit_plan_purchase_request` | `[MANTER · vale o app]` — o design não tem catálogo nem pedido de contratação. Manter, esconder ou virar a tela informativa? É fluxo comercial (também usado em `(auth)` como `mode="public"`, prancha Entrada-Planos de outro grupo) | `PlanCatalogScreen.tsx:170-329` |
| Nenhum valor/anual/teste | Desligada: sem preço, sem Mensal/Anual, sem "economia" (guardas em `:221-238`, `:253-262`). Os preços (`monthlyPriceCents`, `annualPriceCents`, `trialDays`) continuam em `constants/CommercialPlans.ts` e voltam com `billing_active` | Manter (já oculto) + `[MANTER · vale o app]` apagar os dados de preço | `PlanCatalogScreen.tsx:221-262`; `constants/CommercialPlans.ts:1-40` |
| Navegação "‹ Plano" | Seta; chega por "Conhecer planos" (`assinatura.tsx:263`); a prancha não tem esse botão | Corrigir após a decisão acima | `assinatura.tsx:263-268` |
| Título "Planos" | "Planos TCS" | Corrigir (se mantido) | `PlanCatalogScreen.tsx:175` |

### Assinatura (prancha) ↔ `app/(panel)/inspecoes/ciencia.tsx` + `components/SignaturePad.tsx` (grupo de vistorias)
Prancha: "Termo de interdição · PROT-2026/0412", segmentado Morador/Agente, campo Nome, quadro de assinatura com linha ×, "Desfazer / Limpar", botão "Confirmar assinatura" (desabilitado até assinar) e estado de sucesso "Assinatura registrada… data, hora e GPS". Só nota rápida (comparar no outro grupo):

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Segmentado Morador / Agente + nome | Segmentado de **resultado** (Ciência / Recusa / Impossibilidade) + nome, relação, declaração com chave, testemunha, motivo | `[MANTER · vale o app]` — fluxo jurídico (recusa, impossibilidade, testemunha, protocolo definitivo após sincronizar) não existe na prancha | `ciencia.tsx:520-618` |
| Quadro com linha "×" e dica; "Desfazer" + "Limpar" | `SignaturePad` 190 pt, borda 1px, dica "Assine dentro da área", apenas "Limpar e refazer" (12 pt, vermelho), sem Desfazer | Corrigir (Desfazer, tamanho do texto). Gesto/rolagem: `[CELULAR]` | `SignaturePad.tsx:114-126, 131-149` |
| "Confirmar assinatura" | "Registrar resultado" sempre ativo (valida ao tocar) | Corrigir (desabilitar até válido) | `ciencia.tsx:618` |
| Protocolo exibido "PROT-2026/0412" | Protocolo "aguardando servidor" até sincronizar | Manter — regra de protocolo definitivo; `[MANTER · vale o app]` se exibir um provisório | `ciencia.tsx:443` |

---

### Rotina-Suporte ↔ `app/(panel)/suporte.tsx`
Prancha: "‹ Perfil", título grande "Suporte", "Atendimento técnico e operacional", segmentado Em andamento/Resolvidos, lista "2 CHAMADOS", linha "Abrir novo chamado" e folha "Novo chamado". Existe, mas o app é "formulário primeiro".

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Lista de chamados é o conteúdo principal; "+" no topo e linha "Abrir novo chamado"; formulário só em folha ("Cancelar / Novo chamado / Enviar") | Formulário (Assunto/Detalhes) sempre aberto na tela; "Meus chamados" fica **acima** só se existirem | Corrigir (inverter: lista primeiro, formulário em folha) | `suporte.tsx:112-165` |
| Segmentado "Em andamento / Resolvidos"; cabeçalho "2 CHAMADOS" | Lista única com todos (limite 30), sem filtro | Corrigir | `suporte.tsx:112-125, 54-58` |
| Linha: assunto, depois pílula de status + código mono "TCS-7F3A21C4" + data | Assunto, subtítulo "código · data", `Badge` à direita (quebra o assunto) | Corrigir (disposição). Protocolo: usa `public_code` (legível, bom) | `suporte.tsx:115-123` |
| Cores de status: Aberto cinza · Em atendimento **azul** · Aguardando você âmbar · Resolvido verde · Encerrado cinza | Aberto **info/azul**, Em atendimento **âmbar**, Aguardando âmbar, Resolvido verde, Encerrado neutro | Corrigir (Aberto cinza, Em atendimento azul) | `suporte.tsx:20-26` |
| Rodapés: "Toque em um chamado…", "A equipe TCS responde pelo próprio chamado. Você recebe um aviso…" | Banner "Inclua detalhes úteis…" + nota "Após o envio, você receberá um protocolo…" | Corrigir (texto; ajuda de preenchimento vai para a folha). Notificação de resposta: `[CELULAR]` | `suporte.tsx:130-170` |
| Ajuda e contadores "n/120", "n/2000", erros no rodapé do campo | Mesmos limites e mensagens (5/10 caracteres) via `FormField` | Manter | `suporte.tsx:48-49, 136-156` |
| Sem conexão: (prancha não mostra) | Abrir chamado e listar exigem internet; sem rede aparece só o erro nativo do Alert; lista falha em silêncio | `[MANTER · vale o app]` — suporte offline (fila de chamado) ou aviso claro "precisa de internet" | `suporte.tsx:51-65, 69-95` |
| "‹ Perfil" | Seta; também alcançável por Assinatura/Planos | Corrigir (rótulo de volta) | `suporte.tsx:103` |

### Rotina-Suporte-chamado ↔ `app/(panel)/suporte/[id].tsx`
Prancha: estilo conversa (mensagens), cabeçalho com código mono e status, cabeçalho "TCS / Suporte TCS / assunto / Aberto em", carimbos de data, "Entregue", linha de sistema "Status alterado para Aguardando você", barra de resposta fixa, "⋯" (Copiar protocolo / Marcar como resolvido).

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra: "‹ Suporte · TCS-7F3A21C4 (mono) / Aguardando você · ⋯" | Seta; título `public_code` (fonte normal), subtítulo assunto; sem "⋯" | Corrigir (mono, status no subtítulo, "⋯") | `suporte/[id].tsx:128-132` |
| Bolhas: minhas em azul cheio (texto branco), suporte em cinza, 78% de largura, cantos de rabo, sem rótulo "Você", carimbo entre grupos, "Entregue" | Bolhas 88% com rótulo "Você/Suporte TCS" e hora em cada uma; minhas em `primarySubtle` | Corrigir (estilo de conversa) | `suporte/[id].tsx:146-184, 222-227` |
| Bloco de abertura: círculo "TCS", "Suporte TCS", assunto, "Aberto em 10/12/2026" | Linha de status + "Aberto em dd/mm/aaaa" e primeira bolha com a descrição | Corrigir | `suporte/[id].tsx:138-152` |
| Linhas de sistema "Status alterado para …" | Eventos sem texto (`status`, `priority`, `assignee`) são descartados | Corrigir (mostrar mudança de status quando houver dado) | `suporte/[id].tsx:162` |
| Campo de resposta **fixo no rodapé** (pílula + botão enviar redondo); com chamado resolvido o campo some | `Card` "Responder" + botão largo "Enviar resposta" no **fim da rolagem**; chamado resolvido continua aceitando resposta ("responda abaixo para reabri-lo") | Corrigir (posição). Reabertura por resposta: `[MANTER · vale o app]` (o design bloqueia) | `suporte/[id].tsx:186-211` |
| "⋯": Copiar protocolo / Marcar como resolvido (alerta de confirmação) | Não existe; não há RPC de resolver pelo cliente no arquivo | Copiar protocolo: Corrigir (Clipboard). "Marcar como resolvido": `[MANTER · vale o app]` (regra/RPC inexistente) | `suporte/[id].tsx:102-118` |
| Protocolo nunca como id técnico | Usa `public_code`; fallback "Chamado" no título; **`—`** na lista se nulo | Manter — OK | `suporte/[id].tsx:129`; `suporte.tsx:118` |
| Teclado sobe o campo; rolagem ao fim | `KeyboardAvoidingView` só no iOS (`behavior` indefinido no Android) | `[CELULAR]` | `suporte/[id].tsx:123-126` |

---

### Rotina-Treinamento ↔ `app/(panel)/treinamento/index.tsx`
Prancha: título grande "Treinamento", subtítulo "Turma DC Cataguases · dez/2026 · Ana Souza", pílula "Modo treinamento", cartão "Aula ativa", seção "Turma" (anel 70%, "14 de 20 conectados", "Capacidade definida pelo instrutor"), dois cartões de métrica, **"Roteiro da aula 2 de 4"**, "Histórico local · 3", botão fixo "⊕ Nova vistoria" com legenda. Existe.

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande + subtítulo da turma/aluno + pílula âmbar "Modo treinamento"; sair é ícone `log-out` | `AppHeader` título + subtítulo "<turma> · modo treinamento" e ícone sair; sem nome do aluno nem pílula | Corrigir | `treinamento/index.tsx:140-146` |
| Cartão branco com tile verde de relógio: "Aula ativa / Acesso até 12/12/2026 17:00 · dados só neste aparelho" | `StateBanner` verde "Aula ativa / Acesso disponível até <data hora>. Os dados permanecem somente neste aparelho." (preview: banner info "Preview do TCS") | Corrigir (aparência). Texto: Manter | `treinamento/index.tsx:150-156` |
| "Turma": **anel** 70% + "14 de 20 conectados" + "Capacidade definida pelo instrutor" | `Card` "Participação da turma", "N de M participantes conectados", barra linear, "N% da capacidade" + "Dados locais" | Corrigir (anel e textos) | `treinamento/index.tsx:158-175` |
| Duas métricas: "Vistorias · 3 locais" (azul) e "R3 / R4 · 1 médio ou alto" (ícone de alerta) | `MetricCard` "Vistorias locais" e "Riscos R3/R4" com `tone="danger"` (régua vermelha): R3 é **laranja** e R4 vermelho nos tokens oficiais; o card usa vermelho para os dois | Corrigir — não usar vermelho genérico; usar nome/cor oficial (R3 "Risco alto", R4 "Risco muito alto") | `treinamento/index.tsx:177-180`; `components/ui/MetricCard.tsx:16` |
| **Roteiro da aula** (checklist de 4 etapas com progresso "2 de 4") | Não existe; não há dado de roteiro | `[MANTER · vale o app]` — depende de conteúdo/RPC inexistente (instrutor define as etapas?); não inventar | — |
| "Histórico local · 3": badge de risco + endereço + "Risco alto · 18 pts · hora" | `InsetGroup` "Histórico local" com `RiskBadge` + `RISK_LABELS` + pontos + data; vazio com `EmptyState` | Manter — equivalente e usa rótulos oficiais | `treinamento/index.tsx:193-223` |
| Botão fixo no rodapé "⊕ Nova vistoria" + "Fluxo completo com os formulários da turma" | Linha "Nova Vistoria" (tile "+") **no meio** da rolagem, com subtítulo | Corrigir (ação principal fixa) | `treinamento/index.tsx:182-191` |
| Folha "Sair do treinamento? …" | `Alert` com texto equivalente | Manter | `treinamento/index.tsx:76-87` |
| Preview (2 tentativas) e sessão expirada/revalidação | Existem; a prancha só mostra turma | Manter (regras de acesso) `[MANTER · vale o app]` se for alterar | `treinamento/index.tsx:35-74, 89-123` |
| Tamanhos pequenos | Textos de 11–12 pt em metas | Corrigir (acessibilidade) | `treinamento/index.tsx:243-247` |

### Rotina-Treinamento-acesso ↔ `app/(panel)/treinamento/acesso.tsx` (e `app/(auth)/treinamento.tsx` para visitante)
Prancha: "‹ Mais · Treinamento", tile laranja de capelo, "Entrar em uma turma", seção "CÓDIGO DA TURMA" (campo com chave, mono, contador 0/12), "COMO FUNCIONA" (3 linhas), botão fixo "Entrar no treinamento" (cinza até completar).

| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Mais" + título central | `AppHeader` título "Treinamento" + subtítulo "Ambiente completo para contas autenticadas" | Corrigir | `treinamento/acesso.tsx:47` |
| Tile laranja 64 (capelo); título 22 bold; texto "…não têm o limite da demonstração pública." | `IconTile` **verde** 54 (em Mais o tile de Treinamento é laranja) ; texto "…não possuem o limite do preview público." | Corrigir (cor, palavra "demonstração") | `treinamento/acesso.tsx:50-52`; `modulos.tsx:56` |
| Campo em linha de lista com ícone de chave, mono "XXXX-XXXX-XXXX", contador "0/12", ajuda "Letras e números; os hifens entram sozinhos." | `FormField` com rótulo, 14 caracteres incl. hifens, sem contador nem ajuda | Corrigir | `treinamento/acesso.tsx:53-61` |
| "COMO FUNCIONA": 3 linhas (Formulários reais da turma / Dados só neste aparelho / Acesso com horário) | Não existe | Corrigir — só texto | — |
| Botão fixo no fundo, desabilitado até o código completo | Botão dentro do cartão, sempre ativo; valida ao tocar ("Informe o código completo da turma.") | Corrigir (desabilitar até completo) | `treinamento/acesso.tsx:21-26, 63` |
| Erro | `StateBanner` danger "Acesso não concluído" | Manter | `treinamento/acesso.tsx:62` |
| (não mostra) nome do aluno = `profile.name` ou "Participante" | Idem | Manter | `treinamento/acesso.tsx:30` |

---

### 2.5 Gestão e Admin

### Gestao-Agente ↔ `app/(panel)/agente.tsx` (rota `/(panel)/agente?uid=`)
Detalhe de um agente: avatar, nome, subtítulo, 2 métricas, segmentado de risco com contagens, lista de vistorias. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Equipe" + título "Agente" centralizado + ⟳ | AppHeader com nome do agente como título e subtítulo "município · N vistorias", seta só ícone | Corrigir — barra de detalhe iOS | agente.tsx:97-104 |
| Cabeçalho do perfil: avatar com iniciais (72), nome 22 bold, linha "Agente · Cataguases · supervisor Marcos Lima" | Sem avatar; supervisor vira um grupo à parte (IconTile "shield" + "Supervisor") | Corrigir — mover supervisor para a linha de subtítulo e criar avatar | agente.tsx:119-123 |
| 2 métricas: "Vistorias 9 · desde 28/11" e "Médio e alto 4 · R3 e R4" | 4 MetricCards (Total, R3 e R4, Risco médio, Risco baixo) 2×2 | Corrigir — reduzir a 2 (o detalhe por nível já aparece no segmentado). Data "desde 28/11" não existe no app → ver (b)-1 | agente.tsx:108-117 |
| Segmentado "Todas 9 / R3–R4 4 / R2 3 / R1 2" com contagem | Segmentado "Todos / R3 e R4 / Risco médio / Risco baixo", sem contagem; rótulos por extenso | Corrigir — usar código R + contagem | agente.tsx:125-136 |
| Cabeçalho de seção "TODAS · 9" + rodapé "Mais recentes primeiro." | Lista sem cabeçalho nem rodapé | Corrigir | agente.tsx:142 |
| Linha: RiskBadge + endereço + "Risco muito alto · 13/12/2026 · 52 pts" | Igual (RiskBadge, rótulo oficial, data, pts); árvore CBMMG cai em IconTile cinza | Manter — árvore tem metodologia própria (sem R1–R4) | agente.tsx:144-153 |
| Vazio "Nenhuma vistoria / Mostrar todas" e toast "Agente atualizado" | EmptyState sem ação "Mostrar todas"; sem toast | Corrigir (botão) / `[CELULAR]` (toast) | agente.tsx:139-141 |

### Gestao-Coordenacao ↔ `app/(panel)/coordenacao.tsx`
Coordenação municipal: vagas do plano, convidar agente, equipe e sessões ativas. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Perfil", título grande "Coordenação" + "7 membros · 4 sessões ativas" | AppHeader "Coordenação municipal" com seta de ícone | Corrigir | coordenacao.tsx:117-122 |
| Cartão "Vagas do plano 8 de 10" com barra de progresso | Não existe (só o texto do banner "Convites respeitam as vagas do plano") e o contexto de assinatura no app não traz vagas | `[MANTER · vale o app]` dado inexistente (ver b-2) | coordenacao.tsx:128-132 |
| Texto de apoio cinza 13 (rodapé do cartão) | StateBanner azul "Gestão de acesso" | Corrigir — rodapé em vez de banner | coordenacao.tsx:128-132 |
| Grupo "Convidar agente": linha "E-mail / Opcional" + linha azul "Criar e copiar convite" + rodapé "…vale por 72 horas" | FormField solto + Button cheio com ícone + SectionHeader | Corrigir — lista agrupada Ajustes | coordenacao.tsx:134-150 |
| Convite criado: folha com o código e validade ("Expira em 15/12 às 22:40") | `Alert.alert` nativo com código e "expira em 72 horas" | Corrigir — folha; comportamento do RPC permanece | coordenacao.tsx:75-77 |
| Equipe: avatar com iniciais, **nome**, "Agente · desde 04/2026", selo "Ativo"/"Convite pendente" | IconTile "user" + papel capitalizado + `status · user_id.slice(0,8)` (**id técnico à mostra**) | Corrigir — não mostrar id; nome exige dado (b-3) | coordenacao.tsx:163-170 |
| Sessões: aparelho, "Ana Souza · Android", último acesso, **texto "Encerrar"** em vermelho; rodapé "Vistorias ainda não enviadas continuam guardadas no aparelho." | IconTile smartphone, data do último batimento, ícone `log-out` sem texto; rodapé "Aparelhos atualmente autorizados"; confirmação com `Alert` | Corrigir — botão com texto e folha de alerta. Copy do rodapé afirma comportamento offline `[MANTER · vale o app]` (b-4) | coordenacao.tsx:179-202, 81-95 |

### Gestao-Equipe ↔ `app/(panel)/equipe.tsx`
Equipe operacional: agentes com contagem de 30 dias. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Supervisão" + ⚲ filtro; título grande "Equipe" + "6 de 6 agentes · últimos 30 dias" | AppHeader "Equipe operacional" + ✕ quando há filtro | Corrigir | equipe.tsx:235-241 |
| Busca estilo iOS (raio 10, cinza, sem borda) "Nome ou e-mail" | Campo com borda 1 px, raio 12 | Corrigir | equipe.tsx:248-267, 380-384 |
| Filtro de risco numa **folha** aberta pelo ⚲ (R-código + contagem + rodapé "Mostra agentes com ao menos uma vistoria nesse nível") e linha "Risco: …/Limpar" | Grupo inset **sempre visível** com linhas Risco/Município/Supervisor que abrem OptionSheet | Corrigir — mover para a folha; Município e Supervisor (só master) ficam como seções extras na mesma folha | equipe.tsx:269-297 |
| Linha: avatar, nome, e-mail, "Marcos Lima · há 18 min", 3 chips "R3–R4 5 / R2 4 / R1 3", total grande + "em 30 dias" | Avatar, nome, e-mail, tags de supervisor/município, chips "5 · R3 e R4 / 4 · Risco médio / 3 · Risco baixo" (textos longos), total + "30d" + tempo relativo | Corrigir — chips curtos (R3–R4/R2/R1), 3ª linha "supervisor · última" | equipe.tsx:309-366 |
| Avatar com cores diferentes por pessoa | Sempre `theme.primary` | Corrigir (estético) | equipe.tsx:317 |
| Vazio "Nenhum agente encontrado / Limpar filtros" | Igual | Manter | equipe.tsx:299-306 |

### Gestao-Mapa ↔ `app/(panel)/mapas.tsx`
Mapa tático: busca flutuante, chips de risco com contagem, botões à direita, folha inferior com o ponto. Existe no app (compartilhado por todos os perfis).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Campo de busca flutuante "Endereço, bairro ou protocolo" + botão de filtros (folha "Filtros": Período, Risco com contagem, nota "Agendamentos aparecem sempre, em roxo", Limpar) | Cabeçalho flutuante (← · "Mapa Tático" · localização · atualizar) e **uma única barra de chips** que mistura risco, período e formulário. Sem busca | Corrigir — busca + folha de filtros; busca por protocolo/bairro `[MANTER · vale o app]` (b-5) | mapas.tsx:760-869 |
| Chips de risco "Todos 8 · R1 1 · R2 2 · R3 3 · R4 …" com **contagem**, ponto colorido | Chips "Todos / [R4] Risco muito alto / [R3] Risco alto / [R2] Risco médio / [R1] Risco baixo" sem contagem | Corrigir | mapas.tsx:803-820 |
| Chip por formulário não existe | "Todos os formulários / Bueiro / Vegetação / Alagamento / Árvores" na mesma barra | Manter — funcionalidade real de vários formulários; levar para a folha de Filtros | mapas.tsx:842-867 |
| Botões à direita: estilo do mapa (agrupado) e localização, estilo vidro | 3 FABs 48 px (enquadrar, calor [só Android], estilo) com sombra | Corrigir (agrupar, 44 px, sem sombra forte); calor `[CELULAR]` | mapas.tsx:871-902 |
| Pin = círculo cheio com "R4" na cor oficial + haste; selecionado com halo; agendamento roxo com ícone calendário | Pin branco com anel/ponto na cor de risco + etiqueta "R3" embaixo; agendamento "AG" | Corrigir — pin R-cheio; manter ícone por formulário? Manter ícones de Bueiro/Vegetação/etc. (distinguem metodologia) | mapas.tsx:162-199 |
| Mapa escuro/neutro | `DARK_MAP_STYLE` em **verde-musgo** (`#111713`, `#243129`…) da direção Graphite Esmeralda, rejeitada | Corrigir — cinzas neutros (`#000`/`#1C1C1E`/`#38383A`) | mapas.tsx:70-79 |
| Folha inferior com alça: selo "R4 Risco muito alto" + ✕, endereço 22 bold, "Centro · Ana Souza · 13/12/2026", grade **Pontuação / Protocolo (mono)**, botões "Rota" (tinted) + "Ver detalhes" (cheio) | Cartão flutuante: RiskBadge + rótulo + pts + ✕, endereço, "agente · data", botões "Ver detalhes →" e "Traçar Rota" | Corrigir — folha, botões 50/12; bairro e **protocolo não são carregados** (`select` sem protocolo/bairro) | mapas.tsx:943-989, 425 |
| Prancha usa "PROT-2026/0412" | Protocolo oficial: série do município + ano + 6 dígitos (`TCS-CAT-2026-000001`), emitido pelo servidor, offline = "Pendente de sincronização" | Corrigir a **prancha** (formato antigo); no app o texto de `protocolo-doc.tsx` e do `DashboardGuide.tsx` foi atualizado (lote de defeitos) | utils/database.ts:383 |
| Toasts "Rota pronta" / "Você está aqui · precisão de 8 m"; legenda "Agendado / R1 a R4" | Sem toast nem legenda | Corrigir (legenda) / `[CELULAR]` (toast, GPS) | — |
| (sem equivalente) | Estados "Mapa indisponível offline", erro e carregamento | Manter — offline real (SQLite) | mapas.tsx:651-676 |

### Gestao-QE-fila ↔ `app/(panel)/qe/index.tsx`
Fila de revisão de qualidade. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Qualidade" + "5 vistorias aguardando análise · Cataguases" + ⟳ e ⚲ na barra; aba raiz sem "voltar" | AppHeader "Revisão de qualidade" com seta (mesmo sendo aba raiz) | Corrigir | qe/index.tsx:76-84 |
| Segmentado "Aguardando · 5 / Reenvios · 2" | Não há segmentado (reenvio só aparece como "ciclo N ↻" no valor da linha) | Corrigir (filtro local por `ciclo > 1`); semântica de reenvio `[MANTER · vale o app]` (b-7) | qe/index.tsx:97-120 |
| Linha: RiskBadge, **agente + data/hora à direita**, endereço · bairro, **protocolo mono**, selo "Ciclo 2" | RiskBadge, agente, subtítulo "rótulo · data\nendereço", "ciclo N ↻" | Corrigir — protocolo e bairro **não vêm da `qe_fila`** → `[MANTER · vale o app]` (b-5) | qe/index.tsx:46,108-117 |
| Cabeçalho "PENDENTES · 5" e rodapé "Mais antigas primeiro. Toque para conferir… o motivo é obrigatório." | Sem cabeçalho/rodapé | Corrigir | qe/index.tsx:97 |
| Folha "Filtrar por risco" (R + contagem + Limpar) | Sem filtro | Corrigir | — |
| Vazio "Fila vazia" | Igual, com texto mais longo | Manter | qe/index.tsx:91-95 |

### Gestao-QE-revisao ↔ `app/(panel)/qe/[id].tsx`
Revisar uma vistoria. Existe no app, mas a estrutura é bem diferente.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Fila" + "Revisão" + ⋯ (Copiar protocolo, Abrir no mapa, Voltar à fila) | AppHeader "Revisar vistoria" "Ciclo N · data", sem menu | Corrigir (barra e menu); "Abrir no mapa" exige coordenada na consulta | qe/[id].tsx:167-172 |
| Cabeçalho: RiskBadge 56, selo "R3 Risco alto", endereço 22 bold, bairro · tipo, protocolo mono | 1 linha de lista "Resumo" (agente, rótulo, endereço, pts) | Corrigir; protocolo/tipo `[MANTER · vale o app]` (b-5) | qe/[id].tsx:176-183 |
| Grupo: Agente (avatar) · Enviada · Pontuação · Ciclo "2 · reenviada" + nota "Reenviada pelo agente. O ciclo anterior foi devolvido em…" | Só agente e pts | Corrigir; ciclo anterior = dado inexistente (b-7) | — |
| Segmentado **Respostas / Fotos / Conferência**; Respostas = perguntas por seção com valor e **peso (+12)** + total/faixa | O app **não mostra as respostas** (`respostasJson` é lido e não usado); fotos num carrossel 110×84; checklist de 5 itens separado | Corrigir (3 abas); exibir pesos/faixa `[MANTER · vale o app]` — expõe regra de risco (b-8) | qe/[id].tsx:96,185-217 |
| Fotos: cartões com legenda e "11/12 16:31 · GPS ok", ampliar | Miniaturas sem legenda/hora/GPS | Corrigir (legenda); GPS/hora `[MANTER · vale o app]` se não gravados | qe/[id].tsx:186-194 |
| Checklist com ✓ de tint (círculo) + "Checklist · 2 de 5"; aviso "Checklist incompleto…" | Checkbox quadrado custom + banner amarelo | Corrigir | qe/[id].tsx:200-244 |
| "Nota de qualidade" linha com valor → folha 0–10 | Igual (OptionSheet) | Manter (alinhar OptionSheet, ver padrões) | qe/[id].tsx:219-226,276-290 |
| **Rodapé fixo**: "Devolver" (tinted vermelho) + "Aprovar" (cheio azul), 50/12 | Botões no fim do scroll, "Devolver" ghost com borda, lg 56/10 | Corrigir | qe/[id].tsx:247-271 |
| Devolver abre **folha com motivo (lista) + parecer obrigatório**; Aprovar abre **alerta de confirmação**; toasts de resultado | Devolver valida parecer ≥5 e envia direto; Aprovar envia **sem confirmação**; resultado por `Alert` | Corrigir (alerta de confirmação, folha); lista de "Motivo" e reenvio no app `[MANTER · vale o app]` (b-7) — `qe_revisar` só recebe parecer | qe/[id].tsx:115-144 |

### Gestao-Supervisor ↔ `app/(panel)/supervisor/index.tsx`
Prancha "Painel de supervisão" (barra "‹ Início", agenda no canto). O app não tem tela separada: `supervisor/index` **é o Início do supervisor** (aba Início, `BottomNavBar.tsx` `home('/supervisor')`), e já tem prancha própria (Inicio-supervisor, outro grupo). Comparado aqui só o que a prancha desenha.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Alerta "47 alertas críticos · Vistorias R3 e R4 pedem atenção imediata" → Mapa (cartão branco com tile vermelho) | StateBanner vermelho "N vistorias R3 ou R4" + "Ver mapa" | Corrigir (cartão em vez de banner) | supervisor/index.tsx:215-223 |
| 4 métricas: Vistorias (na organização), Críticas, Agentes (ativos agora), **anel "Meta do mês 34/50"** | 6 MetricCards (Hoje, Em campo, Fila QE, R3 e R4, Vistorias, Agentes ativos) | Corrigir (estilo, ver padrão); meta mensal **da organização** não existe (só 10 por agente) `[MANTER · vale o app]` (b-9). "Agentes ativos agora" ≠ "com vistoria hoje" (b-9) | supervisor/index.tsx:232-239, 159 |
| Segmentado **Equipe / Operações** alternando conteúdo | Sem segmentado; blocos empilhados e controlados por `layout` do painel | Manter — blocos vêm do modelo "Personalizar painel" (regra); Corrigir só se Pedro aprovar a navegação por abas | supervisor/index.tsx:225-342 |
| "Desempenho em dezembro · meta 10 por agente": barra de progresso + "Meta batida" | Linhas com avatar e "12/10" **sem barra** | Corrigir (barra + nota) | supervisor/index.tsx:299-315 |
| "Ver equipe completa", "Registro de operações · 5 mais recentes" | "Ver equipe" (ação azul), "Registro de operações" | Corrigir (rótulos) | supervisor/index.tsx:313,320 |
| Ícone de agenda abre **folha "Agendamentos · Pendentes · 3"** (sem agente → "Atribua pela Agenda da equipe") | Ícone de calendário **navega** para `/agendamentos`; "Pedidos sem agente" é bloco da página | Corrigir (folha) ou Manter (rota existente completa) | supervisor/index.tsx:181-188,281-293 |
| Título grande "Supervisão", subtítulo "Cataguases · conectado" | Título "Início", subtítulo com data · município · "Supervisor" · Conectado | Manter — é o Início (prancha Inicio-supervisor) | supervisor/index.tsx:175-194 |
| (sem equivalente) | Distribuição R1–R4 por período, "Para revisar" (QE), DashboardGuide, banners de vínculo/offline | Manter — a prancha desse bloco é Inicio-supervisor (outro grupo) | supervisor/index.tsx:242-279 |

### Admin-Inicio ↔ `app/(panel)/admin/index.tsx`
Início do administrador municipal. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Início", subtítulo "Sábado, 12 de dezembro · Cataguases (MG)", **um botão ⋯** (menu: Agenda · 3 pendentes, Personalizar painel) | Subtítulo com "Admin · Conectado/Offline"; ícones calendário (com selo) e usuário (perfil) separados | Corrigir — menu ⋯ (perfil já fica na aba Mais) | admin/index.tsx:130-159 |
| 4 métricas: Hoje (9 vistorias) · **Alto risco 6 · R4** · Total (412 laudos · Base municipal) · Agentes (11 ativos · Em campo este mês) | Total (largura toda), Realizadas hoje, **R3 e R4**, Risco médio, Agentes ativos (5 cartões) | Corrigir (estilo e ícones); "Alto risco = só R4" vs "R3 e R4" `[MANTER · vale o app]` (b-10) | admin/index.tsx:206-212 |
| **"Precisa de atenção"**: R4, **3 pedidos de acesso**, **convite expira em 1 h** | Banner vermelho "N vistorias R3 e R4" + CustomerOnboardingChecklist + DashboardGuide | Corrigir (bloco) — pedidos de acesso usa `list_operational_users` como `usuarios.tsx:52`; a linha de convite aponta para tela só-web para admin (b-11) | admin/index.tsx:165-191 |
| **Severidade** com 4 linhas: R4 6 · 1%, R3 31 · 8%, R2 97 · 24%, R1 278 · 67% (selo + rótulo oficial) | Barra de 3 segmentos: **"R3 e R4" pintado com a cor do R4**, "Risco médio", "Risco baixo e outros" (cinza) | Corrigir — viola "R1–R4 com nome/cor oficiais"; precisa contar por nível (mesmo método de `supervisor/index.tsx:61-77`, sem mudar a RPC) | admin/index.tsx:215-246, 76-77 |
| "Equipe em dezembro · meta 10": avatar, nome, "12 de 10" + barra | Igual em estrutura ("12/10" + barra) | Manter — acrescentar "de" e cabeçalho; sem diferença estrutural relevante | admin/index.tsx:250-277 |
| "Atividade recente · Ver tudo": RiskBadge, endereço, "Risco muito alto · **bairro** · agente", hora | Igual sem bairro e com "tempo relativo"; sem "Ver tudo" | Corrigir (bairro não é selecionado; "Ver tudo" → relatórios) | admin/index.tsx:279-310, 64-67 |
| **Seção "Administração"**: Equipe (Acessos da equipe), Convites de acesso **Web**, Vistorias (Modelos **Web**, Regras de risco **Web**), Personalizar painel, Guia de protocolo; "Acompanhamento": Indicadores, Relatórios técnicos, Auditoria; rodapé "Itens marcados com Web abrem no celular só para o proprietário da conta." | Só 1 grupo: "Guia de Protocolo". O resto está em Mais (`modulos.tsx`); rotas tokens/gerar-token/form-editor/editor-perguntas/risco-config são **só web** para quem não é owner (`_layout.tsx:26-35,70-74`) | Corrigir (grupos no Início) + `[MANTER · vale o app]` quem vê o quê (b-11) | admin/index.tsx:317-325 |
| Banner "Sem conexão. Os indicadores serão atualizados…" | StateBanner "Modo offline ativo" | Manter | admin/index.tsx:174-180 |

### Admin-Auditoria ↔ `app/(panel)/admin/logs.tsx`
Auditoria municipal. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Auditoria" + "Cataguases (MG) · 11 registros" + ⚲ | AppHeader "Auditoria municipal" + ⟳ | Corrigir | logs.tsx:216-223 |
| Segmentado Tudo/Hoje/7/30 dias, linha "Ação: …" com Limpar, 4 métricas (Filtrados · Hoje · Alertas · **Atores**) | Segmentado + linha "Ação" sempre visível, 4 MetricCards (Total, Hoje, Alertas, **Agentes**) | Corrigir (rótulo "Atores"; filtro "Ação" na folha ⚲) | logs.tsx:128-134, 233-241 |
| Eventos **agrupados por dia** ("HOJE · 5 · 12/12"), em **um grupo inset**: hora mono, ponto colorido, selo da ação, "há 12 min", descrição, "ator → alvo", chevron que abre detalhes | Lista de **cartões separados** (raio 12, sem agrupamento), IconTile, ator em linha com borda, expansão com `LayoutAnimation` | Corrigir | logs.tsx:153-209, 295-298 |
| Detalhes legíveis (Município, Protocolo…) | Detalhes incluem **"UID do Ator: <uuid>"** e IP | Corrigir — esconder UID; IP/ator `[MANTER · vale o app]` (dado pessoal) | logs.tsx:146-150 |
| Rodapé "Registros imutáveis, guardados por 5 anos." | Não existe | `[MANTER · vale o app]` afirma retenção (b-12) | — |
| Vazio "Sem registros / Mostrar tudo" | EmptyState sem ação | Corrigir | logs.tsx:258-264 |

### Admin-Convites ↔ `app/(panel)/admin/tokens.tsx`
Lista de convites. Existe no app (rota só-web para quem não é owner).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Convites", "8 convites emitidos · Cataguases", "+" na barra | AppHeader "Convites de acesso" com "+" | Corrigir | tokens.tsx:300-307 |
| Segmentado **Ativos · 3 / Utilizados · 3 / Expirados · 2** (uma lista por vez) | 3 MetricCards + 3 seções empilhadas com "Limpar todos" em cada | Corrigir | tokens.tsx:311-315, 382-448 |
| Linha compacta: tile, **código mono**, "Agente · Cataguases", **pílula de prazo** (1d 20h / 6h 12min / 1h 05min em verde/âmbar/vermelho), chevron | **Um cartão por convite** (código 20 bold + Badge perfil + município + prazo + linhas "Compartilhar" e "Cancelar") | Corrigir — linha curta + **folha de detalhes** (código, Copiar/Compartilhar, perfil, município, validade/"Conta criada por…", "Cancelar convite") | tokens.tsx:225-295 |
| Banner informativo vira texto de apoio | StateBanner azul "Convites são pessoais e de uso único" | Corrigir | tokens.tsx:317-321 |
| Utilizados: "Conta criada · iniciais · nome · data" (sem IP) | Mostra nome, data **e IP** | `[MANTER · vale o app]` IP (dado pessoal) | tokens.tsx:274-280 |
| "Limpar utilizados/expirados" com nota "Limpar a lista não afeta contas já criadas." | Botão "Limpar todos" com ConfirmSheet "removidos permanentemente" | Corrigir (copy) | tokens.tsx:452-463 |
| Vazio "Gere um convite…" / "Novo convite" | "Nenhum token… Gerar Token" (termo "token" na UI) | Corrigir copy: usar "convite" | tokens.tsx:373-379 |
| (sem equivalente) | Resumo "Por administrador" (só master_admin) com cota | Manter — função do master | tokens.tsx:324-370 |

### Admin-Gerar-convite ↔ `app/(panel)/admin/gerar-token.tsx`
Novo convite. Existe no app (só-web para quem não é owner).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra modal "Cancelar · Novo convite" (folha de tela cheia) | AppHeader com seta + "Defina acesso, território e validade" | Corrigir | gerar-token.tsx:210-214 |
| Cota: "Convites em dezembro **16 de 20**" + barra âmbar + "Solicitar aumento" + "Você está perto do limite mensal de convites." | "N de M **tokens usados este mês**" + barra + linha "Solicitar aumento" | Corrigir copy ("convites", mês por extenso) | gerar-token.tsx:219-248 |
| Perfil de acesso: lista com título + descrição e ✓ (sem ícone) | Lista com IconTile por perfil + ✓ | Corrigir (tirar tile ou manter? design não tem) | gerar-token.tsx:250-267 |
| Território: linha "Município · Cataguases (MG) 🔒" + rodapé | Linha com IconTile map-pin | Corrigir (cadeado) | gerar-token.tsx:329-338 |
| Validade: segmentado 24h/48h/7d/30d + linha "Data personalizada" → Data e Hora | Igual + linha "Personalizado"; campos de texto dd/mm/aaaa e hh:mm | Manter estrutura; Corrigir rótulo e campos (seletor) `[CELULAR]` | gerar-token.tsx:341-406 |
| "Gerar convite" fixo no rodapé (50/12); rodapé de expiração "Expira em …" | Banner "Revise antes de gerar" + Button lg "Gerar convite de acesso" no fim do scroll | Corrigir | gerar-token.tsx:408-424 |
| Sucesso: **folha "Convite pronto"** com código, Copiar/Compartilhar, tabela Perfil/Município/Validade/Expira em, linha da cota, "Concluído" + "Gerar outro convite" | `Modal` central com tile verde, código em caixa, Compartilhar e Fechar (volta à lista) | Corrigir; "Gerar outro convite" é comportamento novo, trivial | gerar-token.tsx:428-467 |
| Nenhuma etapa de senha | Também sem senha. Documento 00 §6d manda **pedir a senha da conta ao criar/revogar convite** | `[MANTER · vale o app]` (b-13) | gerar-token.tsx:114-168 |
| Território só do próprio município | master_admin escolhe município (chips + busca) | Manter — função do master | gerar-token.tsx:269-327 |

### Admin-Estatisticas ↔ `app/(panel)/admin/estatisticas.tsx`
Indicadores. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Indicadores" + "Cataguases · operação de campo" | AppHeader "Indicadores operacionais" | Corrigir | estatisticas.tsx:122-124 |
| Segmentado 7/30/90 dias + legenda "06 a 12 dez 2026" | Segmentado; sem intervalo de datas | Corrigir | estatisticas.tsx:127-129 |
| 4 métricas com ícone: Vistorias · R3 e R4 · R1 · R2 | Total · R3 e R4 · Risco médio · Risco baixo (cartões com borda) | Corrigir (estilo, ícones) | estatisticas.tsx:144-152 |
| "Vistorias por dia": barras azuis com valor, **linha tracejada da média diária**, "média 6,9 por dia"; 7 ou 14 dias | Barras com valor e rótulo, fundo cinza por barra; sem média | Corrigir (média e legenda) | estatisticas.tsx:97-110, 180-200 |
| "Distribuição por risco · N vistorias": **4 linhas R1–R4** com selo, rótulo, n e % | 3 linhas: **"R3 e R4" com cor do R4**, "Risco médio", "Risco baixo" | Corrigir — viola cor/nome oficiais de R3 e R4 | estatisticas.tsx:156-176 |
| **"Ritmo"**: gráfico acumulado vs ritmo constante | Não existe | Corrigir (se aprovado; dado já está em memória) ou Manter por escopo | — |
| "Equipe": Agentes ativos, Média por agente, Recorde + "Mais vistorias" com **fatia %** e iniciais; nota "…sem rascunhos." | Grupo com as 3 linhas; "Top Agentes" com #posição, nome, município, "N vistorias" | Corrigir (fatia %, nota); "sem rascunhos" exige conferir a query | estatisticas.tsx:204-237 |
| (sem equivalente) | Banner "Sem dados no período"; EmptyState "Sem agentes" | Manter | estatisticas.tsx:135-139 |

### Admin-Formularios ↔ `app/(panel)/admin/form-editor.tsx`
Modelos de vistoria. Existe no app (rota só-web para quem não é owner).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Modelos de vistoria" + "4 modelos · Cataguases (MG)" + "+" | AppHeader + "+" que alterna painel de criação **inline** acima da lista | Corrigir — "Novo modelo" em folha (Cancelar · Criar) | form-editor.tsx:192-229 |
| 2 métricas (Publicados/em uso · Em preparação/rascunhos) | Igual | Corrigir só estilo do cartão | form-editor.tsx:235-238 |
| Linha: tile laranja, **título (1 linha)**, descrição, "Versão 3 · atualizado 10/12/2026", selo + **⋯** (folha: Editar perguntas, Duplicar, Publicar/Despublicar, Excluir) | **Cartão com 4 ações em texto** (Editar/Duplicar/Publicar/Excluir 2×2) e `Alert` nativos para confirmar | Corrigir (⋯ + folha + alerta) | form-editor.tsx:258-292 |
| Banner vira rodapé "Rascunhos não aparecem para os agentes…" | StateBanner "Publicação controlada" | Corrigir | form-editor.tsx:239-245 |
| "Atualizado" na linha | Só "Versão N" (a data é buscada mas não mostrada) | Corrigir | form-editor.tsx:44,264 |

### Admin-Perguntas ↔ `app/(panel)/admin/editor-perguntas.tsx`
Editor de perguntas. Existe no app (só-web para quem não é owner), estrutura bem diferente.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Modelos" + "Perguntas" + 👁 prévia + "+" ; cabeçalho do modelo (tile, título, "6 perguntas · versão 3 · Publicado") | AppHeader com nome do modelo + barra de ferramentas com Badge e botões "Prévia"/"Salvar" | Corrigir | editor-perguntas.tsx:600-613 |
| Cartão "Nova versão ao salvar… vira a versão 4 e as vistorias em andamento continuam na versão 3" | StateBanner amarelo "…será registrada como versão N+1" | Corrigir (copy e estilo); a regra "em andamento ficam na versão anterior" `[MANTER · vale o app]` — só descrever se for verdade no servidor (b-14) | editor-perguntas.tsx:617-621 |
| Lista compacta de perguntas (nº 01, título, "Cartões · Obrigatória · Estrutura · Ima…", chevron) com "Reordenar" (modo arrastar) | Cartões **expansíveis** com setas ↑↓, lápis, lixeira por pergunta; edição inline | Corrigir — editar numa folha de tela cheia | editor-perguntas.tsx:350-481 |
| Folha de edição: Texto, Tipo (Cartões/Lista/Texto/Foto, com descrição), Preenchimento + Grupo, Opções com **peso − / +**, **Imagem de referência (16:9, Trocar/Remover)**, "Remover pergunta" | Campos equivalentes; peso 0–100 com botões −5/+5; **sem imagem de referência**; tipo "Cards" | Corrigir (estrutura/rótulo "Cartões"); passo do peso e escala `[MANTER · vale o app]`; imagem de referência = dado/armazenamento inexistente no editor `[MANTER · vale o app]` | editor-perguntas.tsx:90-99, 255-266 |
| "Salvar versão 4" rodapé fixo 50/12 | "Salvar" pequeno no topo | Corrigir | editor-perguntas.tsx:608 |
| Erro por pergunta como banner "Pergunta incompleta" | `Alert` + abre a pergunta | Corrigir | editor-perguntas.tsx:154-163 |
| Prévia = folha "Pré-visualização" com pesos | `Modal` pageSheet com cores de peso (verde/âmbar/laranja/vermelho) | Corrigir cores — peso não é risco, não usar a escala R1–R4 visualmente | editor-perguntas.tsx:675-681 |

### Admin-Personalizar ↔ `app/(panel)/admin/personalizar-dashboard.tsx`
Personalizar painel por papel. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Início" + "Personalizar painel"; segmentado Agente/Supervisor/Admin | AppHeader + subtítulo; segmentado | Corrigir (barra) | personalizar-dashboard.tsx:92-101 |
| Texto de apoio simples "O modelo vale para toda a organização…" | StateBanner azul | Corrigir | personalizar-dashboard.tsx:107-111 |
| "BLOCOS · 4 DE 5 VISÍVEIS"; linha com **alça ≡**, título, descrição, **Switch verde** (item oculto fica esmaecido); "Mover bloco" em folha (topo/cima/baixo/fim) | Setas ↑↓ em coluna 44×44, Switch `trackColor primary` (azul), sem contador | Corrigir (alça, verde de sucesso do iOS, contador) `[CELULAR]` arrastar | personalizar-dashboard.tsx:113-144 |
| Rodapé cita "Avisos automáticos (offline **e cobrança**)" e a ordem de precedência | Banner cita "(offline/**cobrança**)" | Corrigir — retirar "cobrança" (cobrança desativada) na prancha e no app | personalizar-dashboard.tsx:110 |
| **Prévia** do painel por papel + "Nenhum bloco visível. Só os avisos automáticos aparecem." | Não existe | Corrigir (opcional) | — |
| "Modelo salvo" desabilitado até alterar + link "Restaurar padrão" | Botão cheio "Salvar modelo/Modelo atualizado" + Button secundário "Restaurar padrão do sistema"; `Alert` nativo | Corrigir (link azul, folha de alerta) | personalizar-dashboard.tsx:146-161, 80-85 |

### Admin-Protocolo ↔ `app/(panel)/admin/protocolo-doc.tsx`
Guia do protocolo. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho com tile azul + "Protocolo documental" | AppHeader + StateBanner "Identificador permanente" | Corrigir | protocolo-doc.tsx:76-91 |
| "O QUE É" em grupo + rodapé "É permanente…" | Igual em conteúdo, com banner extra | Corrigir | protocolo-doc.tsx:93-100 |
| Anatomia **interativa**: toque numa parte destaca e mostra a linha explicativa (Data com ✓) | Estática: 4 fichas + 4 linhas de legenda | Corrigir `[CELULAR]` (toque) | protocolo-doc.tsx:103-131 |
| Exemplos "em Cataguases", linhas **tocáveis que copiam** (toast "Protocolo copiado") | Exemplos de Campinas/São Paulo/Rio, **sem copiar** | Corrigir | protocolo-doc.tsx:134-148 |
| "Caracteres do hash · 32" em **grade de células** + nota "Fora do hash: I, O, 0 e 1" | Dois blocos de texto corrido | Corrigir | protocolo-doc.tsx:151-168 |
| FAQ expansível (6 perguntas) | Mesmas 6 | Manter | protocolo-doc.tsx:16-63 |
| Textos dizem que o hash deriva do UUID "mesmo em aparelhos diferentes" | O código diz que o protocolo é **emitido pelo servidor** e nunca gerado no aparelho | `[MANTER · vale o app]` revisar o texto (b-6) | protocolo-doc.tsx:22-23, 34-35; utils/database.ts:383 |

### Admin-Relatorios ↔ `app/(panel)/admin/relatorios.tsx`
Relatórios técnicos. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Relatórios técnicos" + "7 vistorias · toque para abrir o laudo" + ⚲ | AppHeader "Relatórios técnicos" | Corrigir | relatorios.tsx:149 |
| Busca iOS "Endereço ou agente" + segmentado 7/30/90/Todos + linha "Risco: …/Limpar" | Dois campos de busca (município só master) + segmentado + linha "Risco" sempre visível | Corrigir — "Risco" na folha ⚲; Manter filtro por município (master) | relatorios.tsx:165-198 |
| **Uma faixa** com Total + R4/R3/R2/R1 (número + selo) | **5 cartões em rolagem horizontal** com `tone` — **R3 sai em vermelho** (`tone: 'danger'`) e R2 amarelo genérico | Corrigir — viola cor oficial do R3 | relatorios.tsx:153-161 |
| Linhas **agrupadas por período** ("MAIS RECENTES · ÚLTIMOS 30 DIAS" em 1 grupo), RiskBadge, endereço, **bairro · agente**, data, selo de risco + **protocolo mono · pts** | Cada vistoria é um **cartão separado** (`marginBottom: 10`), subtítulo "rótulo · município\nagente · data · Npts"; **sem protocolo** | Corrigir; protocolo na lista `[MANTER · vale o app]` (b-5) | relatorios.tsx:38-53, 252 |
| "Carregar mais" como linha azul no fim do grupo | Button secundário cheio | Corrigir | relatorios.tsx:209-218 |

### Admin-Risco ↔ `app/(panel)/admin/risco-config.tsx`
Regras de risco (faixas de pontuação). Existe no app (só-web para quem não é owner).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Início · Regras de risco · **Editar**" (texto azul) | AppHeader com ícone lápis/✕ | Corrigir | risco-config.tsx:150-157 |
| Cabeçalho (tile vermelho "Faixas de pontuação", "Sincronizado com o município · 10/12 16:42") e **um único** cartão "Ainda não entram no cálculo" | **Dois** StateBanners (sincronização + "Estas faixas ainda não entram no cálculo") | Corrigir (cabeçalho com sincronização; 1 cartão) | risco-config.tsx:161-170 |
| "ESCALA": barra R1–R4 contínua com marcas 0/25/50/75/100+ | Não existe | Corrigir | — |
| "NÍVEIS": RiskBadge, rótulo oficial, orientação, "0–24 pts" mono; R4 como "75+" | Linha "R1 · Risco baixo" com faixa "75–∞ pts" | Corrigir ("75+" em vez de "∞") | risco-config.tsx:210-220, 136-137 |
| Edição **no mesmo layout**: Mínimo/Máximo com **− / +** e "Fixo" em R1-mín e R4-máx; "Cancelar · Salvar" na barra; "Restaurar padrão" | Troca para cartões com **campos de texto numéricos**, botões "Salvar regras" e "Restaurar padrão" cheios; ConfirmSheet ao restaurar | Corrigir (passo −/+, Fixo). Validação (faixas contínuas) igual: Manter | risco-config.tsx:172-208, 79-92 |
| Alerta de restauração "As faixas voltam a 0–24, 25–49, 50–74 e 75+" | "A configuração personalizada será removida para todos os administradores" | Corrigir copy; efeito global `[MANTER · vale o app]` ao confirmar | risco-config.tsx:231-239 |
| (código) | `confirmarReset` chama o RPC fora de `try/catch` e relança `throw` (erro de rede = promessa rejeitada sem aviso) | `[MANTER · vale o app]` offline: o que fazer ao restaurar sem internet (b-15) | risco-config.tsx:115-126 |

### Admin-Usuarios ↔ `app/(panel)/admin/usuarios.tsx`
Acessos da equipe. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Acessos da equipe", "6 ativos · 3 pendentes · Cataguases" e "+" (novo convite) | AppHeader "Acessos da equipe" "N de M pessoas", sem "+" | Corrigir ("+" → Gerar convite, só se permitido (b-11)) | usuarios.tsx:200-204 |
| Busca iOS + segmentado Todos/Ativos/**Pendentes · 3** (contagem) | Busca com borda + segmentado sem contagem; 2 MetricCards (Acessos ativos, Aguardando análise) | Corrigir (remover métricas redundantes, contagem no segmento) | usuarios.tsx:208-260 |
| Cartão **"3 pedidos de acesso"** → filtra pendentes | StateBanner âmbar "N acessos pendentes" + "Ver" | Corrigir (estilo) | usuarios.tsx:213-223 |
| Lista **um grupo** "TODAS AS PESSOAS · 9": avatar colorido com iniciais, nome, "Agente · e-mail", selo "Pendente", chevron → **folha "Acesso"** | **Um cartão por pessoa** (tile, 3 Badges perfil/município/situação, linhas "Bloquear/Aprovar acesso" e "Redefinir Senha" inline) | Corrigir | usuarios.tsx:269-306 |
| Folha "Acesso": **perfil editável** (Agente/Supervisor/…), "Aprovar acesso", **"Recusar pedido"**, "Desativar/Reativar acesso" com explicações; nota "A redefinição de senha fica com o Master." | Só aprovar/bloquear com ConfirmSheet; sem trocar perfil, sem recusar; "Redefinir Senha" (master_admin) em `Modal` | `[MANTER · vale o app]` trocar perfil e "Recusar pedido" são permissão/papel (b-16); resto Corrigir | usuarios.tsx:75-113, 296-303 |
| Rodapé "Novas pessoas entram por convite de acesso" (link) | Não existe | Corrigir | — |
| Paginação "Carregar mais usuários" (20 por página) | Não existe no design | Manter — dado real | usuarios.tsx:307-316 |

---

### 2.6 Master e Interno

### Barra de abas (§6b) — conferência

| Perfil (§6b) | O que o app faz | Decisão | Arquivo:linha |
|---|---|---|---|
| Master: Início · Municípios · Mapa · Avisos · Mais | Igual (`master_admin`). Se a conta não tem organização ou "comunicados" está desligado, Avisos vira Perfil; a prancha mostra Avisos sempre (com selo 2). | Manter — igual ao §6b; a troca por Perfil é regra de dado/plano. `[MANTER · vale o app]` se Master sem organização deve mesmo perder a aba Avisos. | components/BottomNavBar.tsx:66, 74-79 |
| Equipe interna, owner no modo "Acompanhar": Início · Municípios · Mapa · Qualidade · Mais | Igual. | Manter | components/BottomNavBar.tsx:49-51 |
| Equipe interna, owner no modo "Administrar e operar" | Início · Vistorias · Mapa · Mais (sem Municípios nem Qualidade), diferente do §6b e da prancha Interno-Inicio (que mostra Municípios + Qualidade com selo 5 em todos os perfis). | `[MANTER · vale o app]` — o §6b não separa os dois modos do owner; hoje "operar" troca Municípios/Qualidade por Vistorias. | components/BottomNavBar.tsx:48-51, 41-47 |
| Equipe interna, programador: Início · Municípios · Mapa · Qualidade · Mais | Início · (Mapa se tiver permissão) · Mais. O código diz que rota e servidor recusam Municípios/Qualidade ao programador. | `[MANTER · vale o app]` — papel/permissão do programador; o §6b e a prancha prometem mais abas do que ele pode abrir. | components/BottomNavBar.tsx:58-63; `services/OwnerExperienceService.ts:34` (`master` só owner/master_admin) |
| Suporte e auditoria (não estão no §6b; a prancha "Ver como" os mostra com as 5 abas) | Início · Perfil · Mais (se não têm operação de campo). | `[MANTER · vale o app]` — papéis suporte/auditoria sem linha no §6b. | components/BottomNavBar.tsx:64-65 |
| Onde a barra aparece | Só em `/internal`, `/master` e `/master/municipios` (e telas de outros grupos). Não aparece em `master/logs`, `master/treinamentos`, `master/contratacoes`, `internal/administracao`, `equipe`, `tokens`, `modo`, `console`. As pranchas mostram a barra (Mais ativo) em Master-Logs, Master-Treinamentos e Interno-Administracao; sem barra em Contratações, Equipe, Modo, Tokens, Console. | Corrigir — incluir `/master/logs`, `/master/treinamentos` e `/internal/administracao` em `NAVBAR_VISIBLE_PATHS` (e `matches` usa `endsWith`, então `/internal` hoje também casaria `…/internal`). | components/BottomNavBar.tsx:96-100 |

---

### Master-Inicio ↔ `app/(panel)/master/index.tsx`
Resumo: painel global do master (alerta R3/R4, 6 atalhos-métrica, distribuição de risco com folha por município, ferramentas, últimas operações, tops). A tela existe e cobre a maior parte, mas com blocos diferentes e sem R1–R4 oficiais.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho: título grande "Início", subtítulo data · "Rede TCS", linha de status "● Conectado · Master operacional · 22:04", à direita agenda com selo + avatar com iniciais | Título grande + subtítulo "data · Master operacional/municipal"; sem linha de status/hora; à direita agenda com selo e botão genérico com ícone de usuário (não iniciais) | Corrigir — avatar com iniciais como em `app/(panel)/internal/index.tsx:182-189`; linha de conexão é opcional | app/(panel)/master/index.tsx:174-206 |
| Alerta crítico = cartão branco clicável "214 alertas críticos · Vistorias R3 e R4 que exigem acompanhamento", ícone vermelho, chevron | `StateBanner` danger "N vistorias em R3 e R4" + botão "Ver" | Corrigir — texto "alertas críticos" vs. "vistorias em R3 e R4"; trocar por cartão com linha clicável. Texto é decisão de conteúdo, não regra. | app/(panel)/master/index.tsx:225-233 |
| 6 cartões de métrica com ícone + chevron levando à tela (Vistorias, Alto risco, Usuários, Municípios, Treinamentos, Contratações "3 em aberto"), rótulo colorido acima do número, nota abaixo | `MetricCard` sem ícone, sem toque, número acima do rótulo, cartão com borda 1 px e raio 10, régua colorida; Vistorias ocupa largura inteira; "Turmas abertas" só se >0; não há cartão de Contratações | Corrigir (estilo do cartão: ver padrão (a)1). Cartão de Contratações: `[MANTER · vale o app]` — a tela está bloqueada para master (ver Master-Contratacoes). | app/(panel)/master/index.tsx:247-261 |
| Distribuição de risco: lista R1…R4 com código, nome oficial e contagem ("n = 3.912") e botão "Ver por município" (folha "Risco por município" com legendas "R3–R4 · médio e alto" / "R1–R2 · risco baixo e médio") | Barra de 2 trechos só com R3+R4 em vermelho (`theme.error`) e restante cinza; legenda "R3 e R4 / R1 e R2" sem nome; folha por município com a mesma legenda | Corrigir — regra do projeto: R1–R4 sempre com nome/cor oficiais (Risco baixo, Risco médio, Risco alto, Risco muito alto). A quebra R1/R2/R3/R4 não vem do RPC atual (`get_dashboard_kpis_master` devolve só total e alto risco): `[MANTER · vale o app]` criar/ajustar RPC ou manter só R3+R4 com nomes e cores corretas. | app/(panel)/master/index.tsx:310-335, 369-379, 68-85 |
| "Ferramentas master": Municípios, Contratações (3 em aberto), Treinamentos (18/40 · expira 14/12 17:00), Auditoria global | Grupo sem título com Treinamentos (só se há turma) e "Equipe — Desempenho geral dos agentes"; **não há** linha para Municípios (está na barra), Contratações nem Auditoria global; nenhuma tela do app leva a `master/logs` ou `master/contratacoes` | Corrigir ou `[MANTER · vale o app]` — as duas telas existem mas não têm entrada (ver rotas bloqueadas). | app/(panel)/master/index.tsx:264-284 |
| "Registro de operações · 5 mais recentes": código de risco, endereço, "quem · cidade", quando | Idem em lista inset com `RiskBadge`, endereço, "agente · município · tempo · nome do risco" (usa nomes oficiais) | Manter — equivalente. Confirmar que o título nunca cai no id da vistoria (usa endereço, ok). | app/(panel)/master/index.tsx:287-307 |
| "Top municípios" e "Top agentes do mês" com posição numérica | "Municípios com mais vistorias" / "Agentes do mês", ícone no lugar da posição, "Nº lugar" no subtítulo; top 4 (design 5) | Corrigir (posição como numeral à esquerda) — detalhe visual | app/(panel)/master/index.tsx:410-437 |
| Nada além disso | Blocos extras: `DashboardGuide` inline e linha "Guia de protocolo"; banners "Avisos dependem de uma organização" e "Sem conexão" | Manter — guia/avisos de estado úteis; `[MANTER · vale o app]` se `DashboardGuide` deve sair do Início. Banner offline: o painel global precisa de internet; os "dados locais" só valem para o resto do app. | app/(panel)/master/index.tsx:208-223, 439-451 |

### Master-Municipios ↔ `app/(panel)/master/municipios.tsx` (aba Municípios)
Resumo: "Rede municipal" com busca, 4 totais, lista por volume com domínios de e-mail expansíveis, folha "Novo município" e confirmação de remover domínio. Existe no app.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra de navegação: "‹ Início" · título "Rede municipal" · "+" (todo master) | Título grande "Municípios" sem voltar (é aba); "+" só para `owner` (`podeAdministrar`) | Manter o título grande (é aba); `[MANTER · vale o app]` — hoje master não cadastra município no app. Comentário no código diz que é decisão (só proprietário). | app/(panel)/master/municipios.tsx:58-59, 284-299 |
| Ordem: busca → "9 municípios registrados" → 4 cartões 2×2 (Municípios, Vistorias, Agentes, Alto risco) | Título+subtítulo (contagem) → busca → cartões em fila horizontal 112 px (rola de lado) | Corrigir — grade 2×2 como na prancha; rótulo "R3 e R4" no app vs. "Alto risco" na prancha (usar o nome oficial). | app/(panel)/master/municipios.tsx:342-363 |
| Linha: posição, "Cidade (UF)", "N vistorias · N agentes · N% alto risco", selo "N alto" vermelho, chevron | Ícone de pin colorido, só o nome (sem UF), resumo "N vistorias · N agentes · N em R3 e R4 (p%)", valor "1º", chevron | Corrigir — posição à esquerda, selo com a contagem, UF (o RPC não devolve UF; `[MANTER · vale o app]` se for preciso expor). | app/(panel)/master/municipios.tsx:378-387 |
| "Novo município" = folha com Cancelar/Cadastrar, campos agrupados (Município, Estado, UF) e nota | Formulário inline que abre sobre a lista, botão "Cadastrar município" de largura total; erros por `Alert` | Corrigir — folha em vez de formulário inline; erros no campo (a prancha mostra erro por campo). | app/(panel)/master/municipios.tsx:302-340, 164-209 |
| Domínios de e-mail: lista com remover, "Adicionar domínio" (campo `@`), confirmação "Remover domínio?" em folha, toast ao salvar | Dentro da linha expandida: título "DOMÍNIOS…", ícones plus/minus, campo + botão ✓ de 44 px; remover por `Alert`; erros por `Alert` | Corrigir (acabamento) — usar folha/confirmação e toast padrão do kit | app/(panel)/master/municipios.tsx:389-458, 129-233 |
| Estado vazio "Nenhum município / Ajuste a busca ou cadastre o primeiro território." | Igual, mas troca o texto por "Ajuste a busca." se não for owner | Manter | app/(panel)/master/municipios.tsx:365-367 |
| Rodapé "Toque num município para ver e editar os domínios…" | "Toque em um município para ver os domínios…" (sem "editar", pois só o owner edita) | Manter | app/(panel)/master/municipios.tsx:368-372 |

### Master-Contratacoes ↔ `app/(panel)/master/contratacoes.tsx` (sem preço/cobrança)
Resumo: análise manual de pedidos de plano (3 contadores, filtro segmentado, cartão por pedido com contato, mensagem e ações, folha de revisão). A tela existe, mas **está inalcançável**: nenhum menu leva a ela e a guarda de rota a bloqueia (ver abaixo).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Linha "Condição · Sem cobrança" em todo pedido | Linha "Condição" só aparece se `billingActive` (hoje desligada, não aparece). Se a cobrança for religada o código mostra `formatPlanPrice(...)/mês ou /ano` a partir de `COMMERCIAL_PLANS` (preço e ciclo anual) | Corrigir — remover o ramo de preço (e `formatPlanPrice`, `annualPriceCents`, `billing_cycle`) para nunca mostrar R$/anual; mostrar "Sem cobrança" ou nada. Texto da linha: `[MANTER · vale o app]`. | app/(panel)/master/contratacoes.tsx:20, 203-205, 224-229 |
| Cartão: plano + "dd/mm/aaaa hh:mm · CT-0087" (código legível do pedido), selo de situação 22 px raio 6 | Plano + `toLocaleString('pt-BR')` (traz segundos), selo pílula com ícone; **sem código legível**: o pedido só tem `id` uuid | Corrigir data (sem segundos) e selo. Código tipo CT-nnnn não existe no dado → `[MANTER · vale o app]` (criar número do pedido ou ficar sem). Nunca exibir o uuid. | app/(panel)/master/contratacoes.tsx:213-222, 32-47 |
| Contato com ícone-tile (pessoa/e-mail azul/telefone verde), mensagem entre aspas sem rótulo | Nome, e-mail e telefone em linhas com tile (ok); mensagem com rótulo "Mensagem do contato" | Manter — equivalente; rótulo é opcional. | app/(panel)/master/contratacoes.tsx:231-255 |
| Ações: "Registrar contato", "Ativar plano", "Recusar solicitação" | "Marcar contato iniciado" (só se pendente), "Ativar plano", "Recusar solicitação" | Corrigir rótulo "Registrar contato" (ou manter; texto) — baixa prioridade | app/(panel)/master/contratacoes.tsx:58-62, 257-265 |
| Folha "Revisar contratação" com aviso "Sem conta aprovada… Abrir tokens de acesso" **antes** de confirmar, campo "Observação interna" | Modal central com ícone, texto e campo; o aviso de falta de conta só aparece depois, em `Alert` ("Aguardando cadastro"), e sem botão para abrir tokens | Corrigir (folha + aviso antes + atalho para `internal/tokens`) — mas ativar plano é regra de negócio: `[MANTER · vale o app]` | app/(panel)/master/contratacoes.tsx:272-296, 140-146 |
| Contadores em 3 cartões lado a lado; segmentado Em aberto/Ativadas/Encerradas/Todas | Contadores em rolagem horizontal (120 px cada, passa de 390); segmentado igual | Corrigir (3 cartões em fila sem rolar) | app/(panel)/master/contratacoes.tsx:177-185, 304-306 |
| Barra de abas ausente (ok) e cabeçalho "‹ Início" | `AppHeader` (seta, título à esquerda) | Corrigir (padrão a2) | app/(panel)/master/contratacoes.tsx:174 |
| — | `loadRequests` sai cedo se o papel não é `master_admin`, **sem** desligar o `loading`: o proprietário vê "Carregando…" para sempre. Já o `master_admin` é redirecionado para `/modulos` por `WEB_ONLY_ROUTES` (só owner passa). Resultado: ninguém usa a tela no app. | `[MANTER · vale o app]` — quem pode abrir Contratações no app (master? owner? só web?). | app/(panel)/master/contratacoes.tsx:81; `app/(panel)/_layout.tsx:27-35, 87-91`; sem links em `modulos.tsx` |

### Master-Logs ↔ `app/(panel)/master/logs.tsx` (Auditoria global)
Resumo: auditoria global com filtros Papel e Período e linhas expansíveis. Existe, mas também sem entrada e bloqueada para master (`WEB_ONLY_ROUTES`).
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Sem cartões de indicador; dois segmentados com rótulos "PAPEL" / "PERÍODO" e contagens ("Todos 9 · Admin 6 · Agente 0 · Superv. 3") | 4 `MetricCard` (Total/Admins/Agentes/Supervisores) em rolagem horizontal, dois segmentados sem rótulo nem contagem ("Admins", "Agentes") | Corrigir — remover os cartões, rotular os filtros e mostrar contagem. | app/(panel)/master/logs.tsx:193-206, 70-75 |
| Lista agrupada única: selo colorido (Aprovação/Token/Bloqueio/Formulário) + "há 18 min", título da ação, "Ator · Papel · Cidade", chevron | Um cartão por registro (raio 12, espaço 10), `IconTile` + título + tempo, meta "ator · município" (sem papel), chevron | Corrigir — lista inset com hairline; incluir o papel na meta | app/(panel)/master/logs.tsx:209-251, 305-306 |
| Expandido: Data e hora, Papel (rótulo "Admin"), Alvo, ID do alvo, bloco monoespaçado de dados | `DetailRow` com ícone: Ação, Data e hora, Papel **bruto** (`admin`, `master_admin`), "Alvo (id)" bruto, bloco JSON | Corrigir papel em português. Alvo (id): para vistoria pode ser uuid — a regra diz que protocolo nunca aparece como id técnico: `[MANTER · vale o app]` ocultar, trocar pelo código TCS ou manter só para auditoria. | app/(panel)/master/logs.tsx:254-278, 261-266 |
| Exportar: ícone de compartilhar no topo; legenda "Todos os municípios · 9 registros" abaixo do cabeçalho | `AppHeader` com ícone download "Exportar CSV" (grava arquivo e abre folha de compartilhar); legenda dentro do cabeçalho | Manter exportação (função); mover legenda (padrão a2). CSV leva `alvo_id` cru: ver acima. | app/(panel)/master/logs.tsx:140-189 |
| Vazio: "Sem registros… [Mostrar tudo]" e dica "Toque num registro para ver os dados enviados." | Vazio sem botão; sem dica | Corrigir (botão que limpa filtros) — detalhe | app/(panel)/master/logs.tsx:214-220 |
| Barra de abas visível, "Mais" ativo | Sem barra | Corrigir (ver bloco de abas) | components/BottomNavBar.tsx:96-100 |
| — | `RoleFiltro` inclui `master_admin` mas não há opção para ele; tela inalcançável (sem link, guarda bloqueia não-owner) | `[MANTER · vale o app]` — quem vê a Auditoria global e por onde entra. | app/(panel)/master/logs.tsx:40, 70-75; `_layout.tsx:29, 87-91` |

### Master-Treinamentos ↔ `app/(panel)/master/treinamentos.tsx`
Resumo: turmas presenciais com token coletivo, participantes, encerrar, criar turma. Existe e está próxima da prancha; diferenças de acabamento.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Dois cartões com ícone e rótulo colorido ("Turmas abertas", "Participantes · 18 de 40 vagas") | `MetricCard` simples; participantes "18 de 40" sem "vagas" | Corrigir (padrão a1) | app/(panel)/master/treinamentos.tsx:260-263 |
| Cartão da turma: nome + selo (Ativo/Agendado/Encerrado, 22 px raio 6 sem ícone), período; "Token da turma" em mono grande com copiar/compartilhar | Igual na estrutura; selo pílula com ícone; token `title3` mono (design 20/26) | Manter estrutura; Corrigir selo (padrão a3) | app/(panel)/master/treinamentos.tsx:273-309, 452-463 |
| Linha "Participantes 18 de 25" com **barra de progresso**; "Criado por"; "Ver participantes" com ícone-tile e chevron; "Encerrar turma" em vermelho | "Participantes" com valor "N de M" (a linha inteira abre a lista), sem barra; "Criado por" (fallback "Master"); sem linha "Ver participantes"; "Encerrar turma" igual | Corrigir — barra de progresso e linha "Ver participantes" com tile | app/(panel)/master/treinamentos.tsx:311-319 |
| Folha "Nova turma" (Cancelar/Criar na barra), campos agrupados, botão "Gerar" token, nota "O token coletivo vale… até o fim do período"; erros por campo | Folha própria (alça + "Criar treinamento"), `FormField`s, botão ✓ para gerar, botão "Criar turma" embaixo, erros por `Alert`; banner "Formulários liberados" igual | Corrigir (erro por campo, nota do período); resto manter | app/(panel)/master/treinamentos.tsx:326-397, 136-177 |
| Participantes: folha com avatar de iniciais, nome, "Entrou em", selo Ativo/Encerrado; vazio "Ninguém conectado" | Lista "N. nome" + "status · entrou em dd/mm/aaaa hh:mm", sem avatar, selo ou iniciais; vazio "Nenhum participante / Ninguém entrou nesta turma ainda." | Corrigir (acabamento) | app/(panel)/master/treinamentos.tsx:399-437 |
| Copiar token: toast "Token copiado"; "Pronto para compartilhar" | `Alert` "Token copiado" | Corrigir (toast) `[CELULAR]` para ver o efeito | app/(panel)/master/treinamentos.tsx:179-182 |
| Cabeçalho "‹ Início", título central, "+" | `AppHeader` (seta, título à esquerda, "+" na cor primária) | Corrigir (padrão a2) | app/(panel)/master/treinamentos.tsx:246-253 |
| Encerrar: "Encerrar treinamento? … Participantes com esse token não conseguirão acessar novamente." | `Alert` com o mesmo texto | Manter | app/(panel)/master/treinamentos.tsx:209-229 |
| Barra de abas visível, "Mais" ativo | Sem barra (só `/master` e `/master/municipios`) | Corrigir (ver bloco de abas) | components/BottomNavBar.tsx:96-100 |
| Fora do desenho | Listar/criar/encerrar turmas e listar participantes exigem internet; nada em fila offline | `[MANTER · vale o app]` — comportamento sem internet (hoje falha com `Alert`). | app/(panel)/master/treinamentos.tsx:113-125, 136-177 |

### Interno-Inicio ↔ `app/(panel)/internal/index.tsx`
Resumo: início da equipe interna por perfil (executivo, técnico, suporte, comercial, auditoria), "Exige atenção", "Acesso rápido". Existe e segue a prancha de perto.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho: sino com selo + ícone "Ver como" (só protótipo) + avatar de iniciais; subtítulo "Proprietário TCS · Sábado, 12 de dezembro" | Sino com selo + avatar de iniciais; subtítulo "data · papel" (ordem invertida: a prancha põe o papel primeiro) | Manter (ícone "Ver como" é recurso de protótipo); Corrigir ordem do subtítulo se quiserem fidelidade | app/(panel)/internal/index.tsx:164-192 |
| Seção "Visão executiva" + "Atualizado 13:42" + descrição do papel ("Acompanhe a operação sem misturar sua conta com uma prefeitura.") | `SectionHeader` com título do papel e subtítulo fixo "Informações reais liberadas pelo seu perfil"; sem hora de atualização | Corrigir (texto por papel; hora da última leitura) | app/(panel)/internal/index.tsx:31-36, 207-208 |
| Métricas em grade 2×2/3×2: rótulo colorido por situação, número, nota "Acompanhar"/"Exige ação" | `MetricCard` (borda 1, raio 10, número acima do rótulo); tom por índice (`index===0` primário, `%3` aviso, resto sucesso) — a cor não reflete situação real | Corrigir (padrão a1); `[MANTER · vale o app]` regra de tom (acompanhar/exige ação) deveria vir do servidor, não do índice | app/(panel)/internal/index.tsx:212-221 |
| Métricas "Contas em teste" e "Em teste" mostram conceito de teste/assinatura | Rótulos vêm do RPC `get_internal_dashboard`; o app não fixa o texto | `[MANTER · vale o app]` — conferir que o servidor não devolve "teste", preço ou cobrança (regra do projeto). A própria prancha traz "Contas em teste"; avisar o coordenador. | app/(panel)/internal/index.tsx:38-50, 113-116 |
| "Exige atenção" com contagem "3 · informado pelo servidor", cartão agrupado com ícone laranja | Grupo inset "Exige atenção", ícone laranja, sem contagem | Corrigir (contagem no cabeçalho, opcional) | app/(panel)/internal/index.tsx:232-243 |
| "Acesso rápido · N ferramentas": Administrar TCS, Qualidade, Vistorias, Equipe interna, Tokens ("Convites e validade"), Nova vistoria, Vistoria de teste, Modo do proprietário, Minha conta ("Acesso e segurança") | Mesma lista e mesma regra de aparecimento (operar/teste/modo); Tokens "Consultar e gerenciar convites"; Minha conta "Perfil, acesso e segurança" | Manter — textos dos subtítulos diferem pouco | app/(panel)/internal/index.tsx:137-155, 245-255 |
| Nota final "Ativação de módulos, permissões, planos… somente pelo painel web" quando não está operando | `StateBanner` com a mesma ideia, título "Administração disponível na web" (a prancha tem só nota de rodapé); cita "planos" | Manter; `[MANTER · vale o app]` — "planos" cita assunto comercial (inofensivo, sem preço) | app/(panel)/internal/index.tsx:257-261 |
| Estados sem internet/erro | Banner "Sem conexão" e "Atualização indisponível" (a prancha não mostra); métricas não ficam em cache | `[MANTER · vale o app]` — indicadores internos sem cache offline (só mensagem). | app/(panel)/internal/index.tsx:97-102, 199-205 |

### Interno-Console ↔ `app/(panel)/internal/console.tsx`
Resumo: console web completo dentro do app (WebView isolada). A prancha usa uma página de mentira (Início/Clientes/Faturas); o app abre o console real de verdade. A moldura é o que se compara.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Barra "‹ Voltar" · "Console completo" · ícone de recarregar | `AppHeader` (seta, título, subtítulo "Administração dentro do aplicativo"); sem botão recarregar | Corrigir — adicionar recarregar (`revision` já existe) e padrão a2 | app/(panel)/internal/console.tsx:46, 28 |
| Pílula com endereço (cadeado + `app.tcscampo.com.br/app/clientes`) | Sem barra de endereço | Corrigir ou Manter — o app só mostra o host em "Link externo"; mostrar o endereço ajuda a confirmar que é o painel oficial | app/(panel)/internal/console.tsx:46-48 |
| Aviso "O console mantém seu próprio login e confirmação de segurança…" | Texto idêntico | Manter. `[MANTER · vale o app]` — "confirmação de segurança" não pode ser 2FA/MFA; confirmar que o console web não pede segundo fator. | app/(panel)/internal/console.tsx:47 |
| Estados: carregando ("Carregando console…"), falha ("Não foi possível carregar o console" + "Tentar novamente" + "Usar controles nativos") | Spinner; falha com banner + "Tentar novamente" apenas (falta "Usar controles nativos") | Corrigir (segundo botão volta à Administração) | app/(panel)/internal/console.tsx:49-52 |
| Link externo: alerta "Abrir link externo? … abre no navegador, fora da sessão isolada." [Continuar no console] [Abrir no navegador] | Banner "Link externo" com o host + dois botões, empilhado sobre a página | Corrigir (alerta/folha em vez de banner); texto da prancha é mais claro | app/(panel)/internal/console.tsx:36-41, 48 |
| Segmentado interno "Início · Clientes · **Faturas**" e rodapé "Guia de cobrança e faturas" | O console real; a lista de atalhos (em Administracao) inclui "Faturas e financeiro" e "Assinaturas e contratações" | `[MANTER · vale o app]` — cobrança desativada: Faturas/financeiro e Guia de cobrança não deveriam aparecer; hoje o app abre `/app/faturas`. A prancha também mostra faturas (FAT-2026/…, Vencida/Paga/Aberta): incoerente com a regra, avisar o coordenador. | `services/OwnerConsoleService.ts:5-6`; `app/(panel)/internal/administracao.tsx:192` |
| "Protótipo · estado" (carregado/carregando/falha) | — | Manter — controle só do protótipo | — |

### Interno-Administracao ↔ `app/(panel)/internal/administracao.tsx` (seção `home`)
Resumo: lista agrupada com 6 seções e a folha de ação protegida. O app tem uma lista plana de 13 itens + 16 atalhos do console, sem títulos de grupo.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Título grande "Administração" + "Escopo global · proprietário", com barra de abas (Mais ativo) | `AppHeader` "Administração TCS", subtítulo igual, seta voltar, sem barra | Corrigir (título grande, barra; ver bloco de abas). | app/(panel)/internal/administracao.tsx:180; components/BottomNavBar.tsx:96-100 |
| 6 grupos com título e rodapé: Clientes e vistorias · Equipe e acesso · Comunicação · Produto · Atendimento e controle · Console web | 1 grupo sem título com 13 linhas (customers…security) + 1 grupo "Ferramentas do console" | Corrigir — reagrupar e acrescentar títulos/rodapés como na prancha | app/(panel)/internal/administracao.tsx:182-193; `services/OwnerAdministrationService.ts:23-37` |
| Itens da prancha ausentes no app: "Relatórios técnicos", "Avisos" (caixa, com selo 2), "Agenda" | Não existem nessa tela (Relatórios e Avisos estão em Mais). O app tem "Revisão de qualidade" (a prancha a moveu para a aba) | `[MANTER · vale o app]` — onde fica cada atalho; a prancha duplica Avisos e Agenda aqui. | OwnerAdministrationService.ts:24-36 |
| Console web = 1 linha "Console completo · 16" que abre uma lista com etiqueta "Web" em cada ferramenta | 16 linhas soltas "Abrir no console integrado" com tile cinza | Corrigir — recolher em uma linha com contagem | app/(panel)/internal/administracao.tsx:191-193 |
| Lista de clientes: busca, "N clientes · todos os estados de conta", linhas nome/"tipo · lugar"/plano/selo, "Página 1 de 1 · 25 por página" | Campo de texto com borda, contagem igual, **cartões** por cliente (nome, "Organização · Ativo", "cidade UF · plano ou Sem plano"), "Anterior/Próxima página" em links | Corrigir (lista inset, paginação como na prancha) | app/(panel)/internal/administracao.tsx:194-207 |
| Detalhe do cliente: Organização, Assinatura ("Plano / Situação / Fim do período"), Equipe e acesso, Vistorias (código de risco + protocolo legível), Histórico | Mesmos blocos em cartões soltos, links de texto para ações; vistoria mostra `inspection.protocol` (código legível, ok) ou "Vistoria sem protocolo" | Corrigir (acabamento). Manter o protocolo legível. `[MANTER · vale o app]` — "Fim do período" e situações "Em teste" (`labels.trial`) são vocabulário de assinatura/teste; a prancha tem plano "Teste 30 dias". Conferir se continuam com a cobrança desligada. | app/(panel)/internal/administracao.tsx:208-227, 22 |
| Ações protegidas: folha "Confirmar ação" com motivo (≥8, contador /500, chips de sugestão) e, em outra folha, "Confirme com a sua senha" | Modal de tela cheia com motivo + senha no mesmo formulário; sem chips de sugestão e sem contador; senha obrigatória; botão "Confirmar ação" | Corrigir (duas etapas/folha, chips); a exigência de senha é regra de segurança: `[MANTER · vale o app]` se vai ser reautenticação por senha em toda ação. Sem 2FA no código (só senha): ok. | app/(panel)/internal/administracao.tsx:138-158, 340-354 |
| Novo aviso (Título, Mensagem, Município, "Público · Android e iPhone", Revisar envio) | Igual, em cartão, campos com borda 1 | Manter (acabamento) | app/(panel)/internal/administracao.tsx:262-272 |
| Erros/estados: "Nada por aqui · Nenhum registro encontrado." | `EmptyState` "Nenhum registro encontrado"; banner de erro com "Tentar novamente" | Manter | app/(panel)/internal/administracao.tsx:198-200 |
| Acesso | Tela devolve "Acesso restrito" para quem não é `owner`; rota `internal` aceita owner/developer/support/auditor | `[MANTER · vale o app]` — permissões por papel (só owner administra). | app/(panel)/internal/administracao.tsx:178; OwnerExperienceService.ts:35 |

### Interno-Equipe ↔ `app/(panel)/internal/equipe.tsx` (= `OwnerAdministration initialSection="staff"`, `app/(panel)/internal/administracao.tsx:286-307`)
Resumo: equipe TCS agrupada por papel, com folha de edição (papel, situação, permissões específicas). No app é a mesma tela de administração em modo `staff`: cartões soltos e edição inline.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Cabeçalho central com ícone grande laranja, "Equipe TCS", "7 membros · 1 suspenso" | `AppHeader` "Equipe interna e permissões" (título do capability) / subtítulo "Escopo global · proprietário"; sem resumo | Corrigir (cabeçalho ilustrado + contagem) | app/(panel)/internal/administracao.tsx:180, 24-37 |
| Lista agrupada por papel ("Proprietário · 1", "Desenvolvimento · 2", "Suporte · 3", Auditoria) com avatar de iniciais, e-mail, "N permissões específicas", selo Ativo/Suspenso, chevron; dicas "Acesso total." / "Somente leitura." | Um cartão por membro, sem agrupar: nome, "Papel", "Situação", links "Suspender/Reativar membro" e "Alterar papel e permissões"; sem avatar, e-mail nem contagem de permissões | Corrigir (agrupar, avatar, linha clicável) | app/(panel)/internal/administracao.tsx:286-292 |
| Própria conta: "Renato Alves (você)… Sua própria conta não pode ser suspensa por esta tela." | Mesma regra e texto (`member.user_id !== profile.uid`) | Manter | app/(panel)/internal/administracao.tsx:288-291 |
| Folha "Membro da equipe": papel interno segmentado + "Salvar papel" ("pede motivo"), Situação, lista de permissões com efeito, "Nova permissão" (Código + Conceder/Revogar) | Cartão no fim da lista (`staffDraft`) com os mesmos controles; código da permissão em campo livre; "Salvar papel"/"Salvar permissão"/"Fechar edição" como links | Corrigir (folha); `[MANTER · vale o app]` — texto livre para o código da permissão e o conjunto de papéis (proprietário, desenv., suporte, auditoria) | app/(panel)/internal/administracao.tsx:293-307 |
| Motivo + confirmação | Igual ao descrito em Administracao | Ver acima | app/(panel)/internal/administracao.tsx:340-354 |
| Papéis e permissões da equipe (owner, programador, suporte, auditor; `commercial.*`, `builds.publish`…) | Implementados no servidor/RPC `manage_internal_staff*` | `[MANTER · vale o app]` — qualquer mudança de papel ou permissão é decisão de negócio. | app/(panel)/internal/administracao.tsx:289, 295, 303 |

### Interno-Modo ↔ `app/(panel)/internal/modo.tsx` + `components/OwnerExperienceChoice.tsx`
Resumo: escolha "Acompanhar" × "Administrar e operar" do proprietário. Existe; falta a tabela comparativa e o acabamento de lista agrupada.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Ícone roxo grande, título "Como você quer usar o app?", texto "…experiência **deste** celular e mude quando quiser no perfil." | Título 26/800 sem ícone: "Como você quer usar o **aplicativo**?"; texto "experiência **do** celular" | Corrigir (textos; ícone) | components/OwnerExperienceChoice.tsx:19-22, 32 |
| Lista agrupada com 2 linhas (ícone-tile verde/azul, título, descrição, botão de opção) e rodapé "Atual: administrar e operar." | Dois `ModuleCard` (cartão de 152 px, borda, chevron, selo "Selecionado") | Corrigir — lista inset com seleção (check/radio) e rodapé "Atual: …" | OwnerExperienceChoice.tsx:28-29 |
| Tabela "O que aparece no Início": Acompanhar × Operar (✓ / —) | Não existe | Corrigir (opcional) | — |
| Salvando: linha "Salvando…" e esmaecer; erro: banner "Modo não salvo… Tentar novamente"; toast "Modo salvo" | Spinner; erro em `Alert` ("Modo não salvo…", sem botão tentar de novo); sem toast | Corrigir (banner/toast) | OwnerExperienceChoice.tsx:11-14, 30 |
| "Simular sem conexão" (protótipo) | Salvar chama RPC `set_owner_mobile_experience` e falha offline; a leitura usa cache local | `[MANTER · vale o app]` — o modo só muda com internet; confirmar se é aceitável. | `services/OwnerExperienceService.ts:23-28, 10-20` |
| Cabeçalho "‹ Início" · título central | `AppHeader` com seta; mesma tela também é um modal obrigatório no primeiro acesso do proprietário | Manter o modal; padrão a2 para o cabeçalho | app/(panel)/internal/modo.tsx:13; `_layout.tsx:202` |

### Interno-Tokens ↔ `app/(panel)/internal/tokens.tsx` (= `OwnerAdministration initialSection="tokens"`, `app/(panel)/internal/administracao.tsx:228-261`)
Resumo: convites de acesso. Na prancha é uma lista (Convites, "2 disponíveis de 5") com "+" que abre a folha "Novo convite". No app é um formulário grande que vem primeiro, seguido de cartões.
| Design | App | Decisão | Arquivo:linha |
|---|---|---|---|
| Lista agrupada "Convites · 2 disponíveis de 5": tile de chave, "Perfil · Município", "Validade dd/mm/aaaa hh:mm", ação "Revogar" ou selo (Usado/Vencido/Revogado); rodapé sobre revogação; "+" no topo | Primeiro vem o cartão "Códigos de treinamento e convites" (≈15 controles); a lista aparece embaixo como cartões "Perfil / Município / Situação / Validade" + link "Revogar token"; sem contagem; sem "+" | Corrigir — lista primeiro, criar em folha (Perfil segmentado, Município, Validade em horas com dica 0,25–168 h) | app/(panel)/internal/administracao.tsx:235-261 |
| Folha "Novo convite" com 3 perfis (Agente, Supervisor, Administrador) | Além disso: "Tipo de acesso" (Individual por chave × Equipe municipal), "Dias de acesso", botão "Criar código de treinamento"; lista de chaves individuais | `[MANTER · vale o app]` — chave individual e atalho de treinamento não estão na prancha; manter ou tirar do Tokens. | app/(panel)/internal/administracao.tsx:236-241, 257 |
| Seleção de município: lista curta (7 cidades) dentro da folha | Modal de tela cheia com busca em todo o Brasil | Manter — mais completo (decisão de produto); `[MANTER · vale o app]` se a prancha deve prevalecer | app/(panel)/internal/administracao.tsx:318-339 |
| Validade: campo "Horas" + dica "Entre 0,25 h (15 min) e 168 h (7 dias)" | Segmentado 1 h/1 dia/3 dias/7 dias + campo "Personalizar prazo"; mensagem "Informe entre 0,25 e 168 horas." | Manter (equivale); Corrigir (dica com o vencimento calculado) | app/(panel)/internal/administracao.tsx:247-250 |
| Motivo (≥8) em folha; código aparece **uma vez** num cartão "Código do convite" com Copiar/Fechar | Criar convite não pede motivo (executa direto); revogar abre a tela de motivo + senha; cartão "Código do convite" com "Copiar código" e "Fechar código" | Corrigir (motivo na criação) ou `[MANTER · vale o app]` (o código atual dispensa motivo/senha ao criar). Cartão do código: Manter. | app/(panel)/internal/administracao.tsx:105-123, 228-234 |
| Situação: Disponível/Usado/Vencido/Revogado | Mesmos nomes (mapa de situação) | Manter | app/(panel)/internal/administracao.tsx:259 |

---

## 3. Defeitos de código achados no caminho (não são só aparência)

Conferidos na leitura; entram nos lotes só como correção de comportamento já previsto, nunca como mudança de regra.

| # | Defeito | Onde | Observação |
|---|---|---|---|
| B1 | Em Contratações, `loadRequests` sai cedo se o papel não for `master_admin` **sem desligar o `loading`**: o owner vê "Carregando…" para sempre | `app/(panel)/master/contratacoes.tsx:81` | Conferido. As telas `master/contratacoes` e `master/logs` também não têm link em nenhum menu e a guarda de rota (`app/(panel)/_layout.tsx:27-35, 87-91`) manda quem não é owner para Mais. Manter o acesso como está; corrigir só o estado de carregamento |
| B2 | Preço mensal e anual calculados e mostrados quando `billingActive` ficar verdadeiro | `contratacoes.tsx:203-229`, `components/subscription/PlanCatalogScreen.tsx:221-262`, `assinatura.tsx:182-193`, `SecaoFaturas`, `BillingBanner`, `constants/CommercialPlans.ts` | Hoje oculto atrás da flag, mas é código dormente que viola "sem preços" se a cobrança religar. Decisão do coordenador: **manter, não apagar** o código de cobrança |
| B3 | `confirmarReset` chama o RPC fora de `try/catch` | `admin/risco-config.tsx:115-126` | Erro não tratado numa tela de regra de risco |
| B4 | `user_id` truncado aparece como nome; cartão "Vagas do plano" sem dado | `coordenacao.tsx:163-170` | Mostrar nome; o cartão depende de dado inexistente |
| B5 | `documentType` cru ("technical_report") como título de linha; laudo sem protocolo na tela | `inspecoes/[id].tsx:366`, `inspecoes/laudo.tsx` | Protocolo legível sempre |
| B6 | Estilo escuro do mapa em verde-musgo, da direção "Graphite Esmeralda" rejeitada pelo Pedro | `mapas.tsx:70-79` | Cor fora do sistema aprovado |
| B7 | Distribuição de risco do Início master mostra só R3+R4 em vermelho genérico e R1+R2 em cinza | `master/index.tsx:310-335` | O RPC atual não devolve a quebra: ver seção 4 |
| B8 | Exclusão de tarefa no detalhe da Agenda não usa tombstone quando o RPC falha online | `agendamentos/[id].tsx:176-187` | Decisão 5 da seção 4 |
| B9 | `verify-otp.tsx` existe mas nenhuma rota leva até ela; etapa "permissões" do cadastro é código morto | `(auth)/verify-otp.tsx`, `register.tsx:222-226,341` | Conferir se remove |
| B10 | Cadastro por e-mail não grava versão nem data do aceite dos termos; texto diz "Versão 1.0 Abril/2026" enquanto o onboarding Google grava `customer-terms-2026-08` | `register.tsx:266-281` | Decisão 2 da seção 4 |
| B11 | O Termo de Interdição está copiado em três modais (resultado, laudo, relatório); o relatório o chama de "documento de intervenção" | `inspecoes/resultado.tsx:1441-1571`, `laudo.tsx:551-640`, `relatorio.tsx` | Unificar num componente é estrutural, mas o botão aparece para R3 e R4 enquanto a prancha diz "R4 · Interdição total" (`resultado.tsx:1050,1326`): Manter o botão em R3 e R4 como está |

## 3b. Sair da conta: o que fica no aparelho (verificado no código, nada alterado)

Pergunta: a próxima pessoa que entrar no mesmo aparelho vê ou envia vistorias da anterior? Resposta curta: **não envia, e para agentes não vê**, mas os dados da anterior continuam no aparelho.

- `signOut` (`context/AuthContext.tsx:315-317`) só chama `supabase.auth.signOut()`; no evento `SIGNED_OUT` o contexto limpa sessão e perfil e apaga apenas `@sync_user_name` (`:249-254`). **Não apaga** o SQLite (`vistorias_offline`, `agendamentos`, `grupos`, caches de formulário, logs) nem os rascunhos e caches de AsyncStorage (`@profile_cache_<uid>`, `@draft_wizard_<uid>_…`, `@inspection_photo_draft:<uid>:…`).
- **Envio:** `SyncService` só envia linhas do usuário da sessão: `agente_uid === actorUid` em `services/SyncService.ts:181` e `:429`; agendamentos de outro criador também são filtrados (`:554-556`). A pessoa seguinte **não envia** o que a anterior deixou; esses registros ficam pendentes até a anterior entrar de novo.
- **Listas:** agente comum vê só `getVistoriasByAgente(perfil.uid)` (`inspecoes/index.tsx:205`, `mapas.tsx:539`, contador em `dashboard.tsx:123` e `perfil.tsx:117`). Admin municipal vê as locais do **município** dele (`getVistoriasByMunicipio`, `inspecoes/index.tsx:203`, `mapas.tsx:538`), inclusive de outros agentes do mesmo município que usaram o aparelho. Owner e master veem todas as locais (`getAllVistorias`). Não vaza entre municípios nem entre agentes comuns.
- **Rascunhos:** a chave inclui o uid (`wizard.tsx:214`), então outra pessoa não retoma o rascunho de quem saiu.
- **Brecha pequena:** as telas de detalhe leem por id sem conferir o dono (`getOfficialVistoriaById`, `inspecoes/[id].tsx:107`, `resultado.tsx:347`). Nenhuma lista leva a um id de outra pessoa, então só abriria por link direto.
- **Sobra de dados pessoais:** o cache de perfil da pessoa anterior (nome, município, papel) e as vistorias dela continuam gravados no aparelho, com endereço e fotos locais. Isso é a pergunta 1 da seção 4 (o aviso ao sair) e uma possível limpeza ao sair, que **não** foi feita.

## 4. Regra de decisão e o que sobra para o Pedro

**Regra do coordenador (15/12/2026):** quando design e app divergem em regra, dado, permissão ou funcionamento sem internet, **vale o que o app faz hoje**, e a diferença fica registrada. Por isso, toda marcação que nos levantamentos aparecia como `[MANTER · vale o app]` lê-se agora como **`[MANTER · vale o app]`** (as tabelas da seção 2 e as listas abaixo foram relidas assim). Entram aqui como "Manter": pontuação 0–10, rascunho e fila como estão, câmera do sistema, revisão QE, quem vê cada tela, abas por perfil, fluxo da ciência, três tipos de cadastro, recuperação por link, código de cobrança e ciclo escondidos (não apagar), Termo em R3 e R4, protocolo emitido pelo servidor. O que muda nessas telas é só a aparência, e a prancha é que deve ser ajustada onde contradiz o app (por exemplo "82 pts", "PROT-2026/0412", abas de fatura e de teste).

**Decisões que ficam com o Pedro** `[DECISÃO PEDRO]` (sem resposta em nenhuma decisão anterior e que mudam algo para quem usa; são cinco):

1. **Sair da conta com vistorias não enviadas.** `AuthContext.signOut` só encerra a sessão; o aviso de sair em `perfil.tsx:216` não diz que há vistorias pendentes (o app já conta `naoEnviadas` em `perfil.tsx:117`). Os registros ficam no aparelho e só são enviados quando a mesma pessoa entra de novo (ver 3b). Avisar antes de sair?
2. **Aceite dos termos no cadastro por e-mail.** `register.tsx:266-281` não grava versão nem data do aceite, e o texto fala "Versão 1.0 Abril/2026", enquanto o onboarding Google grava `customer-terms-2026-08`. Passar a gravar?
3. **Dados pessoais na Auditoria e nos convites.** `admin/logs.tsx:146-150` mostra "UID do ator" e IP; `admin/tokens.tsx:274-280` mostra o IP de convites usados; a prancha da Auditoria promete retenção de 5 anos. O que aparece para quem, e por quanto tempo?
4. **Aprovar e devolver na revisão QE sem confirmação** (`qe/[id].tsx`): um toque envia, sem alerta e sem motivo em lista. Exigir confirmação?
5. **Excluir tarefa da Agenda sem sinal** (`agendamentos/[id].tsx:176-187`): se o RPC falha online não há marca de exclusão (tombstone), e a tarefa pode voltar. Corrigir o comportamento?

### 4a. O que passa a valer como "Manter" (resumo)

| Antes | Agora |
|---|---|
| Escala 0–100 nas pranchas | Manter 0–10 (`utils/riscoUtils.ts:20-38`); ajustar a prancha |
| Rascunho/fila/devolução QE | Manter como estão (AsyncStorage + Alert; QE só no resultado) |
| Câmera dentro do app, passo "Classificação de risco" | Manter câmera do sistema e o fluxo atual |
| Termo/CPF | Manter: CPF só se `requireCpf`; pré-preenchimento atual; Termo em R3 e R4 (botão atual) |
| Código por e-mail/WhatsApp | Manter recuperação por link; `verify-otp` órfã fica como está |
| Quem vê Convites, Modelos, Regras de risco; abas dos perfis | Manter o que `_layout.tsx` e `BottomNavBar.tsx` fazem hoje |
| Preço e ciclo atrás de `billing_active` | Manter e **não apagar** o código de cobrança |
| Contratações e Logs sem link | Manter o acesso como está; só corrigir o estado "Carregando…" (B1) |
| Protocolo | Série do município + ano + 6 dígitos, emitido pelo servidor; "Pendente de sincronização" offline; antigos não são renumerados |

### Lista completa por conjunto de telas (registro dos levantamentos, hoje lida como "Manter")

#### 4.1 Entrada, login e estados

1. **Tela de código (verify-otp)**: é para recuperação, para login ou deve ser removida? Hoje ela não é alcançada por nenhuma rota; o login não tem segundo fator (confere "sem 2FA"). Login por código seria 2FA/passwordless — permitido?
2. **WhatsApp** (cadastro, recuperar): existe canal de login/recuperação por WhatsApp? A prancha mostra ativo; o app diz "em manutenção" e o cadastro diz "usado para login via WhatsApp". Qual texto vale e o segmentado E-mail|WhatsApp entra?
3. **Cadastro**: manter 3 tipos (Profissional / Individual com token `IND-…` / Organização) ou os 2 da prancha (Profissional / Prefeitura)? E a prefeitura vem do convite (sem seletor de organização) ou continua o seletor?
4. **Termos**: qual texto e versão (resumo de 5 blocos da prancha × 10 seções do app; "Versão 1.0 Abril/2026" × `customer-terms-2026-08`)? O cadastro por e-mail deve gravar versão/data do aceite (hoje não grava)? O "Saiba mais" da Apresentação abre o quê? CPF: confirmar que **não** entra no cadastro e continua só no Termo do laudo (configurável).
5. **Planos**: apagar o código de preço/ciclo anual (`billingActive`, `formatPlanPrice`, "Mensal/Anual") ou manter desligado por flag? "Conhecer planos" deve continuar na Abertura pública? O pedido de plano (RPC) deve funcionar offline/na fila?
6. **Treinamento**: a prancha é "como participar" (com conta, Mais › Treinamento); o app tem entrada pública sem conta (nome + código). Qual fica? Formato do código (`TRN-CTG-24` × `XXXX-XXXX-XXXX`).
7. **Preview** sem internet: o limite de 2 vistorias exige consulta ao servidor; deve funcionar offline (limite local)?
8. **Login offline**: aceitar apenas sessão já salva (hoje) ou permitir algo a mais? Concluir cadastro Google/individual também exige rede hoje.
9. **Offline/sincronização**: (a) a fila deve listar cada vistoria com fotos/assinaturas e estado (Guardada/Enviando/Enviada)? (b) há envio automático ao voltar a conexão (a prancha e o onboarding prometem "sozinhas")? (c) "Tudo enviado — chegaram ao painel" só após confirmação do servidor? (d) manter a pílula flutuante "Modo offline · dados locais"?
10. **Convite**: mostrar a data de expiração do convite no erro exige o RPC devolver a data.
11. **Concluir cadastro**: o aceite é por switch ou checkbox, e o termo deve ser aberto dali (hoje não há link)?

#### 4.2 Início, Perfil, navegação e componentes

1. Owner em modo "operar" tem barra Início·Vistorias·Mapa·Mais (sem Municípios/Qualidade). Manter, ou usar sempre a barra de §6b?
2. Programador sem Municípios/Qualidade e suporte/auditor com Início·Perfil·Mais: manter, ou seguir a prancha (suporte com as 5 abas)?
3. As seções de Mais: manter §6b (Operação · Qualidade · Equipe · Gestão municipal · Conta) e atualizar a prancha, ou o contrário?
4. "Minha assinatura — Plano, consumo e situação da conta" continua em Mais com a cobrança desativada? E a tela `assinatura.tsx` ainda mostra "Recursos do plano" e "Conhecer planos".
5. Offline: o "Hoje" do Início deve contar as vistorias locais? Hoje fica "—" sem internet.
6. Offline: guardar um índice de rascunhos (título, etapa, total) para a linha "Rascunho · 7/18" do Início?
7. Guardar e mostrar o horário da última sincronização ("14:02")?
8. Sair da conta com vistorias não enviadas: o que acontece com elas? A prancha diz que ficam no aparelho. Confirmar e então avisar no alerta.
9. "Pendências: Coletar ciência do morador" no Início do agente: existe esse conceito (ciência pendente por vistoria)? Qual regra?
10. Supervisor: definição de "R4 aberto / sem desfecho", de "agentes sem rota" e do tipo ("Deslizamento") na fila do QE — hoje o app não tem esses dados.
11. Meta mensal de 10 vistorias fixa em `META_MENSAL` (regra do supervisor).
12. Perfil: temas extras (Orca, Dracula, Nord, Gruvbox) — manter ou tirar?
13. Perfil: e-mail editável? Não há RPC. E "WhatsApp usado só para entrar com código": o app não usa o número para entrar.
14. Perfil: manter "Conta Google" e "Privacidade e LGPD" (não estão na prancha)?
15. Perfil: "Avisos no celular" como Switch — preferência só do aparelho (permissão do sistema) ou salva no servidor?
16. Ícone do app: conta avisos não lidos (hoje) ou pendências do aparelho (prancha)?
17. Notificações removidas/mantidas: "Tentando Sincronizar", "Laudo Gerado", lembrete livre, "Agendamento amanhã" (quando dispara).
18. "Relatórios técnicos" em Mais só com plano que inclui relatórios: manter?
19. Atribuição/pedidos sem agente e "atribuída por" na Agenda: dado existe no `AgendamentoLocal`?
20. Editar dados do imóvel numa vistoria ainda local (folha grande): permitido? Que campos?

#### 4.3 Vistoria completa (formulário ao Termo)

1. Escala: mostrar pontos em 0–100 (design: 82 pts, faixas 25/50/75) ou manter 0–10 (app)? O design só vale se o cálculo mudar de escala.
2. Rascunho na lista de Vistorias ("Rascunho · Etapa 7 de 9 · Continuar") e ícone "salvo" no wizard: o rascunho local (AsyncStorage) deve virar item de lista?
3. Situação "Devolvida" (QE) na lista e botão "Corrigir agora": o reenvio para revisão hoje "não está disponível" — habilitar?
4. Segmentado da lista: "A fazer / Enviadas / Todas" (design) em vez de "Todas / Pendentes / R3 e R4 / Arquivadas"?
5. Subtítulo "Sincronizado às 13:42 · N na fila": expor o estado da fila de sincronização ao agente?
6. Passo "Classificação de risco" antes de salvar (com escala R1–R4 e conduta): criar ou manter "Ver resultado" direto? Textos de conduta por nível: quem escreve (hoje só existem para árvore)?
7. "Fatores determinantes" no Resultado (3 maiores pesos): exibir? O dado existe em `calculoRisco.itens`.
8. CTA principal do Resultado: "Assinar e coletar ciência" (design) x "Concluir e voltar ao painel" (app, ciência só depois de gerar documento).
9. Faixa "Risco atual · pontos" ao vivo no wizard: manter (app) ou retirar (design não mostra)?
10. Câmera: visor próprio no app (design) ou câmera do sistema + carimbo posterior (app)? Mapa na tela de localização: incluir?
11. Termo de interdição: emitir para R3 e R4 (app) ou só R4 "Interdição total" (design)? Mostrar versão do modelo ("versão 3")?
12. CPF no termo: pré-preencher a partir das respostas do formulário (laudo/relatório) ou nunca? Onde fica a tela para a equipe TCS ligar "Exigir CPF" (hoje só RPC)? `private.has_aal2` não é segundo fator: hoje só confere a senha confirmada nos últimos 5 minutos (verificado no banco pelo coordenador). Não há conflito com "sem 2FA/MFA".
13. Histórico unificado (aba "Histórico" no Detalhe) e "Situação" com QE no Detalhe: criar?
14. Botão "Coletar ciência do morador" como ação principal do Laudo: sim/não?

#### 4.4 Rotina: agenda, avisos, grupos, suporte, treinamento, plano

1. **Agenda, seletor de agente**: deve listar só agentes do município do supervisor (hoje `p_municipio: null` = todos) e funcionar offline (lista em cache)? (`agendamentos/index.tsx:184`)
2. **Agenda, visibilidade do agente**: agente deve continuar vendo tarefas **sem agente** além das suas? (`agendamentos/index.tsx:110`)
3. **Agenda, exclusão no detalhe offline/online com falha**: deve usar tombstone/fila como na lista? (`[id].tsx:176-187`)
4. **Agenda, quem pode criar/concluir/cancelar/excluir**: manter só supervisor/admin/master/owner? (prancha mostra "+" sempre) (`index.tsx:87`, `[id].tsx:68`)
5. **Avisos, "Marcar como não lido"** (e "todos como não lidos"): criar RPC ou retirar da prancha?
6. **Avisos, botão "Disparar nas comunidades"** (admin/master/owner) não está na prancha: manter?
7. **Avisos, caixa do sistema** (suporte/cobrança/retenção) soma no selo mas não é listada: mostrar ou tirar do selo? Garantir que nada de cobrança apareça. (`avisos/index.tsx:285-362`)
8. **Grupos**: continuam **só no aparelho** (não sincronizam)? Segunda linha "Agente · bairro" no membro exige dado novo.
9. **Grupo-detalhe, adicionar agente**: escopo (todos os municípios hoje) e comportamento offline (hoje mostra "Todos já são membros" sem rede). (`grupos/[id].tsx:49-62`)
10. **Mais, Suporte e Equipe por papel**: Suporte entra em Conta para todos? Supervisor vê "Equipe"? Grupos em Operação ou em Equipe? (`modulos.tsx:68, 104-107`)
11. **Plano/Planos**: a tela "Plano" fica só com "Cobrança desativada + Plano + Situação: Liberado"? Consumo, Recursos, chave IND-, aceitar convite, Coordenação e o **catálogo de planos com pedido de contratação** (e `PlanCatalogScreen` público) são removidos, escondidos ou mantidos? (`assinatura.tsx:148-276`, `PlanCatalogScreen.tsx`)
12. **Código de cobrança dormente** (Mensalidade/R$, Teste, Carência, Faturas, BillingBanner, preços em `constants/CommercialPlans.ts`, `utils/billing`): apagar ou manter atrás de `billing_active`? Hoje, com cobrança desativada, nenhum valor aparece.
13. **Suporte**: sem internet — fila de chamado ou aviso "precisa de internet"? Chamado resolvido pode ser **reaberto por resposta** (app) ou fica bloqueado (prancha)? Existe ação "Marcar como resolvido" pelo usuário (sem RPC)?
14. **Treinamento, "Roteiro da aula"** (4 etapas com progresso): de onde vem o conteúdo (instrutor/turma)? Hoje não há dado.
15. **Assinatura do Termo (ciência)**: o fluxo jurídico do app (recusa, impossibilidade, testemunha, relação, declaração, protocolo definitivo após sincronizar) permanece, mesmo diferindo da prancha simples Morador/Agente?

#### 4.5 Gestão e Admin

1. Agente: a métrica "desde 28/11" (data da 1ª vistoria do agente) deve existir? Hoje o app não calcula isso.
2. Coordenação: "Vagas do plano 8 de 10" precisa de um RPC que devolva vagas usadas/total da organização. Criar (contagens, sem preço) ou tirar o cartão da prancha?
3. Coordenação/Equipe: listar membros por **nome** (hoje o app só tem `user_id` em `organization_members`; mostra os 8 primeiros caracteres do id). Criar RPC com nome/papel/entrada ou aceitar "Papel · desde mm/aaaa" sem nome?
4. Coordenação: confirmar que **encerrar a sessão não apaga vistorias não enviadas** do aparelho antes de usar o rodapé "Vistorias ainda não enviadas continuam guardadas no aparelho."
5. **Protocolo e bairro** em Mapa (popup), Fila QE, Revisão QE e Relatórios: `qe_fila` e os selects não os trazem. Incluir (e o app offline mostra "Pendente de sincronização") ou manter só endereço? E a **busca por protocolo** do Mapa: o próprio Guia de Protocolo diz "previsto para versões futuras".
6. Qual formato de protocolo vale nas telas: `TCS-CATAGUASES-20261212-K7MP` (Admin-Protocolo, código) ou `PROT-2026/0412` (4 pranchas de Gestão)? As pranchas Mapa/QE-fila/QE-revisão/Relatórios precisam ser trocadas. O guia diz que o hash vem do UUID; o código diz que o protocolo é emitido pelo servidor: qual texto está certo?
7. QE: "Reenvios" (aba) e "ciclo anterior devolvido em…": o app avisa "o reenvio para nova revisão ainda não está disponível". Existe esse fluxo? Também: devolver com **motivo em lista** + parecer (a `qe_revisar` só recebe parecer): criar o campo?
8. Revisão QE: mostrar **respostas com pesos (+12) e a faixa "R3 · 30 a 44 pts"** ao revisor expõe a regra de pontuação a quem revisa. Pode?
9. Supervisor: "Meta do mês 34/50" (meta da organização) não existe; hoje só há meta de 10 por agente (`META_MENSAL`). Criar meta da organização? "Agentes ativos agora" (sessão) ≠ "em campo hoje" (vistoria registrada) — qual definição?
10. Admin Início: "Alto risco = R4" (prancha) ou "R3 e R4" (app e Indicadores)? A RPC `get_dashboard_kpis_admin` só devolve R3+R4 juntos, R2 e total (sem R1 nem R3/R4 separados); contar por nível como o Supervisor faz é aceitável?
11. Permissões: a prancha mostra Convites, Modelos, Regras de risco com a marca **Web** ("abrem no celular só para o proprietário") e mostra as telas de Convites/Gerar convite no celular de admin. O app redireciona tokens, gerar-token, form-editor, editor-perguntas e risco-config para Módulos se o papel não for `owner` (`_layout.tsx:26-35,70-74`). Confirmar: admin municipal **não** vê essas telas no celular (e o "Precisa de atenção → convite expira" e o "+" em Acessos devem ser omitidos para ele)?
12. Auditoria: "Registros imutáveis, guardados por 5 anos" é uma promessa de retenção. Confirmar o prazo antes de pôr no app. Também: mostrar **IP** e **UID do ator** na auditoria e IP no convite utilizado (dados pessoais).
13. Convites: o documento 00 §6d manda pedir a **senha da conta** ao criar/revogar convite/token. O app não pede e a prancha também não mostra. Qual vale?
14. Perguntas: a regra "vistorias em andamento continuam na versão anterior" é verdadeira no servidor? Peso: escala 0–100 com passo 5 (app) ou passo 1 com limite próprio (prancha)? **Imagem de referência** por pergunta: o editor do app não tem armazenamento para ela; criar?
15. Risco: ao restaurar o padrão sem internet, o RPC falha (código joga erro sem aviso). Comportamento desejado offline: bloquear com mensagem, ou guardar e sincronizar depois?
16. Acessos: **trocar o perfil** de uma pessoa e **recusar pedido** (prancha) mudam papéis/permissões. Entram no app? Hoje só existe aprovar/bloquear; redefinir senha só para master.

#### 4.6 Master e Interno

1. Master sem organização perde a aba Avisos (vira Perfil)? A prancha mostra Avisos sempre. (components/BottomNavBar.tsx:74-79)
2. Owner em "Administrar e operar" fica com Início · Vistorias · Mapa · Mais (sem Municípios/Qualidade). Deve seguir o §6b (Início · Municípios · Mapa · Qualidade · Mais) nos dois modos? (components/BottomNavBar.tsx:48-51)
3. Programador: o §6b dá Municípios e Qualidade, mas rota/servidor recusam. Liberar essas telas para ele ou corrigir o §6b? E suporte/auditoria (Início · Perfil · Mais) entram no §6b? (components/BottomNavBar.tsx:58-65)
4. Quem pode abrir **Contratações** e **Auditoria global** no app: master, owner ou só web? Hoje master é redirecionado para Mais e owner fica em "Carregando…" eterno; nada leva a elas. (`_layout.tsx:27-35`, `contratacoes.tsx:81`)
5. Contratações: tirar de vez o ramo de preço/ciclo anual do código e mostrar "Sem cobrança" (como na prancha) ou omitir a linha? Criar um número legível do pedido (CT-nnnn)? Mostrar aviso "sem conta aprovada" antes de ativar? (`contratacoes.tsx:203-229, 140-146`)
6. Master pode cadastrar município e editar domínios de e-mail no app (hoje só owner)? (`municipios.tsx:59`)
7. Distribuição de risco do Início: criar RPC com R1/R2/R3/R4 separados (a prancha lista os quatro) ou ficar com R3+R4 vs R1+R2 usando nomes/cores oficiais? (`master/index.tsx:68-85, 310-335`)
8. Auditoria: mostrar "Alvo (id)" cru (pode ser uuid de vistoria) ou o código TCS legível, e rotular papéis em português? CSV exporta `alvo_id` cru. (`logs.tsx:261-266, 146-156`)
9. Console web: esconder "Faturas e financeiro" (e "Assinaturas e contratações") enquanto a cobrança está desativada? (`OwnerConsoleService.ts:5-6`)
10. Vocabulário "Em teste", "Fim do período", "Plano… Sem plano" no detalhe do cliente e métricas "Contas em teste" do servidor: manter ou ocultar com a cobrança desligada? (`administracao.tsx:22, 214`; RPC `get_internal_dashboard`)
11. Chave individual (plano Individual Profissional) e "Criar código de treinamento" dentro de Tokens: ficam? A prancha só tem convites municipais. (`administracao.tsx:236-241, 257`)
12. Ação protegida: reautenticar por senha em toda ação (hoje sim, com motivo ≥8). Manter, e a criação de convite continuar sem motivo/senha? (`administracao.tsx:105-123, 138-158`)
13. Papéis e permissões da equipe (código de permissão livre, papéis proprietário/desenvolvimento/suporte/auditoria). (`administracao.tsx:293-307`)
14. Modo do proprietário e indicadores internos sem internet: o modo só muda online e o painel interno não usa cache. Aceitável? (`OwnerExperienceService.ts:23-28`, `app/(panel)/internal/index.tsx:97-102`)
15. Treinamentos (criar/encerrar/listar participantes) sem fila offline: ok? (`treinamentos.tsx:113-177`)
16. Município com UF na lista da rede (a prancha mostra "Cataguases (MG)"): expor UF no RPC `get_municipios_stats`? (`municipios.tsx:381`)
17. Regra de tom/cor das métricas do Interno-Início (hoje por índice, não por situação). (`app/(panel)/internal/index.tsx:218`)
18. `DashboardGuide` e "Guia de protocolo" no Início do master: ficam? (`master/index.tsx:439-451`)

## 5. O que só se confirma no celular `[CELULAR]`

Base para um roteiro curto para o Pedro. Cada item vale para várias telas; as listas completas por conjunto estão no fim desta seção.

| # | O que olhar no aparelho | Onde aparece |
|---|---|---|
| C1 | **Barra de abas**: altura 49 + safe area (iPhone com e sem home indicator, Android com barra de gestos), espaço no fim das listas, voltar depois de trocar de aba (hoje empilha), "Mais" ativa | Todas as telas com barra |
| C2 | **Cabeçalho e título grande**: rolagem em que o título grande recolhe para 17; seta e rótulo no topo com notch | Todas |
| C3 | **Teclado**: campo coberto no cadastro, dados iniciais, wizard, ciência, resposta de chamado, Parecer/Motivo; `KeyboardAvoidingView` sem comportamento no Android (`suporte/[id].tsx:125`); botão fixo no rodapé com teclado aberto | Entrada, vistoria, rotina, gestão |
| C4 | **Câmera e GPS**: câmera do sistema e retorno ao app, carimbo gravado na imagem, precisão ±N m, permissões de câmera e localização | Foto, dados iniciais |
| C5 | **Assinatura**: desenhar com o dedo com a rolagem bloqueada, rolagem automática até o campo com erro | Ciência, Termo |
| C6 | **Sem sinal**: pílula "Modo offline", fila de envio, rascunho do wizard, cartões do dia em "—" quando offline, Agenda salva no aparelho | Início, vistoria, agenda |
| C7 | **Notificações**: permissão (iOS), canais no Android (som, vibração, importância), toque que abre a tela certa, selo no ícone do app, toast pelo topo sem cobrir a barra de status | Avisos, Perfil |
| C8 | **Folhas, menus e alertas**: arrastar para fechar, teclado sobre folha grande, Cancelar/OK com foco, posição do menu ⋯, alerta nativo | Todas que criam, editam ou excluem |
| C9 | **Modo escuro**: contraste dos nomes dos cartões, do selo amarelo (R2), do selo vermelho de pendência, dos banners e da barra de risco | Todas |
| C10 | **Mapa**: gestos (arrastar a folha, pinça, toque no pin), desempenho com muitos pins, "Rota" abrindo o app de mapas, contraste ao sol | Mapa |
| C11 | **Texto grande (escala 1,3)** e leitor de tela: cartões de métrica em 2 colunas, linha do perfil, alvo de toque mínimo de 44 pt (lixeira da Agenda tem 15 px + hitSlop 8) | Início, Perfil, Agenda |
| C12 | **Entrada**: Google Sign-In, Turnstile, deep link do e-mail de recuperação, rolagem do Termo até o fim para liberar o aceite, carrossel de apresentação | Entrada |
| C13 | **Compartilhar e exportar**: copiar convite, `Share`, exportar CSV de auditoria, abrir o console numa WebView (voltar, links externos) | Interno, master, admin |

Listas completas, por conjunto de telas:

#### 5.1 Entrada, login e estados

- Teclado numérico/`oneTimeCode`/preenchimento automático do código e foco nas 6 caixas (verify-otp), `autoFocus` em campos com `KeyboardAvoidingView`.
- Safe area do rodapé fixo (onboarding bottom bar absoluta, termos, botões fixos propostos).
- Animação do carrossel/transições (`scrollToIndex`), esqueleto cintilante (respeitar reduzir movimento), mola da pílula de conexão.
- Rolagem do Termo até o fim (`onScroll` com margem de 40 pt) e habilitação do aceite.
- Renderização do Turnstile (login, recuperar, termos) e Google Sign-In.
- Permissões de câmera/localização/notificações (pedidas no uso).
- Deep link do e-mail de recuperação → `reset-password`; o "Voltar" dessa tela quando não há histórico.
- Contraste de texto sobre faixa âmbar (offline) e cores no modo escuro.
- Conexão: chip "Conexão limitada" (sonda HTTP) vs NetInfo — comportamento real em rede ruim.
- Ilustração topográfica/hero escuro: confirmar se o recurso de arte existe nos assets antes de implementar.

#### 5.2 Início, Perfil, navegação e componentes

1. Gesto de voltar e histórico depois de trocar de aba (hoje `router.push`); slide entre abas.
2. Material translúcido da barra de abas (sem blur no RN) e altura 49 + safe area em iPhone com e sem home indicator; Android com barra de gestos.
3. Espaço no fim das listas (reserva de rolagem 68 vs 49).
4. Toque do avatar/"+" (alvo 44) e do selo (leitura de "N não lidos" no VoiceOver/TalkBack).
5. Canais de notificação Android (som, vibração, importância) e permissão iOS; abrir as configurações do aparelho.
6. Toast: queda do topo, 3 s, reduzir movimento, leitor de tela, não cobrir a barra de status.
7. Folhas: arrastar para fechar, teclado sobre a folha grande, alça e raio, `Cancelar`/`OK` com foco.
8. Menu ⋯ (posição, háptico) e alerta (Cancelar em negrito é nativo no iOS).
9. Pull-to-refresh do Início e do supervisor; rolagem do título grande que recolhe para 17.
10. Texto grande (escala 1,3): cartões de métrica de 2 colunas e linha de perfil de 2 linhas.
11. Tema escuro: contraste real dos nomes dos cartões e do selo vermelho sobre #000.

#### 5.3 Vistoria completa (formulário ao Termo)

- Câmera do sistema e retorno ao app; carimbo gravado na imagem (qualidade, orientação, tempo) — foto.tsx:472, georeferencedPhotoService.ts:284-320.
- GPS: precisão ±N m, "última posição" até 15 min (dados-iniciais.tsx:161), permissão de localização e de câmera.
- Zoom da imagem de referência (toque/arraste dentro de ScrollView horizontal) — wizard.tsx:1147-1166.
- Assinatura (SignaturePad) inline: rolagem bloqueada ao desenhar, teclado + rolagem automática até o campo com erro — ciencia.tsx:576-584, scroll por `fieldPositions`.
- Teclado: `KeyboardAvoidingView` iOS "padding" / Android sem comportamento (wizard.tsx:889, ciencia.tsx:354, dados-iniciais.tsx:255) — conferir campo coberto.
- Safe area: `paddingTop: insets.top + Spacing[2]` em todos os cabeçalhos; rodapés com `Math.max(insets.bottom, 16)`.
- Háptico/animação: não há; `useReducedMotion` usado em index.tsx e nos modais — conferir.
- Desempenho da lista (FlatList com `removeClippedSubviews`, index.tsx:547) com muitos itens e o dia "Hoje/Ontem" seccionado.
- Contraste do selo R2 (amarelo) e do banner de risco no tema escuro; botão primário no escuro.
- Rolagem/fixação dos rodapés (design fixa, app às vezes rola junto: ciência, laudo, relatório).
- Alerta "Rascunho encontrado" ao abrir o wizard (wizard.tsx:244) — timing em relação ao carregamento das perguntas.

#### 5.4 Rotina: agenda, avisos, grupos, suporte, treinamento, plano

- Teclado nas folhas de criação (Agenda, Grupos, Suporte, Planos) e no campo de resposta do chamado; `KeyboardAvoidingView` sem `behavior` no Android (`suporte/[id].tsx:125`).
- Gesto de assinatura com rolagem bloqueada (`SignaturePad`, `ciencia.tsx:369`); háptico/feedback ao concluir tarefa, marcar lido, copiar protocolo.
- Permissão e entrega de notificações push (banner "Ativar" em Avisos; aviso de resposta do suporte); no Expo Go o banner muda (`avisos/index.tsx:527-533`).
- Pull-to-refresh e polling de 45 s dos Avisos (desempenho/bateria).
- Safe area/barra inferior: `useBottomTabPadding` nas listas e botões fixos (Agenda, Treinamento, Acesso).
- Animações de folha/modal (reduzir movimento: `useReducedMotion` já existe em Agenda/Grupos/Planos).
- Contraste real no modo escuro de pílulas de status, `StateBanner` e `Segmented` (tokens, sem hex fixo).
- Toque mínimo 44 pt: lixeira da Agenda (15 px + hitSlop 8) e "x" de membro.
- Geocodificação de endereço (Nominatim) só online ao salvar; sem sinal a tarefa fica sem coordenadas.

#### 5.5 Gestão e Admin

- Safe area superior/inferior com a barra de abas e botão fixo no rodapé (QE, gerar-convite, perguntas, mapa com folha).
- Mapa: gestos (arrastar a folha, pinça, toque no pin), desempenho com 500 pins e `tracksViewChanges`, precisão do GPS, "Rota" abrindo app de mapas, mapa de calor (só Android), mapa escuro.
- Teclado cobrindo busca/Parecer/Motivo; `KeyboardAvoidingView` do editor de perguntas.
- Arrastar para reordenar (Personalizar painel, Reordenar perguntas); háptico dos segmentados/switches; animação de expandir (Auditoria usa `LayoutAnimation`).
- Seletor de data/hora do convite (hoje campos de texto com máscara).
- Toasts, folhas (380 ms) e alertas com "Reduzir movimento".
- Pull-to-refresh sobre barra de título grande (agora vários telas com `RefreshControl`).
- Contraste ao sol dos pins e chips sobre o mapa; modo escuro (tokens usados; mapa fica claro via `FieldThemeProvider`, exceto o estilo "Escuro").

#### 5.6 Master e Interno

1. Barra de abas translúcida sobre o conteúdo e `useBottomTabPadding` nas telas sem barra (Logs, Treinamentos, Contratações, Administração): sobra/falta de espaço no rodapé e safe area.
2. Rolagem horizontal dos cartões de métrica (Municípios, Contratações, Logs) com 390 pt: se cortam o último cartão.
3. Animação de expandir/recolher (`LayoutAnimation` em Logs; expansão de domínios em Municípios) e teclado cobrindo campos (Novo município, Criar treinamento, motivo/senha).
4. Copiar token (Alert vs toast), compartilhar (`Share`), exportar CSV de auditoria (`expo-sharing`/arquivo).
5. WebView do console: sessão isolada/incógnita, voltar da WebView × voltar da tela, bloqueio de links externos, comportamento ao fechar e reabrir.
6. Folha "Risco por município" (Modal) e confirmações em `Alert`: aparência no iOS e Android.
7. Selo da agenda (contador de agendamentos) e do sino no Início; háptico ao trocar de modo do proprietário.
8. Modo escuro: cores de selos (`successLight`, `warningLight`, `errorLight`) e da barra de risco (`theme.error`, `theme.borderStrong`).

## 6. Lotes por importância

**Lote 0 — base compartilhada (antes de qualquer tela).** Corrigir uma vez e herdar nas demais: `AppHeader` e `FlowProgress` (T1), `BottomNavBar` e reserva de rolagem (T2), `MetricCard`/`Card` (T3), `InsetGroup/InsetRow` (T4), `Badge` e selo de risco (T5, T6), `Button` e rodapé fixo (T7), **criar** `FormSheet`, `ActionMenu`, `Toast` e dar Cancelar/OK ao `OptionSheet` (T8), `FormField` em linha com `Switch` (T9), tamanhos de texto (T10), exceções do escuro (T11). Sem isso, cada tela repetiria o mesmo remendo.

**Lote 1 — entrada e início** (a primeira impressão e o que se abre todo dia)
- Entrada: `Entrada-Abertura` (hero escuro com selos, hoje é lista clara), `Login`, `Entrada-Cadastro`, `Entrada-Cadastro-Termos`, `Entrada-Concluir-cadastro`, `Entrada-Recuperar`, `Entrada-Nova-senha`, `Entrada-Apresentacao`, `Entrada-Preview`, `Entrada-Treinamento`, `Entrada-Planos` (sem preço), `Offline`, `Comp-Estados`. Rótulos de ação da prancha ("Entrar", "Continuar", "Iniciar demonstração", "Enviar link"), botão fixo, segmentado Profissional | Prefeitura.
- Início: `Inicio-agente` (claro e escuro), `Inicio-supervisor`; `Comp-Navegacao-perfis`, `Comp-Menu-mais` (tela Mais, com contagens e selo de pendência), `Comp-Notificacoes`, `Comp-Sheets`, `Perfil`. Inclui "+" na barra, avatar de 2 letras, linha de rascunho, "Pendências: coletar ciência", segmentado de 2 opções e 4 cartões no supervisor.
- Dependem de decisão: código por e-mail/WhatsApp, termos e versão do aceite, offline do Início, abas dos perfis fora da 6b.

**Lote 2 — vistoria completa, do formulário ao termo** (o coração do produto)
- Ordem do fluxo: `Vistorias` → `Vistoria-Selecao` → `Vistoria-Dados-iniciais` → `Wizard` → `Vistoria-Foto` → `Resultado` (claro e escuro) → `Vistoria-Ciencia` → `Vistoria-Laudo` → `Vistoria-Relatorio` → `Vistoria-Detalhe` → `Termo-Interdicao` e `Termo-Interdicao-CPF`.
- Aparência: cabeçalho "‹ Rótulo" + X, progresso em barra única, linhas inline "Obrigatório", folha "Sair da vistoria?", erros inline em vez de `Alert`, protocolo legível sempre (B5).
- Unificar o Termo num componente só (B11) depois de decidir CPF e R3/R4.
- Mantém o que o app faz hoje: escala 0–100 x 0–10, rascunho/QE/fila, câmera em app, passo de risco, CPF no Termo.

**Lote 3 — agenda, avisos e perfil** (rotina do agente)
- `Rotina-Agenda` e detalhe (faixa semanal, segmentado, "⋯" → folha → alerta, sem lixeira exposta), `Rotina-Avisos` (lista única com pílula de severidade, prévia, "⋯"), `Rotina-Grupos` e detalhe, `Rotina-Suporte` e chamado (lista primeiro, formulário em folha, bolhas, campo fixo), `Rotina-Treinamento` e acesso, `Rotina-Modulos` (Mais), `Rotina-Assinatura-plano` e `Rotina-Planos` (cobrança desativada), `Perfil` (folha "Dados pessoais", segmentado de tema, Switch de notificação, linha Sincronização, versão).
- Mantém o que o app faz hoje: Plano/Planos (B2), reabrir chamado, "marcar como não lido", caixa do sistema em Avisos, roteiro do Treinamento.

**Lote 4 — gestão** (supervisão e coordenação)
- `Gestao-Agente`, `Gestao-Coordenacao`, `Gestao-Equipe`, `Gestao-Mapa`, `Gestao-QE-fila`, `Gestao-QE-revisao`, `Gestao-Supervisor`. R1–R4 separados (T6), filtro em folha com código e contagem, botões fixos.
- Mantém o que o app faz hoje: protocolo nas pranchas, revisão QE com respostas/pesos, "Vagas do plano".

**Lote 5 — admin** (tokens, formulários, regras)
- `Admin-Inicio`, `Admin-Auditoria`, `Admin-Convites`, `Admin-Gerar-convite`, `Admin-Estatisticas`, `Admin-Formularios`, `Admin-Perguntas`, `Admin-Personalizar`, `Admin-Protocolo`, `Admin-Relatorios`, `Admin-Risco`, `Admin-Usuarios`. Copy "convite" em vez de "token", retenção e IP na auditoria.
- Quase tudo aqui mexe em regra, papel ou convite: só aparência é "Corrigir" direto; o resto é decisão (seção 4).

**Lote 6 — master e interno**
- `Master-Inicio`, `Master-Municipios`, `Master-Contratacoes`, `Master-Logs`, `Master-Treinamentos`, `Interno-Inicio`, `Interno-Console`, `Interno-Administracao`, `Interno-Equipe`, `Interno-Modo`, `Interno-Tokens`. Revisar antes as pranchas que citam fatura e teste (seção 1). Contratações e Logs estão inalcançáveis hoje (B1).

**Ordem sugerida:** Lote 0, depois 1 e 2 em paralelo só se tocarem arquivos diferentes (o `BottomNavBar` e o `AppHeader` são do Lote 0), depois 3, 4, 5 e 6. Cada lote termina com o par design × tela e com o roteiro `[CELULAR]` dos itens dele.
