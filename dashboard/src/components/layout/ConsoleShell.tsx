import { useEffect, useState } from 'react';
import { useTheme } from '@/hooks/useTheme';
import { Outlet, useLocation } from 'react-router-dom';
import { AppHeader } from './AppHeader';
import { ToolbarProvider } from './Toolbar';
import { AppSidebar } from './AppSidebar';
import { CommandPalette } from './CommandPalette';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/Sheet';
import { cn } from '@/lib/utils';
import { navigationLabelFor } from '@/config/navigation';

type Density = 'comfortable' | 'compact';

function consolePageTitle(pathname: string) {
  if (pathname === '/app') return 'Visão geral';
  if (pathname === '/app/whatsapp') return 'WhatsApp Bot';
  if (/^\/app\/whatsapp\/[^/]+\/comunidades$/.test(pathname)) return 'Comunidades do WhatsApp';
  if (/^\/app\/whatsapp\/[^/]+$/.test(pathname)) return 'Operação do WhatsApp';
  if (pathname === '/app/comunicacoes') return 'Comunicados da Defesa Civil';
  if (/^\/app\/comunicacoes\/[^/]+$/.test(pathname)) return 'Comunicação da organização';
  const menuLabel = navigationLabelFor(pathname);
  if (menuLabel && pathname !== '/app') return menuLabel;
  return pathname
    .split('/')
    .filter(Boolean)
    .slice(1)
    .map((part) => decodeURIComponent(part).replace(/-/g, ' '))
    .join(' / ');
}

export function ConsoleShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('tcs.sidebar.collapsed') === 'true');
  const [density, setDensity] = useState<Density>(() =>
    localStorage.getItem('tcs.console.density') === 'compact' ? 'compact' : 'comfortable',
  );
  const { pathname } = useLocation();
  const { theme, setTheme } = useTheme();
  const compactBoardPadding = [
    '/app/clientes',
    '/app/sessoes',
    '/app/auditoria',
    '/app/planos',
    '/app/assinaturas',
    '/app/protocolos',
    '/app/suporte',
    '/app/staff',
    '/app/desenvolvimento/versoes',
    '/app/desenvolvimento/builds',
    '/app/desenvolvimento/formularios',
    '/app/desenvolvimento/regras-risco',
  ]
    .some((route) => pathname.startsWith(route));

  useEffect(() => {
    localStorage.setItem('tcs.sidebar.collapsed', String(collapsed));
  }, [collapsed]);

  useEffect(() => {
    localStorage.setItem('tcs.console.density', density);
  }, [density]);

  useEffect(() => {
    document.title = `${consolePageTitle(pathname)} — TCS Console`;
  }, [pathname]);

  // ⌘K / Ctrl+K abre a paleta global de comandos em qualquer tela do console.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <ToolbarProvider>
    <div className="flex min-h-screen bg-background" data-density={density}>
      <a
        href="#console-content"
        className="sr-only z-[100] rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>
      <div className="sticky top-0 hidden h-screen shrink-0 lg:block">
        <AppSidebar collapsed={collapsed} onCollapsedChange={setCollapsed} theme={theme} onThemeChange={setTheme} density={density} onDensityChange={setDensity} />
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[min(248px,85vw)] border-0 p-0 [&>button]:text-sidebar-foreground">
          <SheetTitle className="sr-only">Navegação do console</SheetTitle>
          <AppSidebar
            mobile
            collapsed={false}
            onCollapsedChange={() => undefined}
            onNavigate={() => setMobileOpen(false)}
            theme={theme}
            onThemeChange={setTheme}
            density={density}
            onDensityChange={setDensity}
          />
        </SheetContent>
      </Sheet>

      <div className="min-w-0 flex-1">
        <AppHeader
          onOpenMobile={() => setMobileOpen(true)}
          density={density}
          onDensityChange={setDensity}
          theme={theme}
          onThemeChange={setTheme}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} theme={theme} onThemeChange={setTheme} />
        <main id="console-content" tabIndex={-1} aria-label="Conteúdo do console" key={pathname} className={cn(
          'view-fade w-full',
          // Prancha V4 (web_kit.content/page_head): 32 px nas laterais, título 28 px abaixo da barra.
          density === 'compact' || compactBoardPadding
            ? 'px-3 pb-8 pt-4 sm:px-6 sm:pt-5'
            : 'px-4 pb-10 pt-5 sm:px-8 sm:pt-7',
        )}>
          <Outlet />
        </main>
      </div>
    </div>
    </ToolbarProvider>
  );
}
