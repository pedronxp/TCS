import { AI_ENABLED, WHATSAPP_ENABLED } from '@/config/modules';
import {
  Activity,
  Boxes,
  Building2,
  ClipboardList,
  Code2,
  CreditCard,
  FileCode2,
  Gauge,
  GitBranch,
  Hash,
  Headphones,
  History,
  Megaphone,
  Mail,
  MessageCircleMore,
  Receipt,
  Signature,
  Shield,
  Smartphone,
  KeyRound,
  Link2,
  BellRing,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { InternalPermission } from '@/types/internal';

export interface NavigationItem {
  to: string;
  label: string;
  icon: typeof Gauge;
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
// um sem título (Visão geral, Clientes, Vínculos, Suporte, Protocolos) mais
// Negócio, Comunicação, Produto e Administração. Todas as rotas continuam
// acessíveis, cada uma com a sua permissão. `billingOnly` tira o item do menu enquanto a
// cobrança estiver desligada (volta sozinho ao religar); a paleta ⌘K o mantém.
export const OWNER_NAVIGATION: NavigationGroup[] = [
  {
    label: '',
    items: [
      { to: '/app', label: 'Visão geral', icon: Gauge, permission: 'dashboard.executive.read' },
      { to: '/app/clientes', label: 'Clientes', icon: Building2, permission: 'customer.read' },
      { to: '/app/vinculos', label: 'Vínculos', icon: Link2, permission: 'customer.read' },
      { to: '/app/suporte', label: 'Suporte', icon: Headphones, permission: 'support.read' },
      { to: '/app/protocolos', label: 'Protocolos', icon: Hash, permission: 'protocol.read' },
    ],
  },
  {
    label: 'Negócio',
    items: [
      { to: '/app/negocio/indicadores', label: 'Indicadores', icon: TrendingUp, permission: 'commercial.read' },
      { to: '/app/planos', label: 'Planos', icon: CreditCard, permission: 'commercial.read' },
      { to: '/app/assinaturas', label: 'Assinaturas', icon: ClipboardList, permission: 'commercial.read' },
      { to: '/app/analytics', label: 'Analytics', icon: TrendingUp, permission: 'commercial.read', paletteOnly: true },
      { to: '/app/faturas', label: 'Faturas', icon: Receipt, permission: 'commercial.read', billingOnly: true },
    ],
  },
  {
    label: 'Comunicação',
    items: [
      { to: '/app/mensagens', label: 'Mensagens', icon: Mail, permission: 'console.read' },
      { to: '/app/avisos', label: 'Avisos push', icon: BellRing, permission: 'technical.write' },
      { to: '/app/comunicacoes', label: 'Comunicados', icon: Megaphone, permission: 'communication.manage' },
      { to: '/app/whatsapp', label: 'WhatsApp e IA', icon: MessageCircleMore, permission: 'whatsapp.read' },
      { to: '/app/ia', label: 'IA e automação', icon: Sparkles, permission: 'ia.read', paletteOnly: true },
    ],
  },
  {
    label: 'Produto',
    items: [
      { to: '/app/desenvolvimento/formularios', label: 'Formulários', icon: FileCode2, permission: 'technical.read' },
      { to: '/app/modelos-de-termos', label: 'Modelos de termos', icon: Signature, permission: 'technical.write' },
      { to: '/app/desenvolvimento/regras-risco', label: 'Regras de risco', icon: Shield, permission: 'technical.read' },
      { to: '/app/desenvolvimento/versoes', label: 'Versões e builds', icon: GitBranch, permission: 'technical.read' },
      { to: '/app/desenvolvimento/sincronizacao', label: 'Saúde técnica', icon: Activity, permission: 'technical.read' },
      { to: '/app/desenvolvimento/builds', label: 'Builds', icon: Boxes, permission: 'build.request', paletteOnly: true },
      { to: '/app/desenvolvimento/armazenamento', label: 'Armazenamento', icon: Boxes, permission: 'technical.read', paletteOnly: true },
      { to: '/app/desenvolvimento/logs', label: 'Logs e erros', icon: Code2, permission: 'technical.read', paletteOnly: true },
    ],
  },
  {
    label: 'Administração',
    items: [
      { to: '/app/staff', label: 'Pessoas e acessos', icon: Users, permission: 'staff.read' },
      { to: '/app/tokens', label: 'Tokens de convite', icon: KeyRound, permission: 'token.manage' },
      { to: '/app/sessoes', label: 'Sessões e dispositivos', icon: Smartphone, permission: 'session.read' },
      { to: '/app/dispositivo', label: 'Dispositivos', icon: Smartphone, permission: 'session.read', paletteOnly: true },
      { to: '/app/auditoria', label: 'Auditoria', icon: History, permission: 'audit.read' },
    ],
  },
];

export const DEVELOPER_NAVIGATION: NavigationGroup[] = [
  {
    label: '',
    items: [
      { to: '/app', label: 'Saúde técnica', icon: Gauge, permission: 'dashboard.technical.read' },
      { to: '/app/clientes', label: 'Clientes', icon: Building2, permission: 'customer.read' },
      { to: '/app/vinculos', label: 'Vínculos', icon: Link2, permission: 'customer.read' },
      { to: '/app/suporte', label: 'Suporte', icon: Headphones, permission: 'support.read' },
      { to: '/app/protocolos', label: 'Protocolos', icon: Hash, permission: 'protocol.read' },
    ],
  },
  {
    label: 'Comunicação',
    items: [
      { to: '/app/mensagens', label: 'Mensagens', icon: Mail, permission: 'console.read' },
      { to: '/app/avisos', label: 'Avisos push', icon: BellRing, permission: 'technical.write' },
      { to: '/app/comunicacoes', label: 'Comunicados', icon: Megaphone, permission: 'communication.manage' },
      { to: '/app/whatsapp', label: 'WhatsApp', icon: MessageCircleMore, permission: 'whatsapp.read' },
      { to: '/app/ia', label: 'IA e automação', icon: Sparkles, permission: 'ia.read' },
    ],
  },
  {
    label: 'Produto',
    items: [
      { to: '/app/desenvolvimento/formularios', label: 'Formulários', icon: FileCode2, permission: 'technical.read' },
      { to: '/app/modelos-de-termos', label: 'Modelos de termos', icon: Signature, permission: 'technical.write' },
      { to: '/app/desenvolvimento/regras-risco', label: 'Regras de risco', icon: Shield, permission: 'technical.read' },
      { to: '/app/desenvolvimento/versoes', label: 'Versões', icon: GitBranch, permission: 'technical.read' },
      { to: '/app/desenvolvimento/builds', label: 'Builds', icon: Boxes, permission: 'build.request' },
      { to: '/app/desenvolvimento/sincronizacao', label: 'Sincronização', icon: Activity, permission: 'technical.read' },
      { to: '/app/desenvolvimento/armazenamento', label: 'Armazenamento', icon: Boxes, permission: 'technical.read' },
      { to: '/app/desenvolvimento/logs', label: 'Logs e erros', icon: Code2, permission: 'technical.read' },
    ],
  },
  {
    label: 'Administração',
    items: [
      { to: '/app/tokens', label: 'Tokens de convite', icon: KeyRound, permission: 'token.manage' },
      { to: '/app/sessoes', label: 'Sessões e dispositivos', icon: Smartphone, permission: 'session.read' },
      { to: '/app/dispositivo', label: 'Dispositivos', icon: Smartphone, permission: 'session.read' },
      { to: '/app/auditoria', label: 'Auditoria', icon: History, permission: 'audit.read' },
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
