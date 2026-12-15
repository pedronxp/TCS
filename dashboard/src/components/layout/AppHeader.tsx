import { Fragment } from 'react';
import { Download, Menu, Pencil, Plus } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { Sym } from '@/components/icons/TcsSymbols';
import { useAuth } from '@/contexts/AuthContext';
import type { Theme } from '@/hooks/useTheme';
import { useBillingActive } from '@/hooks/useBillingActive';
import { navigationLabelFor } from '@/config/navigation';
import { InboxBell } from '@/components/inbox/InboxBell';
import { ToolbarActionsOutlet, useToolbarCrumbValue } from './Toolbar';

type AppHeaderProps = {
  onOpenMobile: () => void;
  /** Tema e densidade passaram para a engrenagem do rodapé da barra lateral; mantidos por compatibilidade. */
  density?: 'comfortable' | 'compact';
  onDensityChange?: (density: 'comfortable' | 'compact') => void;
  theme?: Theme;
  onThemeChange?: (theme: Theme) => void;
  /** Abre a paleta global de comandos (Ctrl/⌘ K). Opcional para shells legados. */
  onOpenPalette?: () => void;
};

type PageContext = {
  eyebrow: string;
  title: string;
};

const STATIC_PAGE_CONTEXTS: ReadonlyArray<{ prefix: string; context: PageContext }> = [
  { prefix: '/app/desenvolvimento/versoes', context: { eyebrow: 'Produto', title: 'Versões e canais' } },
  { prefix: '/app/desenvolvimento/builds', context: { eyebrow: 'Produto', title: 'Builds e pipelines' } },
  { prefix: '/app/desenvolvimento/formularios', context: { eyebrow: 'Produto', title: 'Formulários e versões' } },
  { prefix: '/app/desenvolvimento/regras-risco', context: { eyebrow: 'Produto', title: 'Regras e simulação' } },
  { prefix: '/app/desenvolvimento/sincronizacao', context: { eyebrow: 'Produto', title: 'Sincronização' } },
  { prefix: '/app/desenvolvimento/armazenamento', context: { eyebrow: 'Produto', title: 'Armazenamento' } },
  { prefix: '/app/desenvolvimento/logs', context: { eyebrow: 'Produto', title: 'Logs e erros' } },
  { prefix: '/app/vinculos', context: { eyebrow: 'Clientes', title: 'Vínculos' } },
  { prefix: '/app/modelos-de-termos', context: { eyebrow: 'Produto', title: 'Modelos de termos' } },
  { prefix: '/app/referencia-ui', context: { eyebrow: 'Referência', title: 'Interface do produto' } },
  { prefix: '/app/planos', context: { eyebrow: 'Negócio', title: 'Planos e limites' } },
  { prefix: '/app/negocio/indicadores', context: { eyebrow: 'Negócio', title: 'Indicadores comerciais' } },
  { prefix: '/app/assinaturas', context: { eyebrow: 'Negócio', title: 'Assinaturas e ciclos' } },
  { prefix: '/app/faturas', context: { eyebrow: 'Negócio', title: 'Faturas e comprovantes' } },
  { prefix: '/app/analytics', context: { eyebrow: 'Negócio', title: 'Analytics do ecossistema' } },
  { prefix: '/app/whatsapp', context: { eyebrow: 'Comunicação', title: 'Bot WhatsApp' } },
  { prefix: '/app/ia', context: { eyebrow: 'Comunicação', title: 'IA e automação' } },
  { prefix: '/app/comunicacoes', context: { eyebrow: 'Comunicação', title: 'Comunicados e comunidades' } },
  { prefix: '/app/avisos', context: { eyebrow: 'Comunicação', title: 'Avisos e notificações' } },
  { prefix: '/app/mensagens', context: { eyebrow: 'Comunicação', title: 'Caixa de mensagens' } },
  { prefix: '/app/suporte', context: { eyebrow: '', title: 'Central de atendimento' } },
  { prefix: '/app/protocolos', context: { eyebrow: '', title: 'Registro de protocolos' } },
  { prefix: '/app/staff', context: { eyebrow: 'Administração', title: 'Equipe e permissões' } },
  { prefix: '/app/auditoria', context: { eyebrow: 'Administração', title: 'Auditoria e eventos' } },
  { prefix: '/app/tokens', context: { eyebrow: 'Administração', title: 'Tokens de convite' } },
  { prefix: '/app/sessoes', context: { eyebrow: 'Administração', title: 'Sessões e dispositivos' } },
  { prefix: '/app/dispositivo', context: { eyebrow: 'Administração', title: 'Inventário de dispositivos' } },
];

