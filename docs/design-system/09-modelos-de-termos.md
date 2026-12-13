# 09 · Modelos de termos (console web)

> Especificação para a Frente C · 13/12/2026 · Frente A (design)
> Protótipo no canvas TCS: **W69 · Console · Modelos de termos** (`Web-Console-Termos.dc.html`), **07a · Termo de interdição (padrão, sem CPF)**
> (`Termo-Interdicao.dc.html`) e **07b · Termo de interdição (Exigir CPF ligado)** (`Termo-Interdicao-CPF.dc.html`).
> Inventário e contrato: `docs/formularios/TERMOS-CONFIG.md` (Frente B). Esta especificação usa as mesmas chaves.

## 1. Para que serve

Owner e programador ligam, desligam e configuram os documentos que o app gera. A mudança chega aos agentes na próxima sincronização.
Toda alteração mostra antes o efeito, pede justificativa e senha, e vira uma nova versão do modelo.

- **Quem vê:** owner e programador.
- **Quem grava:** quem tem permissão de escrita interna. A senha é confirmada no servidor. **Não existe 2FA** (ver `00-fonte-de-verdade.md` §6d).
- **Navegação:** console, grupo **Produto**, logo depois de Formulários. Item "Modelos de termos", ícone `signature`.

## 2. Modelos (de `TERMOS-CONFIG.md`)

| `term_key` | Nome na tela | Interruptores | Textos |
|---|---|---|---|
| `interdiction_term` | Termo de interdição | **Exigir CPF do notificado** (`require_cpf`, nasce **desligado**) · Exigir assinatura do agente (`require_agent_signature`) | Título · Texto do motivo (`reason_text`) · Base legal (`legal_text`) |
| `inspection_report` | Relatório de vistoria | Exigir assinatura do agente | Título · Base legal |
| `technical_report` | Laudo técnico | — | Título · Base legal |
| `acknowledgement_receipt` | Ciência do morador | Exigir assinatura do morador (`require_signature`) · Exigir testemunha (`require_witness`) | Texto da declaração (`declaration_text`) |

Todo modelo tem também o interruptor **Ativo** (`enabled`). No Relatório de vistoria, desligar mostra um aviso extra:
"É o documento principal da vistoria. Desligar não é recomendado."

`TERMOS-CONFIG.md` diz que, nesta versão, título e `settings` ficam em cache **sem efeito** no documento. A tela os mostra mesmo assim. Enquanto o app não aplicar esses campos, cada um traz a nota
"Guardado. Passa a valer quando o app aplicar textos personalizados." Ela sai quando o app passar a usar o campo.

## 3. Estrutura da tela (1440 × 900)

1. **Cabeçalho:** "Modelos de termos" e o subtítulo "Documentos que o app gera. Ative, configure e confira a prévia. Toda alteração pede justificativa e a sua senha."
2. **Coluna da esquerda (320 px), lista de modelos.** Cada linha tem:
   - ícone colorido, que fica cinza quando o modelo está desativado;
   - nome;
   - a linha "Ativo · versão N · dd/mm";
   - a pílula Ativo (verde) ou Desativado (cinza).

   No topo fica "N modelos · N ativos". Embaixo, a nota "Desativar um modelo esconde o botão de gerar no app. Documentos já gerados continuam válidos."
3. **Coluna da direita, detalhe do modelo selecionado:**
   - ícone, nome, descrição de quando o documento aparece, e a linha "Última alteração: **Fulano** · dd/mm/aaaa hh:mm · versão N";
   - no canto, o interruptor **Ativo**. Desativado, aparece abaixo a nota cinza explicando o efeito;
   - o segmentado **Configuração · Prévia · Histórico**.
4. **Barra de alterações** (fixa no pé do detalhe), que só aparece com alteração pendente: ⚠ "N alterações não salvas", **Descartar** e **Revisar e salvar**.

### 3.1 Configuração
- **Campos e regras:** um grupo de interruptores, cada um com título e uma linha de explicação. O grupo some quando o modelo não tem interruptor (Laudo técnico).
- **Textos do documento:** campos de texto com rótulo. O título usa 1 linha, e motivo, base legal e declaração usam de 3 a 4 linhas.
- Cada item alterado e ainda não salvo ganha a marca âmbar "· alterado" ao lado do rótulo.

### 3.2 Prévia
- Mostra uma folha A4 reduzida (440 px de largura, serifada) com dados de exemplo e **já reflete as alterações não salvas**.
- Com `require_cpf` ligado, aparece a linha CPF. As assinaturas seguem os interruptores: agente, morador, testemunha.
- Acima da folha: "Prévia com dados de exemplo. Mostra as alterações ainda não salvas."
- No produto, a prévia deve usar o mesmo construtor do PDF (`buildTermoInterdicaoHtml` / `buildLaudoHtml` / `acknowledgementReceiptBuilder`) com dados fictícios, e não um desenho à parte.

### 3.3 Histórico
- Lista de versões, da mais nova para a mais antiga.
- Cada item mostra: o que mudou, quem mudou, quando, a versão e a justificativa entre aspas.
- Nota: "Cada versão fica guardada. Documentos gerados registram a versão do modelo que usaram."

## 4. Salvar: confirmação com efeito, justificativa e senha

**Revisar e salvar** abre uma folha de 600 px com o título "Salvar alterações · ⟨modelo⟩":

