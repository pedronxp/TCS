/**
 * Dados extras da prévia do portal (npm run dev:preview, ?fixture=organization|individual).
 * Só a prévia lê este arquivo: os testes visuais seguem com `portal-authenticated-fixture.ts`.
 * Tudo aqui é fictício e serve para conferir as telas contra as pranchas.
 */

type Row = Record<string, unknown>;

const agentes = {
  joana: { uid: '61000000-0000-4000-8000-000000000003', nome: 'Joana Agente' },
  carlos: { uid: '61000000-0000-4000-8000-000000000002', nome: 'Carlos Supervisor' },
};

function dia(diasAtras: number, hora = 10, minuto = 0) {
  const data = new Date();
  data.setDate(data.getDate() - diasAtras);
  data.setHours(hora, minuto, 0, 0);
  return data.toISOString();
}

// As quatro primeiras repetem as linhas da tabela `vistorias` da prévia (mesmo id, protocolo e endereço).
const vistoriasBase = [
  { n: 1, protocolo: 'TCS-EXEMPLO-0001', risco: 'R4', endereco: 'Rua das Acácias, 120', bairro: 'Centro', agente: agentes.joana, dias: 0, hora: 9, status: 'concluida', lat: -1.4531, lng: -48.5032, laudo: true },
  { n: 2, protocolo: 'TCS-EXEMPLO-0002', risco: 'R3', endereco: 'Rua das Mangueiras, 42', bairro: 'Jardim Aurora', agente: agentes.carlos, dias: 0, hora: 10, status: 'em_andamento', lat: -1.4602, lng: -48.4951, laudo: false },
  { n: 3, protocolo: 'TCS-EXEMPLO-0003', risco: 'R2', endereco: 'Avenida Brasil, 900', bairro: 'Vila Nova', agente: agentes.joana, dias: 1, hora: 11, status: 'concluida', lat: -1.4489, lng: -48.4887, laudo: true },
  { n: 4, protocolo: 'TCS-EXEMPLO-0004', risco: 'R1', endereco: 'Praça Central, 100', bairro: 'Centro', agente: agentes.joana, dias: 3, hora: 12, status: 'concluida', lat: -1.4558, lng: -48.5044, laudo: true },
  { n: 5, protocolo: 'TCS-EXEMPLO-0005', risco: 'R3', endereco: 'Travessa São José, 14', bairro: 'Vila Nova', agente: agentes.carlos, dias: 5, hora: 14, status: 'concluida', lat: -1.4645, lng: -48.4826, laudo: true },
  { n: 6, protocolo: 'TCS-EXEMPLO-0006', risco: 'R4', endereco: 'Rua Major Vieira, 58', bairro: 'Jardim Aurora', agente: agentes.joana, dias: 12, hora: 15, status: 'concluida', lat: -1.4511, lng: -48.4779, laudo: false },
] as const;

function vistorias(): Row[] {
  return vistoriasBase.map((v) => ({
    id: `63000000-0000-4000-8000-00000000000${v.n}`,
    title: v.protocolo,
    protocol: v.protocolo,
    subtitle: v.endereco,
    address: v.endereco,
    status: v.status,
    risk_level: v.risco,
    occurred_at: dia(v.dias, v.hora, 20),
    agent_name: v.agente.nome,
    agent_user_id: v.agente.uid,
    formulario_id: 'vistoria_estrutural_v1',
    municipality: 'Aurora',
    latitude: v.lat,
    longitude: v.lng,
    document_available: v.laudo,
  }));
}

function documentos(): Row[] {
  return vistorias().map((v) => ({
    ...v,
    title: `Laudo ${String(v.protocol)}`,
    subtitle: v.document_available ? 'PDF disponível com acesso temporário' : 'Laudo em preparação',
  }));
}

