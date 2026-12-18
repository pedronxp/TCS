import { AI_ENABLED, WHATSAPP_ENABLED } from '@/config/modules';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import type { InternalPermission } from '@/types/internal';

export interface NavigationItem {
  to: string;
  label: string;
  /** Ícone TCS Symbols (traço 1,75; ativo 1,9 com preenchimento suave). */
  icon: IconComponent;
  permission: InternalPermission;
  /** Só aparece no menu lateral com a cobrança ligada; a rota e a paleta ⌘K continuam. */
  billingOnly?: boolean;
  /** Fora do menu lateral (a prancha tem menos itens); a rota continua na paleta ⌘K e no título. */
  paletteOnly?: boolean;
}

export interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

// Estrutura V4 (dez/2026, docs/design-system/00-fonte-de-verdade.md §6b): 5 grupos —
// um sem título (Visão geral, Clientes, Usuários, Vínculos, Suporte, Protocolos, Mapa) mais
// Negócio, Comunicação, Produto e Administração. Todas as rotas continuam
// acessíveis, cada uma com a sua permissão. `billingOnly` tira o item do menu enquanto a
// cobrança estiver desligada (volta sozinho ao religar); a paleta ⌘K o mantém.
export const OWNER_NAVIGATION: NavigationGroup[] = [
  {
    label: '',
    items: [
      { to: '/app', label: 'Visão geral', icon: Sym.home, permission: 'dashboard.executive.read' },
      { to: '/app/clientes', label: 'Clientes', icon: Sym.building, permission: 'customer.read' },
      { to: '/app/usuarios', label: 'Usuários', icon: Sym.person, permission: 'customer.read' },
      { to: '/app/vinculos', label: 'Vínculos', icon: Sym.person_badge, permission: 'customer.read' },
      { to: '/app/suporte', label: 'Suporte', icon: Sym.help, permission: 'support.read' },
      { to: '/app/protocolos', label: 'Protocolos', icon: Sym.doc_check, permission: 'protocol.read' },
      { to: '/app/mapa', label: 'Mapa', icon: Sym.map, permission: 'dashboard.executive.read' },
    ],
  },
  {
    label: 'Negócio',
    items: [
      { to: '/app/negocio/indicadores', label: 'Indicadores', icon: Sym.chart, permission: 'commercial.read' },
      { to: '/app/planos', label: 'Planos', icon: Sym.layers, permission: 'commercial.read' },
      { to: '/app/assinaturas', label: 'Assinaturas', icon: Sym.card, permission: 'commercial.read' },
      { to: '/app/analytics', label: 'Analytics', icon: Sym.chart, permission: 'commercial.read' },
      { to: '/app/faturas', label: 'Faturas', icon: Sym.doc, permission: 'commercial.read', billingOnly: true },
    ],
  },
  {
    label: 'Comunicação',
    items: [
      { to: '/app/mensagens', label: 'Mensagens', icon: Sym.chat, permission: 'console.read' },
      { to: '/app/avisos', label: 'Avisos push', icon: Sym.bell, permission: 'technical.write' },
      { to: '/app/comunicacoes', label: 'Comunicados', icon: Sym.send, permission: 'communication.manage' },
      { to: '/app/whatsapp', label: 'WhatsApp e IA', icon: Sym.bolt, permission: 'whatsapp.read' },
      { to: '/app/ia', label: 'IA e automação', icon: Sym.sliders, permission: 'ia.read', paletteOnly: true },
    ],
  },
  {
    label: 'Produto',
    items: [
      { to: '/app/desenvolvimento/formularios', label: 'Formulários', icon: Sym.checklist, permission: 'technical.read' },
      { to: '/app/modelos-de-documento', label: 'Modelos de documento', icon: Sym.doc, permission: 'technical.read' },
      { to: '/app/modelos-de-termos', label: 'Modelos de termos', icon: Sym.signature, permission: 'technical.write' },
      { to: '/app/desenvolvimento/regras-risco', label: 'Regras de risco', icon: Sym.warn, permission: 'technical.read' },
      { to: '/app/desenvolvimento/versoes', label: 'Versões e builds', icon: Sym.layers, permission: 'technical.read' },
      { to: '/app/desenvolvimento/sincronizacao', label: 'Saúde técnica', icon: Sym.gauge, permission: 'technical.read' },
      { to: '/app/desenvolvimento/builds', label: 'Builds', icon: Sym.terminal, permission: 'build.request', paletteOnly: true },
      { to: '/app/desenvolvimento/armazenamento', label: 'Armazenamento', icon: Sym.archive, permission: 'technical.read' },
      { to: '/app/desenvolvimento/logs', label: 'Logs e erros', icon: Sym.terminal, permission: 'technical.read' },
    ],
  },
  {
    label: 'Administração',
    items: [
      { to: '/app/staff', label: 'Pessoas e acessos', icon: Sym.person2, permission: 'staff.read' },
      { to: '/app/tokens', label: 'Tokens de convite', icon: Sym.key, permission: 'token.manage' },
      { to: '/app/sessoes', label: 'Sessões e dispositivos', icon: Sym.lock, permission: 'session.read' },
      { to: '/app/dispositivo', label: 'Dispositivos', icon: Sym.phone, permission: 'session.read' },
      { to: '/app/auditoria', label: 'Auditoria', icon: Sym.shield_check, permission: 'audit.read' },
      { to: '/app/lixeira', label: 'Lixeira', icon: Sym.trash, permission: 'protocol.read' },
    ],
  },
];

