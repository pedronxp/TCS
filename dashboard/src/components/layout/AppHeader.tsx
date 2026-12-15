import { useState } from 'react';
import { Download, KeyRound, LogOut, Menu, Moon, Palette, Pencil, Plus, Rows3, Search, Sun } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { useAuth } from '@/contexts/AuthContext';
import { ChangePasswordDialog } from '@/components/account/ChangePasswordDialog';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import type { Theme } from '@/hooks/useTheme';
import { ptBrLabel } from '@/lib/ptBrLabels';
import { useBillingActive } from '@/hooks/useBillingActive';
import { navigationLabelFor } from '@/config/navigation';
import { InboxBell } from '@/components/inbox/InboxBell';

type AppHeaderProps = {
  onOpenMobile: () => void;
  density: 'comfortable' | 'compact';
  onDensityChange: (density: 'comfortable' | 'compact') => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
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

const SHOWS_NEW_CUSTOMER = ['/app', '/app/vinculos', '/app/suporte', '/app/protocolos', '/app/negocio', '/app/planos', '/app/analytics'];

function resolvePageContext(pathname: string, role: 'owner' | 'developer' | undefined): PageContext {
  if (pathname === '/app' || pathname === '/app/') {
    return role === 'developer'
      ? { eyebrow: '', title: 'Saúde técnica' }
      : { eyebrow: '', title: 'Visão geral' };
  }

  if (/^\/app\/clientes\/organizacoes\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes / Organização', title: 'Visão da organização' };
  }

  if (/^\/app\/clientes\/contas\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes / Conta individual', title: 'Visão da pessoa' };
  }

  if (/^\/app\/clientes\/[^/]+(?:\/|$)/.test(pathname)) {
    return { eyebrow: 'Clientes / Redirecionamento', title: 'Abrindo registro' };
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

export function AppHeader({ onOpenMobile, density, onDensityChange, theme, onThemeChange, onOpenPalette }: AppHeaderProps) {
  const { pathname } = useLocation();
  const billingActive = useBillingActive();
  const { profile, can, signOut } = useAuth();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const customerDetailKind = pathname.match(/^\/app\/clientes\/(organizacoes|contas)\/[^/]+(?:\/|$)/)?.[1];
  const isCustomerDetail = Boolean(customerDetailKind);
  const customerEditLabel = customerDetailKind === 'contas' ? 'Editar pessoa' : 'Editar organização';
  const pageContext = resolvePageContext(
    pathname,
    profile?.role === 'owner' || profile?.role === 'developer' ? profile.role : undefined,
  );
  const initials = profile?.displayName
    ?.split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'TC';
  return (
    <header className="sticky top-0 z-30 h-[52px] border-b border-border bg-card/90 backdrop-blur-md">
      <div className="flex h-full items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onOpenMobile} aria-label="Abrir navegação">
          <Menu aria-hidden="true" />
        </Button>

        <div className="hidden w-[260px] shrink-0 xl:block">
          {pageContext.eyebrow && <p className="text-[11px] leading-3 text-muted-foreground">{pageContext.eyebrow}</p>}
          <p className="truncate text-sm font-semibold">{pageContext.title}</p>
        </div>

        <nav aria-label="Breadcrumb" className="sr-only">
          <span>Console</span>
          {pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean).map((part) => (
            <span key={part}> / {ptBrLabel(decodeURIComponent(part).replace(/-/g, ' '))}</span>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2.5">
          {onOpenPalette ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenPalette}
              className="hidden h-9 gap-2 px-3 sm:inline-flex"
              aria-label="Buscar páginas e ações"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden lg:inline">Buscar</span>
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-semibold text-muted-foreground lg:inline">
                Ctrl K
              </kbd>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9"
            onClick={() => onThemeChange(theme === 'light' ? 'dark' : 'light')}
            aria-label={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
            title={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
          >
            {theme === 'light' ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
          </Button>
          {profile && <InboxBell workspace="internal" />}
          {isCustomerDetail && can('customer.write') ? (
            <Button
              type="submit"
              form="customer-edit-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Pencil />
              {customerEditLabel}
            </Button>
          ) : pathname.startsWith('/app/auditoria') && can('audit.read') ? (
            <Button
              type="submit"
              form="audit-export-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Download />
              Exportar trilha
            </Button>
          ) : pathname.startsWith('/app/assinaturas') && can('commercial.write') && billingActive ? (
            <Button
              type="submit"
              form="subscription-create-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Plus />
              Nova assinatura
            </Button>
          ) : pathname.startsWith('/app/staff') && can('staff.manage') ? (
            <Button
              type="submit"
              form="staff-create-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Plus />
              Adicionar membro
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/versoes') && (can('configuration.prepare') || can('configuration.publish') || can('build.request')) ? (
            <>
              {(can('configuration.prepare') || can('configuration.publish')) && (
                <Button type="submit" form="versions-create-form" variant={can('build.request') ? 'outline' : 'default'} className="hidden h-9 px-4 sm:inline-flex">
                  <Plus />
                  Nova versão
                </Button>
              )}
              {can('build.request') && (
                <Button type="submit" form="build-request-form" className="hidden h-9 px-4 sm:inline-flex">
                  <Plus />
                  Solicitar build
                </Button>
              )}
            </>
          ) : pathname.startsWith('/app/desenvolvimento/builds') && can('build.request') ? (
            <Button
              type="submit"
              form="build-request-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Plus />
              Solicitar build
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/formularios') && (can('configuration.prepare') || can('configuration.publish')) ? (
            <Button
              type="submit"
              form="forms-create-form"
              className="hidden h-9 px-4 sm:inline-flex"
            >
              <Plus />
              Novo formulário
            </Button>
          ) : pathname.startsWith('/app/desenvolvimento/regras-risco') ? null
          : can('customer.write') && SHOWS_NEW_CUSTOMER.some((prefix) => (prefix === '/app' ? pathname === '/app' : pathname.startsWith(prefix))) ? (
            <Button asChild className="hidden h-9 px-4 sm:inline-flex">
              <Link to="/app/clientes?novo=municipal">
                <Plus />
                Novo cliente
              </Link>
            </Button>
          ) : null}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="grid h-10 w-10 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground"
                aria-label="Abrir menu do perfil"
              >
                {initials}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>
                <span className="block truncate">{profile?.displayName}</span>
                <span className="mt-1 block text-xs font-normal text-muted-foreground">{ptBrLabel(profile?.role)}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setChangePasswordOpen(true)}>
                <KeyRound />
                Alterar minha senha
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">Preferências</DropdownMenuLabel>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  {theme === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  Tema
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-48">
                  <DropdownMenuRadioGroup value={theme} onValueChange={(value) => onThemeChange(value as Theme)}>
                    <DropdownMenuRadioItem value="light">
                      <Sun className="mr-2 h-4 w-4" />
                      Claro
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="dark">
                      <Moon className="mr-2 h-4 w-4" />
                      Escuro
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setThemePickerOpen(true)}>
                    <Palette className="h-4 w-4 text-primary" />
                    Personalizar tema…
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Rows3 className="h-4 w-4" />
                  Densidade
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-44">
                  <DropdownMenuRadioGroup
                    value={density}
                    onValueChange={(value) => onDensityChange(value as 'comfortable' | 'compact')}
                  >
                    <DropdownMenuRadioItem value="comfortable">Confortável</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="compact">Compacta</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOut()}>
                <LogOut />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      <ThemePickerModal
        open={themePickerOpen}
        onOpenChange={setThemePickerOpen}
        currentTheme={theme}
        onSelectTheme={(selectedTheme) => {
          onThemeChange(selectedTheme);
        }}
      />
    </header>
  );
}