// "Novo cliente" só em Visão geral e Clientes (G2); as demais páginas põem a própria ação com <ToolbarActions>.
const SHOWS_NEW_CUSTOMER = ['/app', '/app/clientes'];

function resolvePageContext(pathname: string, role: 'owner' | 'developer' | undefined): PageContext {
  if (pathname === '/app' || pathname === '/app/') {
    return role === 'developer'
      ? { eyebrow: '', title: 'Saúde técnica' }
      : { eyebrow: '', title: 'Visão geral' };
  }

  if (/^\/app\/clientes\/organizacoes\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes', title: 'Visão da organização' };
  }

  if (/^\/app\/clientes\/contas\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes', title: 'Visão da pessoa' };
  }

  if (/^\/app\/clientes\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes', title: 'Abrindo registro' };
  }

  if (pathname === '/app/clientes' || pathname === '/app/clientes/') {
    return { eyebrow: 'Clientes', title: 'Carteira e implantação' };
  }

  const found = STATIC_PAGE_CONTEXTS.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.context;
  if (!found) return { eyebrow: 'TCS Console', title: 'Área interna' };
  // O nome no topo é o do menu e o da página (uma só fonte: config/navigation).
  const menuLabel = navigationLabelFor(pathname);
  return menuLabel ? { ...found, title: menuLabel } : found;
}

/** Migalha com link: só as seções que são páginas. */
const CRUMB_LINKS: Record<string, string> = { Clientes: '/app/clientes' };