// Uma ciência por situação que a página já trata (pending, link_sent, acknowledged, refused, unable_to_sign).
function ciencias(): Row[] {
  const base = [
    { n: 1, status: 'pending', nome: 'Antônia Ferreira', relacao: 'Moradora', v: 0, dias: 0 },
    { n: 2, status: 'link_sent', nome: 'José Ribeiro', relacao: 'Proprietário', v: 2, dias: 1, link: true },
    { n: 3, status: 'link_sent', nome: 'Luzia Mendes', relacao: 'Moradora', v: 4, dias: 2, link: true },
    { n: 4, status: 'acknowledged', nome: 'Paulo Santos', relacao: 'Síndico', v: 3, dias: 3, assinado: true },
    { n: 5, status: 'acknowledged', nome: 'Rita Oliveira', relacao: 'Moradora', v: 5, dias: 5, assinado: true },
    { n: 6, status: 'refused', nome: 'Marcos Lima', relacao: 'Inquilino', v: 5, dias: 6, motivo: 'Não concorda com a interdição.' },
    { n: 7, status: 'unable_to_sign', nome: 'Benedita Souza', relacao: 'Moradora', v: 1, dias: 8, motivo: 'Moradora não alfabetizada; testemunha presente.' },
  ] as const;
  const lista = vistorias();
  return base.map((c) => {
    const vistoria = lista[c.v];
    return {
      id: `66000000-0000-4000-8000-00000000000${c.n}`,
      title: `Laudo ${String(vistoria.protocol)}`,
      subtitle: c.nome,
      status: c.status,
      inspection_protocol: vistoria.protocol,
      recipient_name: c.nome,
      recipient_relationship: c.relacao,
      created_at: dia(c.dias, 9 + c.n),
      ...('link' in c ? { expires_at: dia(c.dias - 3, 9 + c.n), can_copy: false, can_revoke: true } : {}),
      ...(c.status === 'pending' ? { can_generate: true } : {}),
      ...('assinado' in c ? { acknowledged_at: dia(c.dias, 15), outcome: 'acknowledged', document_available: true, signature_available: true } : {}),
      ...('motivo' in c ? { outcome: c.status, reason: c.motivo, acknowledged_at: dia(c.dias, 16), document_available: true } : {}),
    };
  });
}

// Compromissos da semana corrente (o dia é contado a partir de domingo), com as situações que a agenda já trata.
function agenda(): Row[] {
  const domingo = new Date();
  domingo.setDate(domingo.getDate() - domingo.getDay());
  const em = (diaDaSemana: number, hora: number, minuto = 0) => {
    const data = new Date(domingo);
    data.setDate(domingo.getDate() + diaDaSemana);
    data.setHours(hora, minuto, 0, 0);
    return data.toISOString();
  };
  const lista = vistorias();
  const base: Array<[number, number, number, string, string, string, number | null]> = [
    [0, 9, 0, 'Plantão de fim de semana', 'Centro', 'confirmado', null],
    [1, 8, 0, 'Vistoria · Rua das Acácias', 'Centro', 'agendado', 0],
    [1, 14, 0, 'Alinhamento semanal da equipe', 'Sede da Defesa Civil', 'confirmado', null],
    [2, 9, 0, 'Vistoria · Avenida Brasil', 'Vila Nova', 'agendado', 2],
    [3, 10, 0, 'Retorno técnico · Rua das Mangueiras', 'Jardim Aurora', 'pendente', 1],
    [3, 15, 0, 'Entrega de laudo à família', 'Praça Central, 100', 'confirmado', 3],
    [4, 8, 30, 'Vistoria · Travessa São José', 'Vila Nova', 'agendado', 4],
    [4, 13, 0, 'Treinamento: formulário estrutural', 'Sede da Defesa Civil', 'agendado', null],
    [5, 9, 0, 'Vistoria · Rua Major Vieira', 'Jardim Aurora', 'agendado', 5],
    [5, 16, 0, 'Reunião com a coordenação', 'Prefeitura', 'cancelado', null],
    [6, 8, 30, 'Retorno técnico · Rua das Acácias', 'Centro', 'pendente', 0],
    [6, 10, 0, 'Vistoria · Avenida Brasil', 'Vila Nova', 'agendado', 2],
  ];
  return base.map(([d, h, m, titulo, local, status, vistoria], index) => ({
    id: `67000000-0000-4000-8000-0000000000${String(index + 1).padStart(2, '0')}`,
    title: titulo,
    subtitle: local,
    status,
    scheduled_at: em(d, h, m),
    ...(vistoria === null ? {} : { inspection_id: lista[vistoria].id }),
  }));
}

