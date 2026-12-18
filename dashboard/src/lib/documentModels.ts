import { buildAcknowledgementReceiptHtml, buildCombinedDocumentHtml } from '../../../utils/acknowledgementReceiptBuilder';
import { ASSETS, flattenPerguntas } from '../../../utils/formulariosAssets';
import { buildLaudoHtml, buildTermoInterdicaoHtml, LAUDO_LAYOUTS, type LaudoData } from '../../../utils/laudoPdfBuilder';
import { calcularRiscoFormulario } from '../../../utils/riscoUtils';
import { PDF_DESIGN_VERSION } from '../../../supabase/functions/_shared/pdfDesignSystem';
import { buildHtml as buildMonthlyEmailHtml } from '../../../supabase/functions/send-monthly-report/emailTemplate';
import {
  DOCUMENT_TEMPLATE_VERSIONS,
  INITIAL_ACKNOWLEDGEMENT_DECLARATION,
  type AcknowledgementOutcome,
  type LocalAcknowledgementEvent,
  type LocalGeneratedDocument,
} from '../../../types/documentAcknowledgement';
import { buildIndicatorsReportHtml } from '@/pages/portal/indicatorsReport';

/**
 * Vitrine dos documentos que o sistema gera. A prévia usa os MESMOS geradores do app e do
 * site: mudou o gerador, mudou a prévia. Todos os dados abaixo são inventados.
 */
export type DocumentGroup = 'report' | 'term' | 'receipt' | 'other';
export type ModelPreview = { html: string; landscape?: boolean } | { images: string[] };

export interface DocumentModel {
  id: string;
  group: DocumentGroup;
  name: string;
  /** Formulário e situação em que este modelo sai. */
  when: string;
  madeIn: 'App' | 'App e site' | 'Servidor' | 'Site';
  /** Onde a pessoa gera o documento. */
  where: string;
  version: string;
  /** Aprovado como referência visual, ou o que sai quando ninguém escolhe outro. */
  standing?: 'reference' | 'default';
  /** Diferenças conhecidas em relação aos outros modelos do mesmo documento. */
  differences: string[];
  preview: () => Promise<ModelPreview>;
}

export const DOCUMENT_GROUPS: ReadonlyArray<{ value: DocumentGroup; label: string }> = [
  { value: 'report', label: 'Relatório e laudo' },
  { value: 'term', label: 'Termo de interdição' },
  { value: 'receipt', label: 'Ciência do morador' },
  { value: 'other', label: 'Outros' },
];

const MUNICIPIO = 'Serra Azul do Norte';
const AGENTE = 'Mariana Lopes Teixeira';
const MORADOR = 'Joaquim Ribeiro Prado';
const DATA = '2026-12-14T14:35:00-03:00';