// Barra superior V4 (web_kit.toolbar): 52 px translúcida, migalhas numa linha
// ("Clientes › Vínculos"), busca cinza que abre a paleta ⌘K, ações de 32 px e o sino
// em botão cinza com ponto vermelho. Tema, densidade, senha e sair ficam na engrenagem
// do rodapé da barra lateral.
export function AppHeader({ onOpenMobile, onOpenPalette }: AppHeaderProps) {
  const { pathname } = useLocation();
  const billingActive = useBillingActive();
  const { profile, can } = useAuth();
  const customerDetailKind = pathname.match(/^\/app\/clientes\/(organizacoes|contas)\/[^/]+(?:\/|$)/)?.[1];
  const isCustomerDetail = Boolean(customerDetailKind);
  const customerEditLabel = customerDetailKind === 'contas' ? 'Editar pessoa' : 'Editar organização';
  const pageContext = resolvePageContext(
    pathname,
    profile?.role === 'owner' || profile?.role === 'developer' ? profile.role : undefined,
  );
  const itemName = useToolbarCrumbValue();
  const crumbs = [...pageContext.eyebrow.split(' / ').filter(Boolean), itemName ?? pageContext.title];
  const shortcut = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  return (
    <header className="sticky top-0 z-30 h-[52px] border-b-[0.5px] border-bar-line bg-bar backdrop-blur-xl backdrop-saturate-[1.8]">
      <div className="flex h-full items-center gap-2.5 px-4 sm:px-6">
        <Button variant="ghost" size="icon" className="-ml-1 lg:hidden" onClick={onOpenMobile} aria-label="Abrir navegação">
          <Menu aria-hidden="true" />
        </Button>

        <nav aria-label="Caminho" className="flex min-w-0 flex-1 items-center gap-1.5">
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1;
            const href = !last ? CRUMB_LINKS[crumb] : undefined;
            return (
              <Fragment key={`${crumb}-${index}`}>
                {index > 0 && <Sym.chev_r className="!size-[13px] shrink-0 text-muted-foreground/80 max-sm:hidden" strokeWidth={2} aria-hidden="true" />}
                {last ? (
                  <span className="truncate text-sm font-semibold text-foreground" aria-current="page">{crumb}</span>
                ) : href ? (
                  <Link to={href} className="truncate rounded text-sm text-accent-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring max-sm:hidden">{crumb}</Link>
                ) : (
                  <span className="truncate text-sm text-muted-foreground max-sm:hidden">{crumb}</span>
                )}
              </Fragment>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2.5">
          {onOpenPalette ? (
            <button
              type="button"
              onClick={onOpenPalette}
              className="hidden h-[30px] w-[240px] items-center gap-1.5 rounded-[8px] bg-fill/[0.12] px-[9px] text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-fill/[0.16] focus-visible:ring-2 focus-visible:ring-ring xl:flex"
              aria-label="Buscar páginas e ações"
            >
              <Sym.search className="!size-[15px] shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Buscar clientes, protocolos e páginas</span>
              <kbd className="shrink-0 rounded-[4px] border-[0.5px] border-hairline px-1 font-mono text-[11px]">{shortcut}</kbd>
            </button>
          ) : null}
          {onOpenPalette ? (
            <Button variant="secondary" size="icon" className="xl:hidden" onClick={onOpenPalette} aria-label="Buscar páginas e ações">
              <Sym.search className="!size-[17px]" strokeWidth={2} aria-hidden="true" />
            </Button>
          ) : null}
          <ToolbarActionsOutlet />
          {isCustomerDetail && can('customer.write') ? (
            <Button
              type="submit"
              form="customer-edit-form"
              className="hidden sm:inline-flex"
            >
              <Pencil />
              {customerEditLabel}
            </Button>
          ) : pathname.startsWith('/app/auditoria') && can('audit.read') ? (
            <Button
              type="submit"
              form="audit-export-form"
              className="hidden sm:inline-flex"
            >
              <Download />
              Exportar trilha
            </Button>
          ) : pathname.startsWith('/app/assinaturas') && can('commercial.write') && billingActive ? (
            <Button
              type="submit"
              form="subscription-create-form"
              className="hidden sm:inline-flex"
            >
              <Plus />
              Nova assinatura
            </Button>
          ) : pathname.startsWith('/app/staff') && can('staff.manage') ? (
            <Button
              type="submit"
              form="staff-create-form"
              className="hidden sm:inline-flex"
            >
              <Plus />
              Adicionar membro
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/versoes') && (can('configuration.prepare') || can('configuration.publish') || can('build.request')) ? (
            <>
              {(can('configuration.prepare') || can('configuration.publish')) && (
                <Button type="submit" form="versions-create-form" variant={can('build.request') ? 'outline' : 'default'} className="hidden sm:inline-flex">
                  <Plus />
                  Nova versão
                </Button>
              )}
              {can('build.request') && (
                <Button type="submit" form="build-request-form" className="hidden sm:inline-flex">
                  <Plus />
                  Solicitar build
                </Button>
              )}
            </>
          ) : pathname.startsWith('/app/desenvolvimento/builds') && can('build.request') ? (
            <Button
              type="submit"
              form="build-request-form"
              className="hidden sm:inline-flex"
            >
              <Plus />
              Solicitar build
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/formularios') && (can('configuration.prepare') || can('configuration.publish')) ? (
            <Button
              type="submit"
              form="forms-create-form"
              className="hidden sm:inline-flex"
            >
              <Plus />
              Novo formulário
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/regras-risco') ? null
          : can('customer.write') && SHOWS_NEW_CUSTOMER.includes(pathname.replace(/\/+$/, '') || '/') ? (
            <Button asChild className="hidden sm:inline-flex">
              <Link to="/app/clientes?novo=municipal">
                <Plus />
                Novo cliente
              </Link>
            </Button>
          ) : null}
          {profile && <InboxBell workspace="internal" />}
        </div>
      </div>
    </header>
  );
}
