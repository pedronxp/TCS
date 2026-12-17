# Plano de novos modelos de formulário

Data: 12/12/2026 · Frente B · Só planejamento: nenhum modelo novo foi implementado.

Os pesos, perguntas e faixas da seção 2 são **propostas de trabalho**, sem fonte normativa. Precisam de validação de um responsável técnico da Defesa Civil antes de virar modelo publicado.

## 1. Modelos atuais em `assets/formularios/`

Escala comum: 0 a 10, uma casa decimal. Todos usam `tipoCalculo: soma_total` (soma do peso da opção escolhida em cada pergunta `cards`/`multipla_escolha` não auxiliar).

| Modelo | Na lista do app | Perguntas pontuadas | Soma máxima | Faixas (até) R1 / R2 / R3 / R4 | O que o motor faz além da soma |
|---|---|---|---|---|---|
| `vistoria_deslizamento_v3` | sim | 10 (1,0 cada) | 10 | 2,0 / 3,9 / 6,9 / 10 | Com encosta vertical ou negativa, a relação altura × distância impõe piso: médio R2, alto ou não estimado R3, muito alto R4; exige justificativa |
| `risco_estrutural_novo_v2` | sim | 11 (fundação e estrutura 1,0; laje 0,8; 8 itens de 0,9) | 10 | 2,0 / 3,9 / 6,9 / 10 | Fundação ou estrutura "inexistente": o agente classifica o risco, que vira piso, com explicação |
| `risco_inundacao_v1` | sim | 10 (1,0 cada) | 10 | 2,0 / 3,9 / 6,9 / 10 | Observação condicional a partir de peso 0,3 |
| `risco_incendio_vegetacao_v1` | sim | 10 (1,0 cada) | 10 | 2,0 / 3,9 / 6,9 / 10 | idem |
| `inspecao_ponte_passarela_v1` | sim | 10 (1,0 cada) | 10 | 2,0 / 3,9 / 6,9 / 10 | idem |
| `inspecao_bueiro_drenagem_v1` | sim | 10 (1,0 cada) | 10 | 2,0 / 3,9 / 6,9 / 10 | idem |
| `avaliacao_arvore_cbmmg_v1` | sim | 4 (alvo, severidade, diâmetro, outros) | 12, com teto 10 | até 8 "não iminente" (R1); acima disso "risco iminente" (R4) | Metodologia CBMMG ITO nº 06: rótulo, cor e conduta próprios; evidências no snapshot |
| `vistoria_deslizamento_v2` | não (legado) | 10 | 23 | 1 / 3 / 5 / acima | Faixas em pontos brutos: o nível sai da soma; a pontuação exibida é cortada em 10 |
| `risco_estrutural_novo_v1` | não (legado) | 10 | 69 | 8 / 22 / 44 / acima | Faixas em pontos brutos; a partir desta branch a pontuação exibida é proporcional (0–10). Antes era cortada em 10 e nunca passava de R2 |

Modelos personalizados da equipe (editor do app ou console):

- Soma máxima até 10: cálculo direto.
- Soma máxima acima de 10: pontuação proporcional (`risco_proporcional_0_10_v1`). Sem faixas próprias, vale 2,4 / 4,9 / 7,4 / 10.
- `ponderada_max_elemento`: maior elemento ponderado, com cortes 6 / 11 / 15 pontos, levado para a faixa 0–10 do mesmo nível.
- `risk_configs` (tela "Regras de risco") não é lido por nenhum cálculo.

### Ponto a decidir sobre o `risco_estrutural_novo_v2`

O motor arredonda **cada peso** para uma casa antes de somar: 0,27 vira 0,3; 0,54 vira 0,5; 0,48 vira 0,5. Os resultados diferem um pouco do que o JSON sugere (oito respostas de 0,27 somam 2,4, e não 2,16). Não foi alterado, porque mudaria o resultado de um modelo nativo. Se for corrigir, publicar como versão 3, somando sem arredondar e arredondando só o total.

## 2. Propostas de novos modelos

> **Situação em 17/12/2026:** os cinco modelos estão montados em `assets/formularios/` com `aguardandoValidacaoTecnica: true`, fora da lista do app. O piso por resposta (`nivelMinimo`, item 2.6) já funciona no cálculo e nos editores. Falta a aprovação de um responsável técnico (`validacao-tecnica-formularios-propostos.pdf`). Para liberar um modelo aprovado: tirar a marca, incluir em `FORMULARIOS_BUILTIN` e publicar no console depois do APK novo.

Regras comuns, para funcionar no motor atual sem ajuste:

