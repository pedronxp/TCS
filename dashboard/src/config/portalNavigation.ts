import { WHATSAPP_ENABLED } from '@/config/modules';
import {
  CalendarDays,
  ChartNoAxesCombined,
  CircleUserRound,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileText,
  Gauge,
  Headphones,
  Map,
  Mail,
  MessageCircleMore,
  Megaphone,
  Settings,
  UserRoundPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { PortalAccessContext, PortalPermission } from '@/types/portal';
import { portalHome } from '@/lib/portal';

export type PortalNavigationGroup = 'overview' | 'work' | 'documents' | 'team' | 'communication' | 'account';

export interface PortalNavigationItem {
  label: string;
  shortLabel?: string;
  path: string;
  icon: LucideIcon;
  permission: PortalPermission;
  group: PortalNavigationGroup;
  /** Fora do menu lateral (cobrança desativada), mas a rota continua acessível. */
  hidden?: boolean;
}

export const portalNavigationGroupLabels: Record<PortalNavigationGroup, string> = {
  overview: '',
  work: 'Operação',
  documents: 'Documentos',
  team: 'Equipe',
  communication: 'Comunicação',
  account: 'Conta',
};

export const portalNavigationGroupOrder: PortalNavigationGroup[] = ['overview', 'work', 'documents', 'team', 'communication', 'account'];

const modules = [
  ['Vistorias', 'vistorias', ClipboardCheck, 'inspection.read', 'work'],
  ['Mapa', 'mapa', Map, 'map.read', 'work'],
  ['Agenda', 'agenda', CalendarDays, 'appointment.read', 'work'],
  ['Documentos', 'documentos', FileText, 'document.read', 'documents'],
  ['Ciências', 'ciencias', FileCheck2, 'document.read', 'documents'],
  ['Relatórios', 'relatorios', ChartNoAxesCombined, 'report.read', 'documents'],
  ['Comunicados', 'comunicados', Megaphone, 'communication.read', 'communication'],
  ['WhatsApp', 'whatsapp', MessageCircleMore, 'whatsapp.read', 'communication'],
  ['Equipe', 'equipe', Users, 'team.read', 'team'],
  ['Convites', 'convites', UserRoundPlus, 'invite.agent', 'team'],
  ['Consumo', 'consumo', Gauge, 'usage.read', 'account'],
  ['Assinatura', 'assinatura', CreditCard, 'billing.read', 'account'],
  ['Configurações', 'configuracoes', Settings, 'settings.read', 'account'],
  ['Suporte', 'suporte', Headphones, 'support.read', 'account'],
  ['Mensagens', 'mensagens', Mail, 'profile.read', 'communication'],
  ['Perfil', 'perfil', CircleUserRound, 'profile.read', 'account'],
] as const satisfies ReadonlyArray<readonly [string, string, LucideIcon, PortalPermission, PortalNavigationGroup]>;

export function getPortalNavigation(access: PortalAccessContext): PortalNavigationItem[] {
  const root = portalHome(access.accountKind);
  const allowed = new Set(access.permissions);
  return [
    {
      label: 'Visão geral',
      shortLabel: 'Início',
      path: root,
      icon: Gauge,
      permission: 'dashboard.read',
      group: 'overview',
    },
    ...modules
      .filter(([, , , permission]) => allowed.has(permission) && (WHATSAPP_ENABLED || permission !== 'whatsapp.read'))
      .map(([label, path, icon, permission, group]) => ({
        label,
        path: `${root}/${path}`,
        icon,
        permission,
        group,
        ...(path === 'assinatura' ? { hidden: true } : {}),
      })),
  ];
}
