import { Link, Outlet } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { TcsMark } from '@/components/brand/TcsMark';
import { CookieConsent } from '@/components/public/CookieConsent';

// Prancha Web-Publico-Inicio: Produto · Planos no centro; Entrar (link) e Criar conta (botão) à direita.
// O console da equipe TCS fica só na seção Acesso da página e no rodapé.

export function PublicLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#conteudo"
        className="sr-only z-[100] rounded-md bg-card px-4 py-2 shadow-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>

      <header className="relative z-40 border-b bg-card">
        <div className="mx-auto flex min-h-16 max-w-[1440px] items-center justify-between gap-3 px-4 py-2 sm:min-h-[78px] sm:gap-5 sm:px-8 lg:px-12 xl:px-16">
          <Link to="/" className="flex min-h-11 shrink-0 items-center gap-3" aria-label="TCS — página inicial">
            <TcsMark decorative />
            <span className="leading-none">
              <span className="block text-[15px] font-bold tracking-[-0.02em]">TCS</span>
              <span className="mt-1.5 hidden text-[9px] font-bold uppercase tracking-[0.13em] text-muted-foreground min-[400px]:block">
                Relatório de Risco
              </span>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex" aria-label="Navegação pública">
            <a href="/#produto" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">Produto</a>
            <Link to="/planos" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">Planos</Link>
          </nav>

          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <Button asChild variant="link" className="h-11 px-3 text-sm font-semibold">
              <Link to="/entrar">Entrar</Link>
            </Button>
            <Button asChild className="h-11 px-5 text-sm font-semibold sm:h-10">
              <Link to="/criar-conta">Criar conta</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-[18px] text-[13px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12 xl:px-16">
          <p>TCS · Tecnologia para Defesa Civil · Cataguases (MG)</p>
          <nav className="flex flex-wrap gap-x-6" aria-label="Links institucionais">
            <a href="/#seguranca" className="inline-flex min-h-11 items-center hover:text-foreground">Segurança</a>
            <a href="mailto:privacidade@tcs.app" className="inline-flex min-h-11 items-center hover:text-foreground">privacidade@tcs.app</a>
            <Link to="/login" className="inline-flex min-h-11 items-center hover:text-foreground">Console TCS</Link>
          </nav>
        </div>
      </footer>
      <CookieConsent />
    </div>
  );
}
