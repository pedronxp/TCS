# 07 · Vínculos: contas e vistorias sem organização (console web)

> Especificação para a Frente C · 13/12/2026 · Frente A (design)
> Protótipo: board **W68 · Console · Vínculos** (`Web-Console-Vinculos.dc.html`) no canvas TCS.
> Dados reais e contagens: `docs/roteiro/BANCO-REAL-2026-12-13.md` §6. Os nomes do protótipo são inventados.
> Já existe implementação em andamento: `dashboard/src/pages/VinculosPage.tsx`, `dashboard/src/hooks/useAccountLinks.ts` e
> `supabase/migrations/20261213100000_console_account_links.sql`. Esta especificação usa os mesmos nomes. As diferenças estão no §11.

## 1. Para que serve

Owner e programador distribuem as contas que não pertencem a nenhuma organização, junto com as vistorias dessas contas.
Cada conta sai da tela com um destino claro: entra numa organização, fica como individual com acesso, vira equipe interna,
fica marcada como teste ou arquivada, ou é bloqueada. Nenhuma ação muda dados sem prévia, resumo e senha.

Quem vê: owner e programador (`private.is_owner_or_developer`). Quem grava: precisa também de `customer.write`.
Lugar na navegação: console, grupo principal, logo depois de **Clientes**, ícone `person_badge`, com selo do número de contas sem vínculo.

## 2. Estrutura da tela (1440 × 900)

1. **Cabeçalho**: título grande "Vínculos" e subtítulo "Contas e vistorias que ainda não pertencem a uma organização · atualizado às HH:MM".
2. **Contadores**: seis cartões clicáveis que também filtram. Clicar de novo tira o filtro, e o cartão ativo usa `aria-pressed`.
3. **Aviso de possíveis duplicadas**, que aparece só quando há: "2 contas parecem ser a mesma pessoa · Carla Souza". O botão "Ver" filtra a lista nessas contas.
4. **Barra de filtros**: busca por nome ou e-mail, menu de cidade com a contagem por cidade, e situação.
5. **Tabela**: Conta (nome e e-mail), Situação (pílula), Cidade, Vistorias, Último uso, e o chevron. Clicar na linha abre o painel lateral.
6. **Bloco "Vistorias sem organização de membros ativos"**: correção em lote, ver §6.
7. **Painel lateral "Distribuir conta"** (inspector de 400 px): dados da conta, aviso de duplicada quando houver, e a lista de destinos.

## 3. Situações (classificação)

| Situação | Rótulo | Pílula | Entra nos contadores |
|---|---|---|---|
| `unlinked` | Sem vínculo | laranja | sim |
| `individual_active` | Individual com plano ativo | verde | sim |
| `individual_expired` | Individual com plano vencido | âmbar | sim |
| `unapproved` | Não aprovada | cinza | sim |
| `internal` | Equipe interna | índigo | sim |
| `test` | Teste | cinza-grafite | sim, **falta no banco, ver §11** |
| `member` | Em organização | — | não (só aparece no filtro) |
| `archived` | Arquivada | — | não (só aparece no filtro) |

Com a cobrança desativada, "plano ativo/vencido" só descreve o histórico do plano. **Não** bloqueia acesso e não mostra valor.

## 4. Destinos (painel lateral → folha de ação)

Cada destino é uma linha com ícone colorido, título e uma linha de explicação. A linha abre uma folha de ação centrada, com 560 px de largura.

| Destino | Campos da folha | RPC |
|---|---|---|
| **Vincular a organização** | Organização (lista com busca, mostra a cidade); papel (Agente · Supervisor · Administrador, segmentado); vistorias (Todas · Só da cidade da organização · Nenhuma); motivo | `internal_preview_account_link` (prévia) e depois `internal_link_account(p_inspections: all/city/none)` |
| **Conceder ou renovar acesso individual** | Duração (30 dias · 90 dias · 1 ano); motivo | **falta RPC**, ver §11 |
| **Promover a equipe interna** | Papel interno (Suporte · Auditoria · Programador); motivo. Aviso: "A conta passa a ver dados de todas as organizações." | **falta RPC**, ver §11 |
| **Marcar como teste ou arquivar** | Escolha (Teste · Arquivar); motivo | `internal_set_account_access('archive')`. O valor "teste" **falta**, ver §11 |
| **Bloquear** | Motivo, que é obrigatório. Botão destrutivo vermelho "Bloquear conta" | `internal_set_account_access('block')` |

**Caso do owner (e de quem é da equipe interna).** Para essas contas a linha "Vincular a organização" é trocada por
**"Atribuir vistorias a uma organização"**. A folha pergunta pela organização e por quais vistorias, e diz em destaque: "O proprietário
**não** vira membro da organização. Só as vistorias mudam de dono." A RPC usada é `internal_assign_inspections`
(a lista vem de `internal_list_orphan_inspections`).

### 4.1 Prévia e resumo (obrigatórios)

Toda folha mostra, acima da senha, um bloco **Resumo** que se atualiza enquanto a pessoa escolhe. Exemplo:

> Carla Souza entra em **Prefeitura de Cataguases** como **Agente**.
> **7 vistorias** passam para a organização (todas da cidade de Cataguases).
> 2 vistorias de outras cidades ficam com a conta.

Os números vêm da prévia do servidor, não de conta feita no cliente. Se a prévia falhar, aparece "Não foi possível calcular a prévia" e o botão fica desativado.

### 4.2 Confirmação com senha (todas as ações)