/** Equipe com as quatro situações que a página trata. member-3 mantém o user_id das vistorias. */
function equipe() {
  const pessoa = (n: number, title: string, subtitle: string, status: string) => ({
    id: `member-${n}`,
    user_id: `61000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    title,
    subtitle,
    status,
  });
  return [
    { ...pessoa(1, 'Marina Coordenadora', 'admin', 'active'), user_id: '61000000-0000-4000-8000-000000000001' },
    pessoa(2, 'Carlos Supervisor', 'supervisor', 'active'),
    pessoa(3, 'Joana Agente', 'agent', 'active'),
    pessoa(4, 'Rafael Teixeira', 'agent', 'active'),
    pessoa(5, 'Tatiane Costa', 'supervisor', 'invited'),
    pessoa(6, 'Bruno Lima', 'agent', 'active'),
    pessoa(7, 'Helena Prado', 'agent', 'suspended'),
    pessoa(8, 'Otávio Reis', 'agent', 'removed'),
  ];
}

function convites() {
  return [
    { id: 'invite-1', title: 'paulo.dias@aurora.sp.gov.br', subtitle: 'agent', status: 'pending' },
    { id: 'invite-2', title: 'tatiane.costa@aurora.sp.gov.br', subtitle: 'supervisor', status: 'pending' },
    { id: 'invite-3', title: 'jose.vieira@aurora.sp.gov.br', subtitle: 'agent', status: 'pending' },
    { id: 'invite-4', title: 'rafael.teixeira@aurora.sp.gov.br', subtitle: 'agent', status: 'accepted' },
    { id: 'invite-5', title: 'supervisao@aurora.sp.gov.br', subtitle: 'supervisor', status: 'accepted' },
    { id: 'invite-6', title: 'antigo.agente@aurora.sp.gov.br', subtitle: 'agent', status: 'expired' },
    { id: 'invite-7', title: 'contato.errado@aurora.sp.gov.br', subtitle: 'agent', status: 'revoked' },
  ];
}

const BAIRROS = [
  { id: '67000000-0000-4000-8000-000000000001', nome: 'Centro', ativo: true, em_uso: true, pode_gerenciar: true },
  { id: '67000000-0000-4000-8000-000000000002', nome: 'Vila Reis', ativo: true, em_uso: true, pode_gerenciar: true },
  { id: '67000000-0000-4000-8000-000000000003', nome: 'Jardim Paraíso', ativo: true, em_uso: false, pode_gerenciar: true },
];

/** Comunicados nas quatro situações, com leituras e destinos por bairro. */
function comunicados() {
  const base = (n: number, extra: Record<string, unknown>) => ({
    id: `68000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    autor_nome: 'Marina Coordenadora',
    criado_em: dia(n),
    destinos: [{ todo_municipio: true }],
    total_leituras: 0,
    lido: true,
    pode_editar: true,
    envios: [],
    ...extra,
  });
  const bairro = (i: number) => ({ bairro_id: BAIRROS[i].id, bairro_nome: BAIRROS[i].nome, todo_municipio: false });
  return [
    base(1, { titulo: 'Chuva forte nas próximas 24 horas', conteudo: 'A Defesa Civil alerta para chuva forte a partir desta noite. Evite áreas de encosta e margens de córregos. Em emergência, ligue 199.', severidade: 'alerta', status: 'publicado', publicado_em: dia(0, 9, 12), expira_em: dia(-1, 9, 12), total_leituras: 214, lido: false }),
    base(2, { titulo: 'Interdição parcial na Rua das Palmeiras', conteudo: 'O trecho entre os números 120 e 180 segue interditado para avaliação estrutural. Use as vias paralelas.', severidade: 'emergencia', status: 'publicado', publicado_em: dia(1, 16, 40), destinos: [bairro(0)], total_leituras: 87 }),
    base(3, { titulo: 'Plantão de domingo da Defesa Civil', conteudo: 'A equipe de plantão atende Vila Reis e Centro no domingo, das 8h às 18h.', severidade: 'informacao', status: 'publicado', publicado_em: dia(3, 11, 5), destinos: [bairro(0), bairro(1)], total_leituras: 41 }),
    base(4, { titulo: 'Limpeza de bueiros no Jardim Paraíso', conteudo: 'Mutirão de limpeza de bueiros na próxima semana.', severidade: 'informacao', status: 'agendado', publicar_em: dia(-3, 8, 0), destinos: [bairro(2)] }),
    base(5, { titulo: 'Orientações para o período de estiagem', conteudo: 'Rascunho em revisão pela equipe.', severidade: 'informacao', status: 'rascunho' }),
    base(6, { titulo: 'Fim do alerta de ventos fortes', conteudo: 'O alerta de ventos fortes foi encerrado.', severidade: 'alerta', status: 'arquivado', publicado_em: dia(12, 10, 0), total_leituras: 156 }),
  ];
}

