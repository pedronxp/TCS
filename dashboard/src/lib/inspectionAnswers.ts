import { ASSETS, flattenPerguntas, getPerguntaIdFromObservacaoCondicionalRiscoKey } from '../../../utils/formulariosAssets';
import { REFERENCIA_LOCAL_ID } from '../../../utils/localVistoria';
import { textoDaSelecaoMultipla } from '../../../utils/respostaMultipla';
import { respostaNivelDeRisco } from '../../../utils/riscoUtils';

export type InspectionAnswer = { group: string; question: string; answer: string; note: string | null };

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

function record(value: unknown): Record<string, unknown> {
  let parsed = value;
  if (typeof value === 'string') { try { parsed = JSON.parse(value); } catch { return {}; } }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
}

/**
 * Respostas como o agente as viu. O cálculo do risco só guarda as perguntas que
 * pontuam; as demais (textos, escolhas sem peso, Vistoria Geral inteira) vêm das
 * respostas gravadas, com o texto da pergunta lido do modelo do formulário.
 * `unknown` conta as que não têm pergunta conhecida: nunca mostramos código interno.
 */
export function inspectionAnswers(riskSnapshot: unknown, rawAnswers: unknown, formId: string | null): { answers: InspectionAnswer[]; unknown: number } {
  const snapshot = record(riskSnapshot);
  const raw = record(rawAnswers);
  const items = (Array.isArray(snapshot.itens) ? snapshot.itens : []).map(record);
  const scored = items.flatMap((item) => {
    const question = text(item.pergunta);
    const answer = text(respostaNivelDeRisco(item.respostaId, item.resposta));
    return question && answer
      ? [{ id: text(item.perguntaId), value: { group: text(item.grupo) ?? '', question, answer, note: text(item.observacao) } as InspectionAnswer }]
      : [];
  });

  const model = [snapshot.formularioSystemCode, snapshot.formularioId, formId].map(text).find((code) => code && ASSETS[code]);
  const used = new Set<(typeof scored)[number]>();
  const known = new Set<string>([REFERENCIA_LOCAL_ID]);
  const answers: InspectionAnswer[] = [];
  const reference = text(raw[REFERENCIA_LOCAL_ID]);
  if (reference) answers.push({ group: 'Local', question: 'Referência do local', answer: reference, note: null });

  for (const question of model ? flattenPerguntas(ASSETS[model]) : []) {
    known.add(question.id);
    const match = scored.find((item) => !used.has(item) && (item.id ? item.id === question.id : item.value.question === question.texto));
    if (match) { used.add(match); answers.push(match.value); continue; }
    const value = text(raw[question.id]);
    if (!value || question.tipo === 'foto') continue;
    const chosen = question.opcoes.length ? textoDaSelecaoMultipla(value, question.opcoes) : '';
    // Opção que saiu do modelo: sem o texto dela, conta como não reconhecida.
    if (question.opcoes.length && !chosen) { known.delete(question.id); continue; }
    answers.push({ group: question.grupo ?? '', question: question.texto, answer: chosen || [value, question.unidade].filter(Boolean).join(' '), note: null });
  }
  for (const item of scored) if (!used.has(item)) answers.push(item.value);

  const scoredIds = new Set(scored.map((item) => item.id));
  const unknown = Object.entries(raw).filter(([key, value]) => text(value) && !known.has(key) && !scoredIds.has(key)
    && !getPerguntaIdFromObservacaoCondicionalRiscoKey(key) && !/foto|formul[aá]rio|conduta/i.test(key)).length;
  return { answers, unknown };
}
