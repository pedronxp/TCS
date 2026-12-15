/**
 * Dados fictícios para a prévia (`npm run dev:preview`) das páginas de Comunicação do console:
 * Mensagens (console e portal), Avisos push e Comunicados.
 *
 * Não é usado pelas suítes do Playwright (as capturas de referência não mudam).
 * Para ligar na prévia, em `vite.dev-preview.config.ts`, antes do `else body = isPortal ...`:
 *
 *   import { consoleCommsRpc } from './tests/visual/console-comms-preview-fixture.ts';
 *   ...
 *   else if (consoleCommsRpc(rpc, payload, fixture) !== undefined) body = consoleCommsRpc(rpc, payload, fixture);
 *
 * Só nomes de RPC que já existem no banco. Nenhum valor em dinheiro, CPF ou id exibido como protocolo.
 */

const ORG_A = '00000000-0000-4000-8000-0000000000c1';
const ORG_B = '00000000-0000-4000-8000-0000000000c2';

function ago(minutes: number) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function ahead(minutes: number) {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

type InboxRow = {
  id: string;
  event_type: string;
  module_key: string;
  severity: 'info' | 'success' | 'warning' | 'error' | 'critical';
  title: string;
  body: string;
  route_key: string | null;
  organization_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown>;
  thread_key: string | null;
  created_at: string;
  read_at: string | null;
};

function row(partial: Partial<InboxRow> & Pick<InboxRow, 'id' | 'title' | 'body' | 'module_key'>): InboxRow {
  return {
    event_type: 'system.event',
    severity: 'info',
    route_key: null,
    organization_id: null,
    entity_type: null,
    entity_id: null,
    payload: {},
    thread_key: null,
    created_at: ago(30),
    read_at: null,
    ...partial,
  };
}

export function internalInbox() {
  const items = [
    row({ id: '71000000-0000-4000-8000-000000000001', module_key: 'whatsapp', severity: 'critical', route_key: 'whatsapp.session', organization_id: ORG_A, title: 'Fila do WhatsApp parada na Prefeitura Exemplo', body: 'O bot não consome a fila desta organização há alguns minutos. Nenhum envio foi repetido automaticamente.', created_at: ago(18) }),
    row({ id: '71000000-0000-4000-8000-000000000002', module_key: 'customers', severity: 'warning', route_key: 'customer.updated', entity_id: ORG_B, title: 'Cliente com cadastro incompleto', body: 'A Prefeitura Modelo ainda não informou o responsável técnico. Revise o cadastro antes de liberar novos agentes.', created_at: ago(95) }),
    row({ id: '71000000-0000-4000-8000-000000000003', module_key: 'communication', severity: 'warning', route_key: 'communication.published', organization_id: ORG_A, title: 'Comunicado de alerta publicado', body: 'A Defesa Civil da Prefeitura Exemplo publicou um comunicado com severidade Alerta.', created_at: ago(60 * 20), read_at: ago(60 * 19) }),
    row({ id: '71000000-0000-4000-8000-000000000004', module_key: 'notifications', severity: 'info', title: 'Aviso push concluído', body: 'A campanha “Atualize o app” terminou de ser entregue aos aparelhos elegíveis.', created_at: ago(60 * 26), read_at: ago(60 * 25) }),
  ];
  return { unread_count: items.filter((item) => !item.read_at).length, items };
}

export function organizationInbox() {
  const items = [
    row({ id: '72000000-0000-4000-8000-000000000001', module_key: 'communication', severity: 'warning', route_key: 'communication.published', organization_id: ORG_A, thread_key: 'communication', title: 'Comunicado agendado publicado', body: 'O comunicado “Chuva forte nas próximas 24 horas” foi publicado no app e no portal.', created_at: ago(40) }),
    row({ id: '72000000-0000-4000-8000-000000000002', module_key: 'communication', severity: 'info', route_key: 'communication.draft', organization_id: ORG_A, thread_key: 'communication', title: 'Rascunho salvo pela equipe', body: 'Há um rascunho de comunicado aguardando revisão.', created_at: ago(60 * 5), read_at: ago(60 * 4) }),
    row({ id: '72000000-0000-4000-8000-000000000003', module_key: 'notifications', severity: 'info', thread_key: 'system', title: 'Nova versão do app disponível', body: 'Peça aos agentes que atualizem o app antes da próxima vistoria.', created_at: ago(60 * 30), read_at: ago(60 * 29) }),
  ];
  return { unread_count: items.filter((item) => !item.read_at).length, items };
}

export function notificationCampaigns() {
  return [
    { id: '73000000-0000-4000-8000-000000000001', title: 'Atualize o app para a versão mais recente', category: 'operational', priority: 'normal', municipio: null, target_platforms: ['android'], target_roles: [], status: 'completed', recipient_count: 418, sent_count: 412, failed_count: 6, skipped_count: 0, failure_reason: null, created_at: ago(60 * 26), completed_at: ago(60 * 25), scheduled_at: null },
    { id: '73000000-0000-4000-8000-000000000002', title: 'Manutenção programada no domingo', category: 'maintenance', priority: 'high', municipio: null, target_platforms: ['android', 'web'], target_roles: [], status: 'queued', recipient_count: 0, sent_count: 0, failed_count: 0, skipped_count: 0, failure_reason: null, created_at: ago(60 * 3), completed_at: null, scheduled_at: ahead(60 * 30) },
    { id: '73000000-0000-4000-8000-000000000003', title: 'Nova regra de risco em vigor', category: 'operational', priority: 'normal', municipio: 'Cidade Exemplo', target_platforms: ['web'], target_roles: ['supervisor', 'admin'], status: 'partial', recipient_count: 45, sent_count: 38, failed_count: 0, skipped_count: 7, failure_reason: null, created_at: ago(60 * 50), completed_at: ago(60 * 49), scheduled_at: null },
    { id: '73000000-0000-4000-8000-000000000004', title: 'Sessões encerradas por segurança', category: 'security', priority: 'high', municipio: 'Cidade Modelo', target_platforms: ['android'], target_roles: ['agent'], status: 'processing', recipient_count: 160, sent_count: 120, failed_count: 0, skipped_count: 0, failure_reason: null, created_at: ago(25), completed_at: null, scheduled_at: null },
    { id: '73000000-0000-4000-8000-000000000005', title: 'Formulário novo liberado', category: 'operational', priority: 'normal', municipio: 'Cidade Modelo', target_platforms: ['android'], target_roles: ['agent'], status: 'no_recipients', recipient_count: 0, sent_count: 0, failed_count: 0, skipped_count: 0, failure_reason: 'no_eligible_recipients', created_at: ago(60 * 80), completed_at: ago(60 * 80), scheduled_at: null },
    { id: '73000000-0000-4000-8000-000000000006', title: 'Lembrete de sincronização', category: 'operational', priority: 'normal', municipio: 'Cidade Exemplo', target_platforms: ['android'], target_roles: ['agent'], status: 'failed', recipient_count: 11, sent_count: 0, failed_count: 11, skipped_count: 0, failure_reason: 'dispatch_error', created_at: ago(60 * 100), completed_at: ago(60 * 100), scheduled_at: null },
  ];
}

export function notificationReadiness() {
  return { total_active_endpoints: 214, eligible_users: 171, platforms: { android: 188, ios: 0, web: 26 } };
}

export function orgsComunicados() {
  return [
    { organization_id: ORG_A, organization_name: 'Prefeitura Exemplo', municipality: 'Cidade Exemplo', comunicados_publicados: 3, comunidades_ativas: 1, numeros_vinculados: 1, envios_pendentes: 0, envios_falhas: 0 },
    { organization_id: ORG_B, organization_name: 'Prefeitura Modelo', municipality: 'Cidade Modelo', comunicados_publicados: 0, comunidades_ativas: 0, numeros_vinculados: 0, envios_pendentes: 0, envios_falhas: 0 },
  ];
}

export function comunicadosOrg(organizationId: string) {
  const isA = organizationId === ORG_A;
  return {
    organization: { id: organizationId, name: isA ? 'Prefeitura Exemplo' : 'Prefeitura Modelo', municipality: isA ? 'Cidade Exemplo' : 'Cidade Modelo' },
    sessoes: [],
    chats: [],
    canais: [],
    comunicados: isA
      ? [
          { id: '74000000-0000-4000-8000-000000000001', titulo: 'Chuva forte nas próximas 24 horas', severidade: 'alerta', status: 'publicado', publicado_em: ago(60 * 20), publicar_em: null, expira_em: null, criado_em: ago(60 * 21), envios: [] },
          { id: '74000000-0000-4000-8000-000000000002', titulo: 'Interdição parcial de via no Centro', severidade: 'emergencia', status: 'publicado', publicado_em: ago(60 * 70), publicar_em: null, expira_em: null, criado_em: ago(60 * 71), envios: [] },
          { id: '74000000-0000-4000-8000-000000000003', titulo: 'Mutirão de limpeza de bueiros', severidade: 'informacao', status: 'publicado', publicado_em: ago(60 * 150), publicar_em: null, expira_em: null, criado_em: ago(60 * 151), envios: [] },
          { id: '74000000-0000-4000-8000-000000000004', titulo: 'Previsão de chuva acima do normal', severidade: 'alerta', status: 'agendado', publicado_em: null, publicar_em: ahead(60 * 20), expira_em: null, criado_em: ago(60), envios: [] },
          { id: '74000000-0000-4000-8000-000000000005', titulo: 'Vacinação de animais no bairro', severidade: 'informacao', status: 'rascunho', publicado_em: null, publicar_em: null, expira_em: null, criado_em: ago(120), envios: [] },
        ]
      : [],
  };
}

/** Resposta fictícia de uma RPC destas páginas; `undefined` quando o nome não é daqui. */
export function consoleCommsRpc(name: string, payload: Record<string, unknown>, fixture: string): unknown {
  switch (name) {
    case 'get_my_inbox':
      if (payload.p_workspace_kind === 'internal') return internalInbox();
      if (payload.p_workspace_kind === 'organization' && fixture === 'organization') return organizationInbox();
      return undefined;
    case 'mark_inbox_message_read':
    case 'mark_all_inbox_messages_read':
      return null;
    case 'list_notification_campaigns':
      return notificationCampaigns();
    case 'get_notification_delivery_readiness':
      return notificationReadiness();
    case 'internal_list_orgs_comunicados':
      return orgsComunicados();
    case 'internal_comunicados_org':
      return comunicadosOrg(String(payload.p_organization_id ?? ''));
    default:
      return undefined;
  }
}
