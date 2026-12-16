/**
 * Blocos de assinatura da Vistoria Geral: engenheiro e coordenador, com o nome
 * digitado. O traço do usuário só entra no bloco da função que ele escolheu, com
 * o nome do perfil dele; se não for nenhum dos dois, sai num bloco próprio, como
 * nas outras vistorias. Nunca sob o nome digitado de outra pessoa.
 */
export type FuncaoAssinante = 'vistoriador' | 'engenheiro' | 'coordenador';

export const FUNCOES_ASSINANTE: { id: FuncaoAssinante; titulo: string }[] = [
  { id: 'vistoriador', titulo: 'Vistoriador' },
  { id: 'engenheiro', titulo: 'Engenheiro' },
  { id: 'coordenador', titulo: 'Coordenador' },
];

export interface BlocoAssinatura {
  funcao: FuncaoAssinante;
  nome: string;
  linhas: string[];
  assinado: boolean;
}

const limpo = (valor: unknown) => String(valor ?? '').replace(/\s+/g, ' ').trim();
/** O mesmo cargo padrão do bloco de assinatura das outras vistorias. */
const CARGO_PADRAO = 'Vistoriador de Proteção e Defesa Civil';
const comparavel = (valor: string) => limpo(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Nome digitado para a função que é de outra pessoa (aviso antes de assinar). */
export function nomeDigitadoDeOutraPessoa(
  respostas: Record<string, unknown>,
  funcao: FuncaoAssinante,
  assinanteNome: string,
): string {
  const digitado = funcao === 'vistoriador' ? '' : limpo(respostas[`vg_${funcao}_nome`]);
  return digitado && comparavel(digitado) !== comparavel(assinanteNome) ? digitado : '';
}

/**
 * CREA que acompanha quem assina como engenheiro: o digitado na hora ou, se a vistoria
 * traz o nome dele (ou nenhum nome), o digitado nela. O CREA de outra pessoa nunca vem junto.
 */
export function creaDoAssinante(respostas: Record<string, unknown>, assinanteNome: string, informado?: string): string {
  if (informado !== undefined) return limpo(informado);
  return nomeDigitadoDeOutraPessoa(respostas, 'engenheiro', assinanteNome) ? '' : limpo(respostas.vg_engenheiro_crea);
}

export function blocosDeAssinatura(params: {
  respostas: Record<string, unknown>;
  municipio?: string;
  atendente?: string;
  cargo?: string;
  assinanteNome?: string;
  /** CREA conferido por quem assina como engenheiro; ausente usa o da vistoria só se for o dele. */
  assinanteCrea?: string;
  funcao?: FuncaoAssinante;
  temTraco: boolean;
}): BlocoAssinatura[] {
  const assinante = limpo(params.assinanteNome);
  // Sem nome e função de quem assina, o traço não entra em bloco nenhum.
  const assinou = params.temTraco && assinante && params.funcao ? params.funcao : null;
  const municipio = limpo(params.municipio);
  const blocos: BlocoAssinatura[] = [];

  for (const funcao of ['vistoriador', 'engenheiro', 'coordenador'] as const) {
    const assinado = assinou === funcao;
    const digitado = funcao === 'vistoriador' ? '' : limpo(params.respostas[`vg_${funcao}_nome`]);
    const nome = assinado ? assinante : digitado;
    if (!nome) continue;
    let linhas: string[];
    if (funcao === 'engenheiro') {
      // O CREA digitado é da pessoa digitada: não acompanha outro nome.
      const crea = assinado
        ? creaDoAssinante(params.respostas, assinante, params.assinanteCrea)
        : limpo(params.respostas.vg_engenheiro_crea);
      linhas = ['Engenheiro Civil', crea && (/^crea/i.test(crea) ? crea : `CREA ${crea}`)];
    } else if (funcao === 'coordenador') {
      linhas = ['Coordenador da Defesa Civil', municipio];
    } else {
      linhas = [limpo(params.cargo) || CARGO_PADRAO];
    }
    blocos.push({ funcao, nome, linhas: linhas.filter(Boolean), assinado });
  }

  // Sem nomes e sem traço, sobra a linha do atendente para assinar no papel, como nas outras vistorias.
  if (!blocos.length && limpo(params.atendente)) {
    blocos.push({
      funcao: 'vistoriador',
      nome: limpo(params.atendente),
      linhas: [limpo(params.cargo) || CARGO_PADRAO],
      assinado: false,
    });
  }
  return blocos;
}
