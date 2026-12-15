import { WHATSAPP_ENABLED } from '@/config/modules';
import { Sym, type IconComponent } from '@/components/icons/TcsSymbols';
import type { PortalAccessContext, PortalPermission } from '@/types/portal';
import { portalHome } from '@/lib/portal';

export type PortalNavigationGroup = 'overview' | 'work' | 'documents' | 'team' | 'communication' | 'account';

export interface PortalNavigationItem {
  label: string;
  shortLabel?: string;
  path: string;
  icon: IconComponent;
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
  ['Vistorias', 'vistorias', Sym.clipboard, 'inspection.read', 'work'],
  ['Mapa', 'mapa', Sym.map, 'map.read', 'work'],
  ['Agenda', 'agenda', Sym.calendar, 'appointment.read', 'work'],
  ['Documentos', 'documentos', Sym.doc, 'document.read', 'documents'],
  ['Ciências', 'ciencias', Sym.signature, 'document.read', 'documents'],
  ['Relatórios', 'relatorios', Sym.chart, 'report.read', 'documents'],
  ['Equipe', 'equipe', Sym.person2, 'team.read', 'team'],
  ['Convites', 'convites', Sym.key, 'invite.agent', 'team'],
  ['Mensagens', 'mensagens', Sym.chat, 'profile.read', 'communication'],
  ['Comunicados', 'comunicados', Sym.bell, 'communication.read', 'communication'],
  ['WhatsApp', 'whatsapp', Sym.phone, 'whatsapp.read', 'communication'],
  ['Consumo', 'consumo', Sym.gauge, 'usage.read', 'account'],
  ['Suporte', 'suporte', Sym.help, 'support.read', 'account'],
  ['Configurações', 'configuracoes', Sym.gear, 'settings.read', 'account'],
  ['Assinatura', 'assinatura', Sym.card, 'billing.read', 'account'],
  ['Perfil', 'perfil', Sym.person, 'profile.read', 'account'],
] as const satisfies ReadonlyArray<readonly [string, string, IconComponent, PortalPermission, PortalNavigationGroup]>;

export function getPortalNavigation(access: PortalAccessContext): PortalNavigationItem[] {
  const root = portalHome(access.accountKind);
  const allowed = new Set(access.permissions);
  return [
    {
      label: 'Início',
      path: root,
      icon: Sym.home,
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
