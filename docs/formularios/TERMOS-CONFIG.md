# Modelos de termos e documentos: inventário para configuração

Levantado em 2026-12-13 no branch `tcs-modelo-v4-2026-12-13`. Base para a página "Modelos de termos" do painel TCS.

## Contrato

`get_document_term_settings()` devolve uma linha por modelo: `{ term_key, enabled, require_cpf, title, settings }`.

Sem a função no banco, sem rede e sem cache, o app usa o **padrão seguro**: todos os modelos abaixo ligados e `require_cpf = false`.

## Modelos

| `term_key` | Documento | Tipo no app (`document_type`) | CPF |
|---|---|---|---|
| `interdiction_term` | Termo de Interdição | `interdiction_term` | **Sim** (configurável) |
| `inspection_report` | Relatório de Vistoria | `report` | Não |
| `technical_report` | Laudo Técnico | `technical_report` | Não |
| `acknowledgement_receipt` | Comprovante de Ciência do morador | não é `document_type`: registra a ciência de um dos três acima | Não |

Não existe hoje um documento de "notificação". As notificações do app são avisos no aparelho.

### `interdiction_term`: Termo de Interdição

- **Gerado em:** `utils/laudoPdfBuilder.ts` (`buildTermoInterdicaoHtml`); telas `app/(panel)/inspecoes/resultado.tsx`, `laudo.tsx`, `relatorio.tsx`; web `dashboard/src/pages/ProtocolDocumentWorkspacePage.tsx`.
- **Quando aparece:** vistoria R3 ou R4, exceto a de árvore (em `resultado.tsx`; `laudo.tsx` e a web têm regra própria de nível). Depois vem a ciência do morador.
- **Campos pedidos:**

| Campo | Obrigatório hoje | Dado pessoal |
|---|---|---|
| Nome do notificado | sim | **sim** |
| CPF | não | **sim (identificador)** |
| Telefone | não | **sim** |
| Rua, número, complemento, bairro, cidade | não | **sim** (endereço do morador) |

- **Assinatura:** a do agente responsável, pedida antes de emitir em `resultado.tsx`.
- **Faz sentido configurar:** ligado/desligado; exigir CPF; título; texto do motivo; texto da base legal; exigir assinatura do agente.

### `inspection_report`: Relatório de Vistoria

- **Gerado em:** `buildLaudoHtml`; telas `resultado.tsx` e `relatorio.tsx`; web `ProtocolDocumentWorkspacePage.tsx` e a Edge Function `supabase/functions/generate-inspection-laudo`.
- **Quando aparece:** ao concluir qualquer vistoria, e depois em Vistorias.
- **Campos pedidos:** nenhum novo; usa os dados da vistoria. Dados pessoais presentes: nome do responsável pelo imóvel, nome do agente, endereço, localização e fotos.
- **Faz sentido configurar:** título; base legal; modelo visual padrão (`classico`, `ficha`, `oficio`, `resumo`); exigir assinatura do agente. Desligar não é recomendado: é o documento principal da vistoria.

### `technical_report`: Laudo Técnico

- **Gerado em:** `buildLaudoHtml`; tela `app/(panel)/inspecoes/laudo.tsx` (envia o PDF ao servidor e finaliza o laudo).
- **Quando aparece:** em "Abrir laudo", no detalhe da vistoria, e em Relatórios do admin.
- **Campos pedidos:** nenhum novo. Mesmos dados pessoais do relatório.
- **Faz sentido configurar:** ligado/desligado; título; base legal; modelo visual.

### `acknowledgement_receipt`: Ciência do morador

- **Gerado em:** `utils/acknowledgementReceiptBuilder.ts`; tela `app/(panel)/inspecoes/ciencia.tsx`; link remoto `supabase/functions/remote-document-acknowledgement`.
- **Quando aparece:** depois de gerar um dos três documentos acima. Hoje também depende das variáveis `EXPO_PUBLIC_ELECTRONIC_ACKNOWLEDGEMENT*`.
- **Campos pedidos:** nome do destinatário (**pessoal**), relação com o atendimento, resultado (ciente, recusa ou ausência), motivo, declaração aceita, assinatura (**pessoal**), testemunha opcional (**pessoal**).
- **Faz sentido configurar:** ligado/desligado; texto da declaração; exigir assinatura; exigir testemunha.

## O que o app aplica nesta versão

| Chave | Efeito |
|---|---|
| `enabled = false` | O modelo não é oferecido para gerar. Documentos já gerados continuam abrindo. |
| `require_cpf` (só `interdiction_term`) | Desligado: sem campo de CPF, sem linha de CPF no PDF e nada gravado. Ligado: campo obrigatório, com conferência dos dígitos. |
| `title`, `settings` | Guardados em cache, **ainda sem efeito** nos documentos. |

A web e a Edge Function não são tocadas por esta entrega: precisam ler a mesma configuração.

## Chaves sugeridas para `settings`

`require_agent_signature`, `legal_text`, `reason_text`, `default_layout`, `declaration_text`, `require_signature`, `require_witness`.
