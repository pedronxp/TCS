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

/** Resposta da prévia para o RPC, ou `undefined` para cair no fixture padrão. */
export function portalExtraRpc(rpc: string, payload: Record<string, unknown>): unknown {
  if (rpc === 'portal_get_workspace') {
    const section = String(payload.p_section ?? '');
    if (section === 'vistorias') return { section, items: vistorias(), summary: { inspections: vistoriasBase.length, generated_at: dia(0) } };
    if (section === 'documentos') return { section, items: documentos(), summary: { inspections: vistoriasBase.length, generated_at: dia(0) } };
    return undefined;
  }
  if (rpc === 'portal_get_map_workspace') return { section: 'mapa', items: vistorias(), summary: {} };
  if (rpc === 'portal_list_acknowledgements') return ciencias();
  return undefined;
}
