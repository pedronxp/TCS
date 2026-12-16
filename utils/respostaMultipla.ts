/**
 * Perguntas com `multiplaSelecao` guardam os ids marcados numa única string,
 * separados por vírgula ("inundacao,alagamento"). O formato de `respostas`
 * continua Record<string, string>: rascunho, SQLite e sincronização não mudam,
 * e as perguntas de escolha única seguem guardando um id só.
 */
const SEPARADOR = ',';

export function lerSelecaoMultipla(valor: unknown): string[] {
  return String(valor ?? '').split(SEPARADOR).map(id => id.trim()).filter(Boolean);
}

/** Textos das opções marcadas, para as telas que listam as respostas. */
export function textoDaSelecaoMultipla(
  valor: unknown,
  opcoes: ReadonlyArray<{ id: string; texto: string }>,
): string {
  const marcadas = new Set(lerSelecaoMultipla(valor));
  return opcoes.filter(opcao => marcadas.has(opcao.id)).map(opcao => opcao.texto).join('; ');
}

/** Marca ou desmarca um id, mantendo a ordem das opções do modelo. */
export function alternarSelecaoMultipla(
  valor: unknown,
  opcaoId: string,
  opcoes: ReadonlyArray<{ id: string }>,
): string {
  const marcadas = new Set(lerSelecaoMultipla(valor));
  if (!marcadas.delete(opcaoId)) marcadas.add(opcaoId);
  return opcoes.map(opcao => opcao.id).filter(id => marcadas.has(id)).join(SEPARADOR);
}
