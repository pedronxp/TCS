/**
 * Blocos de assinatura da Vistoria Geral. O traço do usuário só entra no bloco
 * da função que ele escolheu, com o nome do perfil dele; nunca sob o nome
 * digitado de outra pessoa. Quem não assinou fica com a linha em branco.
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

export function blocosDeAssinatura(params: {
  respostas: Record<string, unknown>;
  municipio?: string;
  atendente?: string;
  cargo?: string;
  assinanteNome?: string;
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
      const crea = assinado && nomeDigitadoDeOutraPessoa(params.respostas, funcao, assinante)
        ? ''
        : limpo(params.respostas.vg_engenheiro_crea);
      linhas = ['Engenheiro Civil', crea && (/^crea/i.test(crea) ? crea : `CREA ${crea}`)];
    } else if (funcao === 'coordenador') {
      linhas = ['Coordenador da Defesa Civil', municipio];
    } else {
      linhas = [limpo(params.cargo) || 'Vistoriador', municipio];
    }
    blocos.push({ funcao, nome, linhas: linhas.filter(Boolean), assinado });
  }

  // Sem ninguém nomeado, sobra a linha do atendente para assinar no papel.
  if (!blocos.length && limpo(params.atendente)) {
    blocos.push({
      funcao: 'vistoriador',
      nome: limpo(params.atendente),
      linhas: [limpo(params.cargo) || 'Vistoriador', municipio].filter(Boolean),
      assinado: false,
    });
  }
  return blocos;
}