1. "Versão atual N. Salvar publica a versão N+1 e registra a justificativa na auditoria."
2. **O que muda:** uma linha por item, por exemplo "Exigir CPF do notificado: ligado" ou "Texto do motivo alterado".
3. **Efeito**, num bloco âmbar com uma linha por consequência:

| Mudança | Texto do efeito |
|---|---|
| `require_cpf` ligado | Agentes passam a ver o campo CPF, obrigatório e com conferência dos dígitos, na próxima sincronização. O CPF aparece no PDF. |
| `require_cpf` desligado | Agentes deixam de ver o campo CPF na próxima sincronização. Nada de CPF é gravado. Termos já gerados não mudam. |
| `enabled` desligado | Agentes deixam de ver "⟨ação⟩" na próxima sincronização. Documentos já gerados continuam válidos. |
| `enabled` ligado | Agentes passam a ver "⟨ação⟩" na próxima sincronização. |
| assinatura ou testemunha | Por exemplo: "Basta registrar ciente, recusa ou ausência, sem assinatura." |
| qualquer texto | Novos documentos usam o texto novo. Os já gerados não mudam. |
| sempre | Publica a versão N+1. A versão N fica guardada. |

4. **Justificativa (obrigatória):** área de texto. Vazia, o erro é "Escreva a justificativa."
5. **Confirme com a sua senha:** `type=password`, `autocomplete=current-password`.
   - Senha vazia: "Digite a sua senha para confirmar."
   - Senha errada: "Senha incorreta. Nada foi alterado.", com borda vermelha e `role="alert"`.
6. O botão principal diz "Salvar versão N+1". Enquanto grava, mostra "Gravando…" com o botão desativado, e Esc não fecha a folha.
7. **Salvo:** aviso (toast) "Salvo · ⟨modelo⟩ versão N+1" com "Vale para os agentes na próxima sincronização.". O rascunho some, a linha da lista e o "Última alteração" se atualizam, e o histórico ganha o item novo no topo.

Mudar o interruptor **Ativo** passa pelo mesmo fluxo: ele entra no rascunho e só grava com justificativa e senha.

## 5. Estados

| Estado | O que aparece |
|---|---|
| Carregando | Esqueleto: 5 linhas na lista, um bloco de título e 5 barras no detalhe |
| Vazio | Cartão com ícone `signature`, "Nenhum modelo de termo" e "Os modelos aparecem aqui quando a equipe técnica publica o primeiro. Até lá, o app não oferece documentos para gerar." |
| Erro | "Não foi possível carregar os modelos", "A consulta ao servidor falhou. Nada foi alterado. Confira a conexão e tente de novo." e o botão "Tentar de novo" |
| Rascunho | A barra de alterações e as marcas "· alterado" |
| Confirmação | A folha do §4 |
| Salvo | O aviso (toast) do §4.7 |
| Sem permissão de escrita | Tudo visível. Interruptores e textos ficam desativados, e aparece a nota "Sua conta pode ver, mas não alterar modelos." |

O seletor "Estado (protótipo)" existe só para revisão e não vai para o produto.

## 6. Dados e servidor (para a Frente B/C)

- **Leitura:** `get_document_term_settings()` devolve `{ term_key, enabled, require_cpf, title, settings }`.
- **Gravação:** uma RPC única, por exemplo `internal_update_document_term(p_term_key, p_patch jsonb, p_reason text, p_operation_id uuid)`. Ela:
  - confere a senha recente, sem AAL2;
  - grava a versão nova;
  - registra a auditoria com o antes, o depois, a justificativa e o autor.
- **Histórico:** vem de uma tabela de versões, por exemplo `document_term_versions`.
- **Padrão seguro no app:** sem rede, sem cache e sem a função, todos os modelos ficam ligados e `require_cpf = false` (de `TERMOS-CONFIG.md`).
- A web e a Edge Function também precisam ler a mesma configuração, como o próprio inventário já aponta.

## 7. App: Termo de interdição nas duas variantes

| | 07a · padrão (`require_cpf = false`) | 07b · Exigir CPF ligado |
|---|---|---|
| Grupo NOTIFICADO | Nome · Telefone | Nome · **CPF** · Telefone |
| Nota do grupo | "O termo identifica o notificado pelo nome e pelo endereço. Nenhum CPF é pedido nem gravado." | "CPF obrigatório: o app confere os dígitos antes de gerar. O campo aparece porque a equipe TCS ligou “Exigir CPF” no modelo do termo." |
| CPF no PDF | não | sim |
| Teclado do CPF | — | numérico, com máscara `000.000.000-00`. Dígitos inválidos: "CPF inválido. Confira os números." |

Nos dois casos:
- topo com a faixa de risco "R4 · Interdição total" e o endereço;
- grupo IMÓVEL com rua, número, bairro e cidade;
- grupo "O QUE VAI NO PDF";
- botão "Gerar termo e colher assinatura", que leva à assinatura e depois à ciência do morador.

Com `require_cpf` desligado, o app **não grava** CPF, nem vazio (de `TERMOS-CONFIG.md`).

## 8. Acessibilidade

- A lista de modelos usa `aria-current` na linha selecionada.
- Os interruptores são `role="switch"` com `aria-checked` e rótulo igual ao título visível.
- A prévia tem `role="img"` com o rótulo "Prévia do ⟨modelo⟩". O texto real fica disponível no PDF.
- O bloco de efeito usa `aria-live="polite"`.
- A folha de confirmação prende o foco, e o foco volta para "Revisar e salvar" ao fechar.