/** Chamados nas situações que o Suporte agrupa, com conversa pública no primeiro. */
function chamados() {
  const c = (n: number, extra: Record<string, unknown>) => ({ id: `69000000-0000-4000-8000-${String(n).padStart(12, '0')}`, subtitle: `SUP-2026/0${190 - n}`, ...extra });
  return [
    c(1, { title: 'Fotos não sincronizam no tablet da Joana', status: 'waiting_customer', priority: 'high', category: 'tecnico', created_at: dia(3, 9, 40), description: 'Desde ontem o tablet da Joana não envia as fotos das vistorias. As vistorias aparecem no portal sem imagens (TCS-EXEMPLO-0001 e TCS-EXEMPLO-0003).' }),
    c(2, { title: 'Dúvida sobre o limite de vistorias do ciclo', status: 'in_progress', priority: 'normal', category: 'financeiro', created_at: dia(4, 16, 10), description: 'Queremos entender como o limite do plano é contado quando uma vistoria é devolvida.' }),
    c(3, { title: 'Incluir o bairro Jardim Paraíso no território', status: 'open', priority: 'normal', category: 'operacao', created_at: dia(5, 11, 0), description: 'O bairro novo ainda não aparece como destino dos comunicados.' }),
    c(4, { title: 'Erro ao gerar o laudo em PDF', status: 'resolved', priority: 'high', category: 'tecnico', created_at: dia(15, 8, 20), description: 'O laudo da vistoria TCS-EXEMPLO-0006 não abria.' }),
  ];
}

function conversaDoChamado(ticketId: string) {
  if (ticketId !== chamados()[0].id) return { events: [] };
  return {
    events: [
      { id: 'evt-1', event_type: 'support_message', visibility: 'shared', message: 'Obrigado. Vimos que o tablet está com o app 3.8.0 e pouco espaço livre. As fotos ficam na fila até haver espaço.', created_at: dia(3, 11, 5) },
      { id: 'evt-2', event_type: 'support_message', visibility: 'shared', message: 'Pode pedir à Joana para atualizar para a versão 3.9.2 e liberar espaço? Depois, abra Vistorias e toque em Sincronizar. Fico aguardando o retorno.', created_at: dia(0, 13, 22) },
    ],
  };
}

/** Resposta da prévia para o RPC, ou `undefined` para cair no fixture padrão. */
export function portalExtraRpc(rpc: string, payload: Record<string, unknown>, fixture = 'organization'): unknown {
  if (rpc === 'portal_get_workspace') {
    const section = String(payload.p_section ?? '');
    if (section === 'vistorias') return { section, items: vistorias(), summary: { inspections: vistoriasBase.length, generated_at: dia(0) } };
    if (section === 'agenda') return { section, items: agenda(), summary: {} };
    if (section === 'consumo' && fixture === 'organization') {
      return {
        section,
        items: [
          { id: 'usage-1', title: 'Vistorias', subtitle: '1.236 de 1.500 utilizadas', status: '82%' },
          { id: 'usage-2', title: 'Armazenamento', subtitle: '46,3 GB de 100 GB', status: '46%' },
        ],
        summary: { inspections: 1236 },
      };
    }
    if (section === 'suporte') { const items = chamados(); return { section, items, summary: { open: items.filter((item) => item.status !== 'resolved').length, total: items.length } }; }
    if (section === 'equipe') return { section, items: equipe(), summary: {} };
    if (section === 'convites') return { section, items: convites(), summary: {} };
    if (section === 'documentos') return { section, items: documentos(), summary: { inspections: vistoriasBase.length, generated_at: dia(0) } };
    return undefined;
  }
  if (rpc === 'portal_get_map_workspace') return { section: 'mapa', items: vistorias(), summary: {} };
  if (rpc === 'portal_list_acknowledgements') return ciencias();
  if (rpc === 'portal_list_comunicados') return comunicados();
  if (rpc === 'portal_get_support_timeline') return conversaDoChamado(String(payload.p_ticket_id ?? ''));
  if (rpc === 'portal_list_bairros') return BAIRROS;
  return undefined;
}