- `soma_total`, soma máxima 10, faixas R1 até 2,0 · R2 até 3,9 · R3 até 6,9 · R4 até 10.
- Três pesos por pergunta, sempre com uma casa decimal:
  - **A** (crítica, 1,5): 0 / 0,5 / 1,0 / 1,5
  - **B** (normal, 1,0): 0 / 0,3 / 0,6 / 1,0
  - **C** (contexto, 0,5): 0 / 0,2 / 0,3 / 0,5
- Cada modelo tem 2 perguntas A, 6 B e 2 C (total 10).
- As opções de cada linha estão na ordem dos quatro valores do peso.
- **Piso** = resposta que deveria impor nível mínimo. O motor hoje só tem pisos fixos para deslizamento e estrutural (ver 2.6).

### 2.1 Destelhamento e danos por vendaval ou granizo

| Peso | Pergunta | Opções | Piso |
|---|---|---|---|
| A | Quanto da cobertura foi perdido? | nada / telhas pontuais / trecho de um cômodo ou mais / maior parte | |
| A | Como está a estrutura do telhado? | íntegra / peças deslocadas / peças quebradas / colapso ou queda iminente | última: R4 |
| B | Há objetos soltos com risco de queda? | não / pequenos / sobre área de uso / sobre passagem pública | |
| B | Como está a instalação elétrica? | sem dano / úmida / fiação exposta / cabo rompido ou energizado ao alcance | última: R4 |
| B | As paredes sofreram dano? | não / trincas leves / trincas abertas / deslocamento ou queda | |
| B | Há entrada de água? | não / goteiras / cômodos molhados / casa inabitável | |
| B | Quem ocupa o imóvel? | desocupado / adultos / com crianças ou idosos / pessoa acamada ou com mobilidade reduzida | |
| B | Há proteção provisória? | resolvida / lona instalada / lona insuficiente / nenhuma e previsão de chuva | |
| C | Há árvore ou poste atingindo o imóvel? | não / próximo / apoiado / sobre a cobertura | |
| C | Há alternativa de moradia? | sim / parentes próximos / precária / nenhuma | |

### 2.2 Muro e contenção com risco de colapso

| Peso | Pergunta | Opções | Piso |
|---|---|---|---|
| A | O muro apresenta deslocamento ou barriga? | não / leve / acentuado / tombamento em curso | última: R4 |
| A | O que será atingido em caso de queda? | nada / área sem uso / via ou quintal em uso / cômodo habitado | |
| B | Há trincas no muro? | não / capilares / abertas / com deslocamento entre as partes | |
| B | Qual a altura contida? | até 1 m / 1 a 2 m / 2 a 4 m / acima de 4 m | |
| B | Há drenagem (barbacãs, canaletas)? | funcionando / parcial / obstruída / inexistente com solo saturado | |
| B | Há sobrecarga no topo? | não / leve / entulho ou veículo / construção na borda | |
| B | Como está a base? | firme / umedecida / erosão / solapada | |
| B | O dano está evoluindo? | estável / antigo / recente / evolui desde o chamado | |
| C | Qual o tipo de muro? | concreto armado / bloco estrutural / alvenaria comum / improvisado | |
| C | Há previsão ou registro de chuva forte? | não / chuva leve / chuva acumulada / chuva intensa em curso | |

### 2.3 Queda ou rolamento de blocos rochosos

| Peso | Pergunta | Opções | Piso |
|---|---|---|---|
| A | Qual a condição de apoio do bloco? | bem encaixado / apoio parcial / apoio em solo / balanço ou base erodida | última: R4 |
| A | O que está na trajetória provável? | nada / área sem uso / via ou quintal / moradia ou equipamento | |
| B | Há fraturas na rocha? | não / fechadas / abertas / abertas com bloco destacado | |
| B | Qual o maior diâmetro do bloco? | até 0,5 m / 0,5 a 1 m / 1 a 2 m / acima de 2 m | |
| B | Há registro de queda no local? | não / antiga / no último ano / nos últimos dias | |
| B | Há raízes ou água nas fendas? | não / vegetação rasa / raízes abrindo fendas / água saindo | |
| B | Como é a declividade até o alvo? | plana / suave / acentuada / quase vertical | |
| B | Há anteparo entre o bloco e o alvo? | eficaz / parcial / frágil / nenhum | |
| C | Qual a distância até o alvo? | mais de 30 m / 15 a 30 m / 5 a 15 m / menos de 5 m | |
| C | Há previsão de chuva? | não / leve / acumulada / intensa | |

### 2.4 Edificação após incêndio

