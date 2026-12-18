import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, UserRound, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { Sym } from '@/components/icons/TcsSymbols';
import { SidebarBrand, SidebarFrame, SidebarGroupLabel, SidebarItem, SidebarAccountButton, SidebarSearch, SidebarToggle } from '@/components/layout/SidebarKit';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import {
  getPortalNavigation,
  portalNavigationGroupLabels,
  portalNavigationGroupOrder,
  type PortalNavigationGroup,
  type PortalNavigationItem,
} from '@/config/portalNavigation';
import { portalHome, portalRestrictionMessage, portalSubscriptionPresentation } from '@/lib/portal';
import type { PortalAccessContext } from '@/types/portal';
import { useScrollTopOnNavigate } from '@/hooks/useScrollTopOnNavigate';
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed';
import { cn } from '@/lib/utils';
import { InboxBell, InboxUnreadCount } from '@/components/inbox/InboxBell';
import { ToolbarActionsOutlet, ToolbarProvider, useToolbarCrumbValue } from '@/components/layout/Toolbar';

const mobilePriorities = ['Início', 'Vistorias', 'Agenda', 'Documentos', 'Mapa'];
const roleLabels = {
  master: 'Master municipal',
  admin: 'Administração municipal',
  supervisor: 'Supervisão municipal',
  agent: 'Agente municipal',
} as const;