const foto = (numero: number) => `data:image/svg+xml;base64,${btoa(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#d5dce4"/><path d="M0 520 360 380 1200 540V900H0z" fill="#6c804b"/><path d="M660 300h300v220H660z" fill="#e8e0d4"/><path d="M650 300 810 210 970 300z" fill="#8a4b3a"/><text x="40" y="860" font-family="Arial" font-size="44" fill="#fff">FOTO DE EXEMPLO ${numero}</text></svg>`,
)}`;

const assinatura = (seed = 1) => [0, 1, 2].map((s) => ({
  points: Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    return { x: 0.08 + s * 0.28 + t * 0.26, y: 0.55 + 0.25 * Math.sin(t * Math.PI * (2 + s + seed)) * (1 - t * 0.4) };
  }),
}));

const DESLIZAMENTO: Record<string, string> = {
  desl2_q1: 'q1_b', desl2_q2: 'q2_c', desl2_q2_exposicao_altura_distancia: 'alto',
  desl2_q2_justificativa_tecnica: 'Talude com cerca de 6 m de altura a 3 m da parede dos fundos.',
  desl2_q3: 'q3_b', desl2_q4: 'q4_b', desl2_q5: 'q5_b', desl2_q6: 'q6_a', desl2_q7: 'q7_b',
  desl2_q8: 'q8_a', desl2_q9: 'q9_b', desl2_q10: 'q10_b',
  desl2_observacoes: 'Água de chuva escoa sem canaleta pelo talude.',
};

/** Segunda opção de cada pergunta: basta para o modelo ter o que mostrar. */
function respostasDeExemplo(formularioId: string): Record<string, string> {
  if (formularioId === 'vistoria_deslizamento_v3') return DESLIZAMENTO;
  return Object.fromEntries(flattenPerguntas(ASSETS[formularioId]).flatMap((pergunta) => {
    if (pergunta.tipoEntrada === 'numero_decimal') return [[pergunta.id, '12']];
    return pergunta.opcoes?.length ? [[pergunta.id, pergunta.opcoes[Math.min(1, pergunta.opcoes.length - 1)].id]] : [];
  }));
}

function dados(extra: Partial<LaudoData> = {}): LaudoData {
  const formularioId = extra.formularioId ?? 'vistoria_deslizamento_v3';
  const asset = ASSETS[formularioId];
  const respostas = respostasDeExemplo(formularioId);
  const calculo = calcularRiscoFormulario({
    perguntas: flattenPerguntas(asset),
    respostas,
    limites: asset.classificacao?.limites,
    formularioId,
    formularioSystemCode: formularioId,
    formularioVersao: asset.versao,
    tipoCalculo: asset.tipoCalculo,
  });
  return {
    id: '00000000-0000-4000-8000-000000000412',
    protocolo: 'TCS-SAN-2026-000412',
    nivelRisco: calculo.nivelRisco,
    pontuacaoTotal: calculo.pontuacaoTotal,
    calculoRisco: calculo,
    respostasJson: JSON.stringify(respostas),
    endereco: 'Rua das Acácias, 214 - Vila Esperança',
    bairro: 'Vila Esperança',
    municipio: MUNICIPIO,
    dataVistoria: DATA,
    agenteNome: AGENTE,
    responsavelNome: MORADOR,
    cargo: 'Agente de Defesa Civil',
    latitude: -19.91234,
    longitude: -43.95678,
    fotosUrls: [1, 2, 3, 4].map(foto),
    mediaCompleteness: { expected_count: 4, available_count: 4, pending_count: 0 },
    ...extra,
    formularioId,
  };
}

const final = (): Partial<LaudoData> => ({
  documentStatus: 'final',
  agentSignatureStrokes: assinatura(),
  observacoesTecnicas: 'Recomenda-se não ocupar o cômodo dos fundos até a execução de drenagem e contenção do talude.',
});

const vistoriaGeral = () => dados({
  ...final(),
  formularioId: 'vistoria_geral_v1',
  observacoesTecnicas: undefined,
  calculoRisco: null,
  respostasJson: JSON.stringify({
    vg_ocorrencias: 'ameaca_escor_barranco,alagamento',
    vg_parecer: 'Barranco com sinais de movimentação nos fundos do terreno. Morador orientado a não ocupar o quarto dos fundos durante as chuvas.',
    vg_engenheiro_nome: 'Carlos Menezes Duarte',
    vg_engenheiro_crea: 'CREA-MG 000000/D',
    vg_coordenador_nome: 'Helena Prado Siqueira',
    vg_risco: 'medio',
  }),
  assinanteNome: AGENTE,
  assinanteFuncao: 'vistoriador',
  identidade: { title: `Defesa Civil de ${MUNICIPIO}`, motto: 'Prevenir para proteger', agencyLine: `Prefeitura Municipal de ${MUNICIPIO}` },
  fotosUrls: [foto(1), foto(2)],
});

const termo = (assinado: boolean) => buildTermoInterdicaoHtml(
  dados({ nivelRisco: 'r4', cargo: assinado ? 'Agente de Defesa Civil' : undefined, agentSignatureStrokes: assinado ? assinatura(2) : null }),
  {
    nomeNotificado: MORADOR, cpfNotificado: '', enderecoRua: 'Rua das Acácias', enderecoNumero: '214',
    complemento: 'Casa dos fundos', bairro: 'Vila Esperança', cidade: MUNICIPIO, telefone: '(31) 90000-0000',
  },
);

const documentoApresentado = (previewHtml = ''): LocalGeneratedDocument => ({
  id: 'exemplo', vistoriaId: 'exemplo', documentType: 'report', documentVersion: 1,
  templateVersion: DOCUMENT_TEMPLATE_VERSIONS.report,
  contentSnapshot: JSON.stringify({ payload: { endereco: 'Rua das Acácias, 214 - Vila Esperança', municipio: MUNICIPIO, dataVistoria: DATA } }),
  contentHash: '', pdfHash: '', pdfLocalUri: null, previewHtml, remotePath: null, byteSize: 0, createdBy: 'exemplo',
  createdAtDevice: DATA, trainingMode: false, status: 'available', supersedesId: null,
});

const MOTIVOS: Record<AcknowledgementOutcome, string | null> = {
  acknowledged: null,
  refused: 'Disse que vai procurar orientação antes de assinar.',
  unable_to_sign: 'Está com a mão direita imobilizada.',
};

const ciencia = (outcome: AcknowledgementOutcome): LocalAcknowledgementEvent => ({
  id: 'exemplo', clientEventId: 'exemplo', documentId: 'exemplo', outcome,
  declarationVersion: INITIAL_ACKNOWLEDGEMENT_DECLARATION.version,
  declarationText: INITIAL_ACKNOWLEDGEMENT_DECLARATION.text,
  declarationHash: '', recipientName: MORADOR, recipientRelationship: 'Morador',
  signatureStrokes: outcome === 'acknowledged' ? assinatura(3) : null, signatureHash: null,
  reason: MOTIVOS[outcome],
  witness: outcome === 'acknowledged' ? null : { name: 'Paulo Henrique Matos', confirmation: 'present' },
  occurredAtDevice: '2026-12-14T15:10:00-03:00', recordedAtServer: '2026-12-14T15:12:00-03:00',
  deviceIdHash: null, createdBy: 'exemplo', syncStatus: 'confirmed', protocol: 'TCS-SAN-2026-000413',
  remoteSignaturePath: null, errorCode: null, attempts: 0, trainingMode: false, correctionOf: null, correctionReason: null,
});

const RESULTADO = 'App: Resultado da vistoria › Laudo técnico (PDF)';
const SEM_CABECALHO = 'O cabeçalho usa o logotipo genérico, sem o brasão nem o nome do município.';
const SEM_BRASAO = 'O cabeçalho tem o nome do município, mas usa o logotipo genérico no lugar do brasão.';
const SEM_PAGINA = 'O rodapé sai só no fim do texto, sem "Página X de Y".';
const ESCOLHA_DO_LAYOUT: Record<string, string> = {
  classico: 'Sai quando o agente escolhe "Clássico".',
  ficha: 'Sai quando o agente não escolhe outra aparência.',
  oficio: 'Sai quando o agente escolhe "Ofício".',
  resumo: 'Sai quando o agente escolhe "Resumo executivo".',
};

export const DOCUMENT_MODELS: DocumentModel[] = [
  {
    id: 'vistoria-geral', group: 'report', name: 'Relatório · Vistoria Geral', standing: 'reference',
    when: 'Formulário Vistoria Geral. O vistoriador escolhe a classificação; não há pontuação.',
    madeIn: 'App', where: RESULTADO, version: DOCUMENT_TEMPLATE_VERSIONS.report, differences: [],
    preview: async () => ({ html: await buildLaudoHtml(vistoriaGeral()) }),
  },
  ...LAUDO_LAYOUTS.map((layout): DocumentModel => ({
    id: `relatorio-${layout.id}`, group: 'report', name: `Relatório final · ${layout.titulo}`,
    standing: layout.id === 'ficha' ? 'default' : undefined,
    when: `Formulários com pontuação. ${ESCOLHA_DO_LAYOUT[layout.id]}`,
    madeIn: 'App', where: RESULTADO, version: DOCUMENT_TEMPLATE_VERSIONS.report,
    differences: [
      'O mesmo relatório tem quatro aparências, conforme a escolha do agente.',
      layout.id === 'classico' ? SEM_CABECALHO : SEM_BRASAO,
      SEM_PAGINA,
    ],
    preview: async () => ({ html: await buildLaudoHtml(dados({ ...final(), layout: layout.id })) }),
  })),
  {
    id: 'relatorio-preliminar', group: 'report', name: 'Relatório preliminar',
    when: 'Gerado fora da tela de resultado. Sai sem assinatura e sem escolha de aparência.',
    madeIn: 'App', where: 'App: Relatório de vistoria › Exportar', version: DOCUMENT_TEMPLATE_VERSIONS.report,
    differences: ['Sempre no visual Clássico, mesmo quando a final sai como Ficha técnica.', SEM_CABECALHO, SEM_PAGINA],
    preview: async () => ({ html: await buildLaudoHtml(dados({ documentStatus: 'preliminary' })) }),
  },
  {
    id: 'laudo-tecnico', group: 'report', name: 'Laudo técnico',
    when: 'Gerado pelo detalhe da vistoria. Sempre preliminar.',
    madeIn: 'App', where: 'App: detalhe da vistoria › Laudo técnico', version: DOCUMENT_TEMPLATE_VERSIONS.technical_report,
    differences: [
      'Tem outro nome, mas o conteúdo é o mesmo do relatório preliminar.',
      'Não tem conclusão técnica nem assinatura de responsável técnico.',
      SEM_CABECALHO,
      SEM_PAGINA,
    ],
    preview: async () => ({ html: await buildLaudoHtml(dados({ documentStatus: 'preliminary', cargo: undefined })) }),
  },
  {
    id: 'relatorio-arvore', group: 'report', name: 'Relatório · Avaliação de árvore',
    when: 'Formulário de avaliação de árvore. O resultado é iminente ou não iminente, sem R1 a R4.',
    madeIn: 'App', where: RESULTADO, version: DOCUMENT_TEMPLATE_VERSIONS.report,
    differences: ['Cita outro órgão como fonte da metodologia. Falta decidir se a citação fica.', SEM_BRASAO, SEM_PAGINA],
    preview: async () => ({ html: await buildLaudoHtml(dados({ ...final(), observacoesTecnicas: undefined, formularioId: 'avaliacao_arvore_cbmmg_v1', layout: 'ficha', fotosUrls: [foto(1), foto(2)] })) }),
  },
  {
    id: 'relatorio-treinamento', group: 'report', name: 'Relatório de treinamento',
    when: 'Vistoria feita no modo treinamento. Não vale como documento oficial.',
    madeIn: 'App', where: RESULTADO, version: DOCUMENT_TEMPLATE_VERSIONS.report, differences: [],
    preview: async () => ({ html: await buildLaudoHtml(dados({ ...final(), layout: 'ficha', modoTreinamento: true })) }),
  },
  {
    id: 'relatorio-servidor', group: 'report', name: 'Relatório gerado pelo painel',
    when: 'Formulários com pontuação, quando alguém gera pelo site. Não atende a Vistoria Geral.',
    madeIn: 'Servidor', where: 'Site: vistoria › Gerar relatório', version: `web-${PDF_DESIGN_VERSION}`,
    differences: [
      'É outro desenho do mesmo relatório: cores, ordem e tabelas não batem com os do app.',
      'Leva no máximo 3 fotos; o app leva todas.',
      'Vistoria sem o cálculo guardado mostra códigos internos no lugar das perguntas, como nesta amostra.',
      SEM_CABECALHO,
    ],
    preview: async () => ({ images: ['/modelos/relatorio-servidor-p1.webp', '/modelos/relatorio-servidor-p2.webp'] }),
  },
  {
    id: 'termo-interdicao', group: 'term', name: 'Termo de interdição', standing: 'default',
    when: 'Vistorias em R3 ou R4, para entregar ao morador.',
    madeIn: 'App', where: 'App: Resultado da vistoria › Termo de interdição', version: DOCUMENT_TEMPLATE_VERSIONS.interdiction_term,
    differences: ['Não diz qual foi o risco que motivou a interdição.', 'Não tem linha para o morador assinar.', SEM_CABECALHO],
    preview: async () => ({ html: termo(true) }),
  },
  {
    id: 'termo-sem-assinatura', group: 'term', name: 'Termo sem assinatura',
    when: 'R3 ou R4, gerado nas telas Laudo e Relatório do app ou impresso pelo site.',
    madeIn: 'App e site', where: 'App: Laudo e Relatório · Site: vistoria › Termo', version: DOCUMENT_TEMPLATE_VERSIONS.interdiction_term,
    differences: [
      'O cargo impresso muda conforme a tela em que o Termo foi gerado.',
      'Impresso pelo site, não fica guardado nem recebe a ciência do morador.',
      SEM_CABECALHO,
    ],
    preview: async () => ({ html: termo(false) }),
  },
  ...([
    ['acknowledged', 'Morador ciente', 'O morador assinou na tela.'],
    ['refused', 'Morador recusou', 'O morador não quis assinar. Pede motivo e testemunha.'],
    ['unable_to_sign', 'Não pôde assinar', 'O morador não conseguiu assinar. Pede motivo e testemunha.'],
  ] as const).map(([outcome, name, when]): DocumentModel => ({
    id: `ciencia-${outcome}`, group: 'receipt', name: `Comprovante · ${name}`, when,
    madeIn: 'App', where: 'App: ciência do morador, depois de gerar um documento', version: INITIAL_ACKNOWLEDGEMENT_DECLARATION.version,
    differences: ['Mostra só o protocolo da ciência, não o do documento apresentado.', SEM_CABECALHO],
    preview: async () => ({ html: buildAcknowledgementReceiptHtml(documentoApresentado(), ciencia(outcome)) }),
  })),
  {
    id: 'ciencia-combinado', group: 'receipt', name: 'Documento com o comprovante junto',
    when: 'Compartilhar o documento já com a ciência. O comprovante entra como última página.',
    madeIn: 'App', where: 'App: ciência do morador › Compartilhar', version: INITIAL_ACKNOWLEDGEMENT_DECLARATION.version, differences: [],
    preview: async () => {
      const html = await buildLaudoHtml(dados({ ...final(), layout: 'ficha' }));
      return { html: buildCombinedDocumentHtml(html, documentoApresentado(html), ciencia('acknowledged')) };
    },
  },
  {
    id: 'indicadores', group: 'other', name: 'Relatório de indicadores',
    when: 'O gestor exporta os números do período em PDF.',
    madeIn: 'Site', where: 'Painel da organização › Relatórios', version: 'sem número',
    differences: ['Os títulos das colunas saem com nomes internos, em inglês.', 'Não tem brasão nem número de página.'],
    preview: async () => ({
      landscape: true,
      html: buildIndicatorsReportHtml({
        owner: `Prefeitura de ${MUNICIPIO}`, from: '2026-11-16T12:00:00-03:00', to: '2026-12-16T12:00:00-03:00',
        indicators: [{ label: 'Vistorias', value: 12 }, { label: 'Em R3 ou R4', value: 6 }, { label: 'Documentos emitidos', value: 11 }],
        rows: Array.from({ length: 12 }, (_, i) => ({
          occurredAt: `2026-12-${String(i + 1).padStart(2, '0')}T13:20:00-03:00`, riskLevel: ['r1', 'r2', 'r3', 'r4'][i % 4], status: 'concluida',
          protocol: `TCS-SAN-2026-${String(400 + i).padStart(6, '0')}`, agent: AGENTE, formId: 'vistoria_deslizamento_v3',
          location: ['Vila Esperança', 'Centro', 'Alto da Serra'][i % 3], documents: i % 3,
        })),
      }),
    }),
  },
  {
    id: 'email-mensal', group: 'other', name: 'E-mail de resumo mensal',
    when: 'Enviado sozinho ao gestor no começo do mês.',
    madeIn: 'Servidor', where: 'Automático, nos primeiros dias do mês', version: 'sem número',
    differences: ['Não tem a identidade do município.', 'A nota média sai com ponto no lugar da vírgula.'],
    preview: async () => ({
      html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head><body>${buildMonthlyEmailHtml(`Prefeitura de ${MUNICIPIO}`, '2026-11', {
        vistorias: 48, vistorias_mes_anterior: 42, alto_risco: 9, agentes_ativos: 5,
        top_agentes: [{ agente: AGENTE, vistorias: 21 }, { agente: 'Rafael Couto Nunes', vistorias: 17 }],
        qe: { avaliadas: 25, aprovadas: 23, nota_media: 4.6 },
      })}</body></html>`,
    }),
  },
];
