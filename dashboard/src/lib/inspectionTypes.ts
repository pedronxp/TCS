/**
 * Tipo de vistoria para os mapas. A vistoria guarda em `formularioId` o código do
 * sistema (`risco_inundacao_v1`) ou o UUID do formulário no servidor.
 */
export const INSPECTION_TYPES = {
  vistoria_geral: 'Vistoria geral',
  vistoria_deslizamento: 'Deslizamento',
  risco_inundacao: 'Alagamento e inundação',
  risco_incendio_vegetacao: 'Incêndio em vegetação',
  avaliacao_arvore_cbmmg: 'Árvore de risco',
  inspecao_bueiro_drenagem: 'Bueiro e drenagem',
  inspecao_ponte_passarela: 'Ponte e passarela',
  risco_estrutural_novo: 'Risco estrutural',
  generico: 'Outro tipo',
} as const;

export type InspectionTypeKey = keyof typeof INSPECTION_TYPES;


export function inspectionType(formularioId: string | null | undefined, codes?: ReadonlyMap<string, string>): InspectionTypeKey {
  if (!formularioId) return 'generico';
  const code = (codes?.get(formularioId) ?? formularioId).replace(/_v\d+$/, '');
  return Object.prototype.hasOwnProperty.call(INSPECTION_TYPES, code) ? code as InspectionTypeKey : 'generico';
}

export function countTypes(types: InspectionTypeKey[]) {
  const counts = new Map<InspectionTypeKey, number>();
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1);
  return counts;
}
