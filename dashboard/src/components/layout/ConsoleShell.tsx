import { useEffect, useRef, useState } from 'react';
import { useScrollTopOnNavigate } from '@/hooks/useScrollTopOnNavigate';
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed';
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

const FLUSH_ROUTES = ['/app/mensagens', '/app/desenvolvimento/formularios'];

export function ConsoleShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [collapsed, setCollapsed] = useSidebarCollapsed('tcs.sidebar.collapsed');
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const [density, setDensity] = useState<Density>(() =>
    localStorage.getItem('tcs.console.density') === 'compact' ? 'compact' : 'comfortable',
  );
  const { pathname } = useLocation();
  const { theme, setTheme } = useTheme();
  useScrollTopOnNavigate();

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
      {/* Escondido, o conteúdo usa a largura toda; `invisible` tira os links do teclado e do leitor de tela. */}
      <div
        id="console-sidebar"
        className={cn(
          'sticky top-0 hidden h-screen shrink-0 justify-end overflow-hidden duration-200 motion-reduce:transition-none lg:flex',
          collapsed ? 'invisible w-0 transition-[width,visibility]' : 'w-[248px] transition-[width]',
        )}
      >
        <AppSidebar theme={theme} onThemeChange={setTheme} density={density} onDensityChange={setDensity} />
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="w-[min(248px,85vw)] border-0 p-0 [&>button]:right-0.5 [&>button]:top-0.5 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:text-sidebar-foreground"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            mobileTriggerRef.current?.focus();
          }}
        >
          <SheetTitle className="sr-only">Navegação do console</SheetTitle>
          <AppSidebar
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
          mobileTriggerRef={mobileTriggerRef}
          sidebarCollapsed={collapsed}
          onSidebarCollapsedChange={setCollapsed}
          density={density}
          onDensityChange={setDensity}
          theme={theme}
          onThemeChange={setTheme}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} theme={theme} onThemeChange={setTheme} />
        <main id="console-content" tabIndex={-1} aria-label="Conteúdo do console" key={pathname} className={cn(
          'view-fade w-full scroll-mt-[52px]',
          // Prancha V4 (web_kit.content/page_head): 32 px nas laterais, título 28 px abaixo da barra.
          // Páginas em colunas rentes às bordas, sem margem nem largura máxima (Mensagens, Formulários).
          FLUSH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
            ? 'p-0'
            : density === 'compact'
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