export const DEVELOPER_NAVIGATION: NavigationGroup[] = [
  {
    label: '',
    items: [
      { to: '/app', label: 'Saúde técnica', icon: Sym.gauge, permission: 'dashboard.technical.read' },
      { to: '/app/clientes', label: 'Clientes', icon: Sym.building, permission: 'customer.read' },
      { to: '/app/usuarios', label: 'Usuários', icon: Sym.person, permission: 'customer.read' },
      { to: '/app/vinculos', label: 'Vínculos', icon: Sym.person_badge, permission: 'customer.read' },
      { to: '/app/suporte', label: 'Suporte', icon: Sym.help, permission: 'support.read' },
      { to: '/app/protocolos', label: 'Protocolos', icon: Sym.doc_check, permission: 'protocol.read' },
    ],
  },
  {
    label: 'Comunicação',
    items: [
      { to: '/app/mensagens', label: 'Mensagens', icon: Sym.chat, permission: 'console.read' },
      { to: '/app/avisos', label: 'Avisos push', icon: Sym.bell, permission: 'technical.write' },
      { to: '/app/comunicacoes', label: 'Comunicados', icon: Sym.send, permission: 'communication.manage' },
      { to: '/app/whatsapp', label: 'WhatsApp', icon: Sym.bolt, permission: 'whatsapp.read' },
      { to: '/app/ia', label: 'IA e automação', icon: Sym.sliders, permission: 'ia.read' },
    ],
  },
  {
    label: 'Produto',
    items: [
      { to: '/app/desenvolvimento/formularios', label: 'Formulários', icon: Sym.checklist, permission: 'technical.read' },
      { to: '/app/modelos-de-documento', label: 'Modelos de documento', icon: Sym.doc, permission: 'technical.read' },
      { to: '/app/modelos-de-termos', label: 'Modelos de termos', icon: Sym.signature, permission: 'technical.write' },
      { to: '/app/desenvolvimento/regras-risco', label: 'Regras de risco', icon: Sym.warn, permission: 'technical.read' },
      { to: '/app/desenvolvimento/versoes', label: 'Versões', icon: Sym.layers, permission: 'technical.read' },
      { to: '/app/desenvolvimento/builds', label: 'Builds', icon: Sym.terminal, permission: 'build.request' },
      { to: '/app/desenvolvimento/sincronizacao', label: 'Sincronização', icon: Sym.sync, permission: 'technical.read' },
      { to: '/app/desenvolvimento/armazenamento', label: 'Armazenamento', icon: Sym.archive, permission: 'technical.read' },
      { to: '/app/desenvolvimento/logs', label: 'Logs e erros', icon: Sym.terminal, permission: 'technical.read' },
    ],
  },
  {
    label: 'Administração',
    items: [
      { to: '/app/tokens', label: 'Tokens de convite', icon: Sym.key, permission: 'token.manage' },
      { to: '/app/sessoes', label: 'Sessões e dispositivos', icon: Sym.lock, permission: 'session.read' },
      { to: '/app/dispositivo', label: 'Dispositivos', icon: Sym.phone, permission: 'session.read' },
      { to: '/app/auditoria', label: 'Auditoria', icon: Sym.shield_check, permission: 'audit.read' },
    ],
  },
];

/** Rótulo do menu para a rota (prefixo mais longo); usado no título da aba. */
export function navigationLabelFor(pathname: string): string | undefined {
  const items = [...OWNER_NAVIGATION, ...DEVELOPER_NAVIGATION].flatMap((group) => group.items);
  return items
    .filter((item) => pathname === item.to || (item.to !== '/app' && pathname.startsWith(`${item.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]?.label;
}

export function resolveNavigation(
  role: 'owner' | 'developer',
  permissions: readonly InternalPermission[],
): NavigationGroup[] {
  const allowed = new Set(permissions);
  return (role === 'developer' ? DEVELOPER_NAVIGATION : OWNER_NAVIGATION)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => allowed.has(item.permission) && (WHATSAPP_ENABLED || !item.permission.startsWith('whatsapp.')) && (AI_ENABLED || !item.permission.startsWith('ia.'))),
    }))
    .filter((group) => group.items.length > 0);
}