- Campo "Sua senha" (`type=password`, `autocomplete=current-password`), que fica no fim da folha, junto do botão principal.
- O botão principal fica desativado até haver senha e motivo, quando o motivo é exigido.
- Senha errada: erro abaixo do campo, "Senha incorreta. Nada foi alterado.". O campo é limpo e recebe o foco.
- Enquanto grava, o botão mostra "Gravando…" com indicador, e a folha não fecha com Esc.
- **Não existe segundo fator.** A senha é a confirmação. Ver §11, item 1.

### 4.3 Sucesso

Aviso (toast) com o resumo do que foi feito, por exemplo "Carla Souza vinculada a Prefeitura de Cataguases · 7 vistorias movidas". Depois disso:
- a linha some quando a conta sai do filtro atual, ou muda de pílula;
- os contadores são recalculados (invalidar `useAccountLinksOverview`).

Cada ação usa `p_operation_id` (UUID gerado ao abrir a folha), o que evita gravar duas vezes quando há duplo clique ou nova tentativa.

## 5. Possíveis duplicadas

O critério vem do servidor: mesmo nome normalizado, ou mesmo telefone. Na linha aparece um selo "Possível duplicada". No painel lateral aparece a nota
"Há outra conta com este nome: carla.souza@… · 3 vistorias", com um link que abre a outra conta. **Não juntar contas automaticamente.**
Juntar contas não faz parte desta tela.

## 6. Correção em lote: vistorias sem organização de membros ativos

Esse cartão fica abaixo da tabela e só aparece quando há casos. Cada linha mostra a pessoa, a organização em que ela já é membro e o número de vistorias soltas, com uma caixa de seleção.
Na parte de cima ficam "Selecionar todas" e o total ("16 vistorias de 4 pessoas"). O botão "Corrigir 16 vistorias" abre uma folha com resumo por pessoa, escopo
(Todas · Só da cidade da organização), motivo e senha. A RPC é `internal_backfill_member_inspections`. Quando termina, o cartão mostra "Tudo certo: nenhuma vistoria solta de membros ativos."

## 7. Estados

| Estado | O que aparece |
|---|---|
| Carregando | Esqueleto (shimmer) com 6 contadores e 8 linhas. Busca e filtros desativados |
| Vazio total | Ícone `check_circle` verde, "Nenhuma conta para distribuir" e "Todas as contas estão em uma organização ou já têm destino." |
| Sem resultado nos filtros | "Nenhuma conta com esses filtros", com o botão "Limpar filtros" |
| Erro | "Não foi possível carregar as contas", o código do erro em cinza e o botão "Tentar de novo" |
| Sem permissão de escrita | A lista aparece normalmente, os destinos ficam desativados e aparece a nota "Sua conta pode ver, mas não alterar vínculos." |
| Confirmação, senha errada, gravando, sucesso | Ver §4.2 e §4.3 |

O protótipo tem um seletor "Estado" (Dados · Carregando · Vazio · Erro) só para revisão. Ele **não** vai para o produto.

## 8. Auditoria

Toda ação gera um registro com quem fez, a conta, o destino, a organização, quantas vistorias foram movidas, o motivo e o `operation_id`. A trilha aparece em
Console › Auditoria com o filtro "Vínculos".

## 9. Acessibilidade

- Os contadores são botões com `aria-pressed`. A tabela usa `role=grid` ou uma tabela semântica, e a linha abre com Enter.
- O painel lateral e as folhas prendem o foco. Esc fecha (exceto enquanto grava), e o foco volta para a linha de origem.
- O resumo usa `aria-live="polite"`. O erro de senha usa `role="alert"`.
- Contraste conforme `05-contraste.md`. As pílulas sempre trazem texto, nunca só cor.

## 10. Textos fixos

- Botões: "Vincular conta", "Atribuir vistorias", "Conceder acesso", "Promover", "Marcar como teste", "Arquivar conta", "Bloquear conta", "Corrigir N vistorias".
- Ajuda do motivo: "Fica registrado na auditoria."
- Rodapé da folha: "Confirme com a sua senha para gravar."

## 11. Diferenças entre o que já foi implementado e esta especificação (para a Frente C e o orquestrador)

1. **2FA no servidor.** `private.require_account_link_operator` exige `private.has_aal2()` nas ações sensíveis, e o hook traduz
   `aal2_required` como "Confirme sua senha novamente". Pela decisão do Pedro **não existe 2FA**: a confirmação é a senha. É preciso trocar
   a exigência de AAL2 por uma reautenticação com senha (por exemplo, `signInWithPassword` recente e uma janela curta registrada no servidor) e
   criar o campo de senha nas folhas da `VinculosPage`, que hoje **não tem campo de senha**.
2. **Situação "teste"** não existe em `AccountSituation`, e `internal_set_account_access` só aceita `block/unblock/archive`.
3. **Conceder ou renovar acesso individual** e **promover a equipe interna** não têm RPC na migração. A tela atual não oferece esses destinos.
4. **Possíveis duplicadas**: não foi encontrado sinal disso no overview. Precisa vir do servidor.
5. **Contadores**: a tela atual mostra uma grade de 4 colunas com todas as situações, inclusive `member` e `archived`. A especificação pede 6 contadores
   (§3) e deixa `member` e `archived` apenas no filtro.
6. **Prévia**: confirmar que a folha mostra o resumo do §4.1 antes da senha, e não só depois de gravar.

Itens 1 a 3 dependem de banco (Frente B/Supabase). Os itens 4 a 6 são de tela.
