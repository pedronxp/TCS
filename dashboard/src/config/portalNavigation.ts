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
  House,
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
  /** Só no menu com a cobrança ligada; a rota continua acessível. */
  billingOnly?: boolean;
  /** Fora da lista da barra lateral: abre pelo cartão da pessoa no rodapé. */
  userMenu?: boolean;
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
  ['Equipe', 'equipe', Users, 'team.read', 'team'],
  ['Convites', 'convites', UserRoundPlus, 'invite.agent', 'team'],
  ['Mensagens', 'mensagens', Mail, 'profile.read', 'communication'],
  ['Comunicados', 'comunicados', Megaphone, 'communication.read', 'communication'],
  ['WhatsApp', 'whatsapp', MessageCircleMore, 'whatsapp.read', 'communication'],
  ['Consumo', 'consumo', Gauge, 'usage.read', 'account'],
  ['Suporte', 'suporte', Headphones, 'support.read', 'account'],
  ['Configurações', 'configuracoes', Settings, 'settings.read', 'account'],
  ['Assinatura', 'assinatura', CreditCard, 'billing.read', 'account'],
  ['Perfil', 'perfil', CircleUserRound, 'profile.read', 'account'],
] as const satisfies ReadonlyArray<readonly [string, string, LucideIcon, PortalPermission, PortalNavigationGroup]>;

export function getPortalNavigation(access: PortalAccessContext): PortalNavigationItem[] {
  const root = portalHome(access.accountKind);
  const allowed = new Set(access.permissions);
  return [
    {
      label: 'Início',
      path: root,
      icon: House,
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
        ...(path === 'assinatura' ? { billingOnly: true } : {}),
        ...(path === 'perfil' ? { userMenu: true } : {}),
      })),
  ];
}