export function PortalShell() {
  const { access, signOut } = usePortalAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useSidebarCollapsed('tcs.portal.sidebar.collapsed');
  useScrollTopOnNavigate();
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ⌘K / Ctrl+K leva à busca da barra lateral (e a mostra, se estiver escondida).
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (!searchRef.current || searchRef.current.offsetParent === null) return;
        event.preventDefault();
        flushSync(() => setCollapsed(false));
        searchRef.current.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCollapsed]);

  if (!access) return null;
  const allNavigation = getPortalNavigation(access).filter((item) => access.billingActive || !item.billingOnly);
  const navigation = allNavigation.filter((item) => !item.userMenu);
  const profilePath = allNavigation.find((item) => item.userMenu)?.path ?? null;
  const prioritized = mobilePriorities
    .map((label) => navigation.find((item) => item.label === label))
    .filter((item): item is PortalNavigationItem => Boolean(item));
  const mobileNavigation = prioritized.length >= Math.min(3, navigation.length)
    ? prioritized.slice(0, 5)
    : navigation.slice(0, 5);
  const subscription = portalSubscriptionPresentation(access.subscriptionStatus, access.cancelAtPeriodEnd);
  const home = access.accountKind === 'organization' ? '/portal/municipal' : '/portal/individual';
  const audienceLabel = access.accountKind === 'organization' ? 'Portal municipal' : 'Portal individual';
  const identityDetail = getIdentityDetail(access);
  const workspaceTitle = access.accountKind === 'organization' ? access.organizationName ?? audienceLabel : access.displayName;
  const crumbs = getPortalBreadcrumbs(location.pathname, allNavigation, home);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
    } catch {
      setSignOutError('Não foi possível sair. Sua sessão continua aberta; tente novamente.');
      setSigningOut(false);
    }
  }

  const identity = (onNavigate?: () => void) => (
    <PortalIdentity
      name={access.displayName}
      detail={identityDetail}
      profilePath={profilePath}
      onNavigate={onNavigate}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      error={signOutError}
    />
  );

  return (
    <ToolbarProvider>
    <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <div className="portal-shell min-h-screen overflow-x-clip bg-background text-foreground">
      <a href="#portal-content" className="sr-only z-[100] rounded-md bg-card px-4 py-2 shadow-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Pular para o conteúdo
      </a>
      <SidebarFrame
        id="portal-sidebar"
        label="Navegação do portal"
        className={cn(
          'fixed inset-y-0 left-0 z-50 hidden duration-200 motion-reduce:transition-none lg:flex',
          collapsed ? 'invisible -translate-x-full transition-[transform,visibility]' : 'transition-transform',
        )}
      >
        <PortalBrand title={workspaceTitle} audienceLabel={audienceLabel} />
        <PortalNavigation items={navigation} home={home} workspace={access.accountKind} billingActive={Boolean(access.billingActive)} searchRef={searchRef} shortcut />
        {identity()}
      </SidebarFrame>

        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 lg:hidden" />
          <DialogPrimitive.Content
            id="portal-mobile-menu"
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex h-full w-[min(88vw,304px)] flex-col bg-card text-foreground shadow-[0_24px_64px_rgba(0,0,0,0.24)] outline-none lg:hidden"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              closeButtonRef.current?.focus();
            }}
          >
            <DialogPrimitive.Title className="sr-only">Navegação do portal</DialogPrimitive.Title>
            <div className="flex items-center justify-between pr-3">
              <PortalBrand title={workspaceTitle} audienceLabel={audienceLabel} />
              <DialogPrimitive.Close asChild>
                <Button ref={closeButtonRef} variant="ghost" size="icon" aria-label="Fechar menu">
                  <X aria-hidden="true" />
                </Button>
              </DialogPrimitive.Close>
            </div>
            <PortalNavigation items={navigation} home={home} workspace={access.accountKind} billingActive={Boolean(access.billingActive)} onNavigate={() => setMobileOpen(false)} />
            {identity(() => setMobileOpen(false))}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>

      <div className={cn('transition-[padding] duration-200 motion-reduce:transition-none', !collapsed && 'lg:pl-[248px]')}>
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b-[0.5px] border-bar-line bg-bar px-4 backdrop-blur-xl backdrop-saturate-[1.8] sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <DialogPrimitive.Trigger asChild>
              <Button variant="ghost" size="icon" className="-ml-2 shrink-0 lg:hidden" aria-label="Abrir menu">
                <Menu aria-hidden="true" />
              </Button>
            </DialogPrimitive.Trigger>
            <SidebarToggle collapsed={collapsed} onCollapsedChange={setCollapsed} controls="portal-sidebar" />
            <PortalBreadcrumbs crumbs={crumbs} />
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            {access.billingActive && <Badge variant={subscription.tone} className="hidden text-foreground sm:inline-flex">{subscription.label}</Badge>}
            <ToolbarActionsOutlet />
            <InboxBell workspace={access.accountKind} />
          </div>
        </header>

        {!access.creationAllowed && (
          <div className="border-b border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground sm:px-6 lg:px-8" role="status">
            <span className="font-semibold">Ações de criação indisponíveis. </span>
            {portalRestrictionMessage(access.restrictionCause)}{' '}
            <Link
              to={blockageDestination(access)}
              className="font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {blockageActionLabel(access)}
            </Link>
          </div>
        )}

        <main id="portal-content" tabIndex={-1} className={cn('scroll-mt-[52px]', /\/(mensagens|mapa|agenda)$/.test(location.pathname.replace(/\/+$/, '')) ? 'pb-20 lg:pb-0' : 'mx-auto max-w-[1440px] px-4 pb-24 pt-5 sm:px-8 sm:pt-7 lg:pb-10')}>
          <Outlet />
        </main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid border-t-[0.5px] border-bar-line bg-bar backdrop-blur-xl px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileNavigation.length}, minmax(0, 1fr))` }}
        aria-label="Navegação principal móvel"
      >
        {mobileNavigation.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === home}
            className={({ isActive }) => cn(
              'flex min-h-14 flex-col items-center justify-center gap-1 rounded-md px-1 text-[10px] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isActive && 'text-primary',
            )}
          >
            {({ isActive }) => (
              <>
                <item.icon active={isActive} className="!size-[22px]" aria-hidden="true" />
                <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      </div>
    </DialogPrimitive.Root>
    </ToolbarProvider>
  );
}

interface PortalCrumb { label: string; to?: string }

const detailLabels: Record<string, string> = { equipe: 'Pessoa', vistorias: 'Vistoria' };

/** Migalhas da barra de ferramentas: seção da barra lateral › página (› detalhe). */
function getPortalBreadcrumbs(pathname: string, items: PortalNavigationItem[], home: string): PortalCrumb[] {
  const path = pathname.replace(/\/+$/, '') || '/';
  const extras: Record<string, [PortalNavigationGroup, string]> = { assinatura: ['account', 'Assinatura'], perfil: ['account', 'Perfil'] };
  const match = items
    .filter((item) => item.path !== home && (path === item.path || path.startsWith(`${item.path}/`)))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const slug = path.slice(home.length + 1).split('/')[0];
  const base = match ? { group: match.group, label: match.label, path: match.path } : extras[slug] ? { group: extras[slug][0], label: extras[slug][1], path: `${home}/${slug}` } : null;
  if (!base) return [{ label: 'Início' }];
  const crumbs: PortalCrumb[] = [];
  const section = portalNavigationGroupLabels[base.group];
  if (section && section !== base.label) crumbs.push({ label: section });
  const deeper = path !== base.path;
  crumbs.push({ label: base.label, to: deeper ? base.path : undefined });
  if (deeper) crumbs.push({ label: detailLabels[slug] ?? 'Detalhe' });
  return crumbs;
}

function PortalBreadcrumbs({ crumbs: routeCrumbs }: { crumbs: PortalCrumb[] }) {
  // G1: nos detalhes, a página informa o nome do item (useToolbarCrumb) e ele substitui "Detalhe".
  const itemName = useToolbarCrumbValue();
  const crumbs = itemName && routeCrumbs.length > 1 && routeCrumbs[routeCrumbs.length - 2].to
    ? [...routeCrumbs.slice(0, -1), { label: itemName }]
    : routeCrumbs;
  return (
    <nav aria-label="Caminho" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              {index > 0 && <li aria-hidden="true" className="shrink-0 text-muted-foreground/80 max-sm:hidden"><Sym.chev_r className="!size-[13px]" strokeWidth={2} /></li>}
              <li className={cn('min-w-0 truncate', last ? 'font-semibold text-foreground' : 'text-muted-foreground', !last && 'max-sm:hidden')} aria-current={last ? 'page' : undefined}>
                {crumb.to
                  ? <Link to={crumb.to} className="rounded text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{crumb.label}</Link>
                  : crumb.label}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

function PortalBrand({ title, audienceLabel }: { title: string; audienceLabel: string }) {
  return <SidebarBrand title={title} subtitle={audienceLabel} label={`TCS ${audienceLabel}`} />;
}

function PortalNavigation({ items, home, workspace, billingActive, onNavigate, searchRef, shortcut = false }: { items: PortalNavigationItem[]; home: string; workspace: PortalAccessContext['accountKind']; billingActive: boolean; onNavigate?: () => void; searchRef?: RefObject<HTMLInputElement>; shortcut?: boolean }) {
  const [query, setQuery] = useState('');
  const normalizedQuery = normalizeNavigationQuery(query);
  const groups = useMemo(() => portalNavigationGroupOrder
    .map((group: PortalNavigationGroup) => ({
      group,
      items: items.filter((item) => (billingActive || !item.billingOnly) && item.group === group && normalizeNavigationQuery(item.label).includes(normalizedQuery)),
    }))
    .filter(({ items: groupItems }) => groupItems.length > 0), [items, normalizedQuery, billingActive]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SidebarSearch ref={searchRef} value={query} onChange={setQuery} label="Buscar no menu" shortcut={shortcut} />
      <nav className="sidebar-scroll flex-1 overflow-y-auto px-2.5 pb-3" aria-label="Módulos do portal">
        {groups.length === 0 && (
          <p className="mt-2 rounded-md border border-dashed border-border px-3 py-4 text-xs leading-5 text-muted-foreground">
            Nenhum módulo corresponde à busca.
          </p>
        )}
        {groups.map(({ group, items: groupItems }) => (
          <div key={group}>
            {portalNavigationGroupLabels[group] ? <SidebarGroupLabel>{portalNavigationGroupLabels[group]}</SidebarGroupLabel> : <div className="h-1" />}
            <div>
              {groupItems.map((item) => (
                <SidebarItem
                  key={item.path}
                  to={item.path}
                  label={item.label}
                  icon={item.icon}
                  end={item.path === home}
                  onNavigate={onNavigate}
                  trailing={item.path.endsWith('/mensagens') ? <InboxUnreadCount workspace={workspace} /> : undefined}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}

function normalizeNavigationQuery(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}

function PortalIdentity({
  name,
  detail,
  profilePath,
  onNavigate,
  onSignOut,
  signingOut,
  error,
}: {
  name: string;
  detail: string;
  profilePath: string | null;
  onNavigate?: () => void;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  error: string | null;
}) {
  return (
    <div className="border-t-[0.5px] border-hairline px-2 py-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarAccountButton name={name} detail={detail} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" collisionPadding={8} className="w-56 max-w-[calc(100vw-16px)]">
          {profilePath && (
            <DropdownMenuItem asChild>
              <Link to={profilePath} onClick={onNavigate}>
                <UserRound aria-hidden="true" />
                Meu perfil
              </Link>
            </DropdownMenuItem>
          )}
          {profilePath && <DropdownMenuSeparator />}
          <DropdownMenuItem disabled={signingOut} onSelect={() => void onSignOut()}>
            <LogOut aria-hidden="true" />
            {signingOut ? 'Saindo…' : 'Sair'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <p className="mx-1 mt-1.5 rounded-md bg-destructive-soft p-2 text-xs text-destructive-ink" role="alert">{error}</p>}
    </div>
  );
}

function getIdentityDetail(access: PortalAccessContext) {
  if (access.accountKind === 'organization' && access.role) {
    const role = roleLabels[access.role];
    return access.organizationName ? `${role} · ${access.organizationName}` : role;
  }
  return access.planName ? `Uso individual · ${access.planName}` : 'Uso individual';
}

function blockageDestination(access: PortalAccessContext) {
  const root = portalHome(access.accountKind);
  const causes = ['subscription_past_due', 'subscription_inactive', 'plan_feature'];
  if (access.permissions.includes('billing.read') && (causes.includes(access.restrictionCause ?? '') || access.subscriptionStatus === 'none')) {
    return `${root}/assinatura`;
  }
  return root;
}

function blockageActionLabel(access: PortalAccessContext) {
  const root = portalHome(access.accountKind);
  const causes = ['subscription_past_due', 'subscription_inactive', 'plan_feature'];
  if (access.permissions.includes('billing.read') && (causes.includes(access.restrictionCause ?? '') || access.subscriptionStatus === 'none')) {
    return `Ver assinatura em ${root}/assinatura`;
  }
  return 'Voltar para o início';
}