| Peso | Pergunta | Opções | Piso |
|---|---|---|---|
| A | Como estão pilares, vigas e lajes? | sem dano / fuligem / concreto destacado / deformação ou armadura exposta | última: R4 |
| A | Há risco de queda de partes? | não / revestimento / paredes ou cobertura / iminente | última: R4 |
| B | Como está a cobertura? | íntegra / chamuscada / parcialmente destruída / destruída | |
| B | As paredes têm trincas ou inclinação? | não / capilares / abertas / inclinação visível | |
| B | Como está a instalação elétrica? | desligada e íntegra / não verificada / danificada / energizada e exposta | |
| B | Há vazamento de gás ou produto perigoso? | não / recipientes íntegros / recipientes aquecidos / vazamento ou odor | última: R4 |
| B | Há imóveis vizinhos afetados? | não / fuligem / dano na parede comum / risco de desabar sobre eles | |
| B | Há pessoas voltando ao local? | isolado / acesso controlado / entrando para retirar bens / morando | |
| C | Há focos ativos ou fumaça? | não / cheiro / fumaça / chama | |
| C | O fogo foi controlado por quem? | Bombeiros com laudo / Bombeiros / moradores / não se sabe | |

### 2.5 Vistoria de abrigo temporário

Aqui a escala mede **inadequação** do local. Rótulos sugeridos: R1 apto, R2 apto com ajustes, R3 apto só em emergência, R4 não usar.

| Peso | Pergunta | Opções | Piso |
|---|---|---|---|
| A | A estrutura do local é segura? | sim / reparos leves / danos relevantes / risco de colapso | última: R4 |
| A | O local está em área de risco (inundação, encosta)? | não / entorno / acesso afetado / dentro da área | última: R4 |
| B | Há água potável? | rede / reservatório / abastecimento irregular / nenhuma | |
| B | Há banheiros suficientes? | sim, separados / suficientes / insuficientes / nenhum | |
| B | Como está a elétrica? | adequada / improvisos pontuais / sobrecarga / exposta | |
| B | Há saídas e extintores? | duas saídas e extintores / uma saída e extintores / uma saída / obstruída | |
| B | Há espaço para as famílias? | com folga / suficiente / apertado / insuficiente | |
| B | O local é acessível? | pleno / com ajuda / parcial / inacessível | |
| C | Há cozinha ou fornecimento de refeições? | cozinha / refeições entregues / improviso / nada | |
| C | Há ventilação e iluminação? | boas / regulares / ruins / inexistentes | |

### 2.6 O que o motor precisa para os pisos

Acrescentar `nivelMinimo` (e opcionalmente `justificativaObrigatoria`) à **opção** no JSON, e aplicar em `calcularRiscoFormulario` como mais uma regra condicional. Isso substitui novas regras escritas por código de modelo e passa a valer também para modelos da equipe. Toca em `utils/riscoUtils.ts` e no editor (Frente B) e no schema do console e servidor (Frente C).

### 2.7 Ordem sugerida e checklist por modelo

1. Destelhamento/vendaval e muro/contenção (chamados mais comuns, hipótese a confirmar com o piloto).
2. Edificação pós-incêndio e queda de blocos.
3. Abrigo temporário (exige rótulos próprios na apresentação).

Cada modelo novo exige: JSON em `assets/formularios/`, entrada em `ASSETS` e em `FORMULARIOS_BUILTIN`, imagens (se houver), teste de soma máxima e faixas, PDF conferido em aparelho e cadastro no catálogo do servidor (Frente C).

## 3. O que ainda vale do plano `2026-11-01-formularios-v3-documentos.md` (0/33 marcados)

As caixas não foram marcadas, mas parte já está no código.

| Tarefa | Situação no código | Ainda vale? |
|---|---|---|
| 1. Identidade canônica das regras em modelo remoto | Feita, com desenho diferente: o snapshot grava `formularioSystemCode` separado, sem trocar `formularioId`. Há testes em `utils/__tests__/risco.test.ts`. O caso offline foi fechado nesta branch (B2) | Não |
| 2. Solicitante e schema no PDF | Comportamento entregue: `buildDados` leva `responsavelNome` e `laudoPdfBuilder` resolve o schema pelo código de sistema. `utils/inspectionLaudoData.ts` não foi criado | Só a extração do construtor, como refatoração opcional. `laudo.tsx` ainda procura os itens pelo UUID (cai nos itens do snapshot) |
| 3. Diagnóstico de sincronização em campo | `getSyncDiagnostic` não existe | Sim. `SyncService` é da Frente C; a lista de vistorias é da Frente B |
| 4. Proteger a emissão administrativa no console | O link "Gerar ou editar" existe; o teste não foi criado | Só o teste (Frente C) |
| 5. Homologação integrada e release | Sem documento de homologação | Sim, atualizado: versão acima de 1.3.72 e incluindo os itens B desta rodada |
