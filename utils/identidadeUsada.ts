import type { DocumentIdentity } from './documentIdentity';

/** Cabeçalho que entrou no último PDF montado de cada vistoria, para decidir se o documento preservado ainda serve. */
const usadas = new Map<string, DocumentIdentity>();

export function registrarIdentidadeUsada(vistoriaId: string, identidade: DocumentIdentity | undefined): void {
  if (identidade) usadas.set(vistoriaId, identidade);
  else usadas.delete(vistoriaId);
}

export const identidadeUsada = (vistoriaId: string): DocumentIdentity | undefined => usadas.get(vistoriaId);
