import type { HTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, LoaderCircle, type LucideIcon } from 'lucide-react';
import { TcsMark } from '@/components/brand/TcsMark';
import { cn } from '@/lib/utils';

/**
 * Casca das páginas de entrada (V4 · pranchas Web-Entrar, Web-Criar-conta,
 * Web-Recuperar, Web-Convite e Web-Checkout-retorno): link "Voltar ao site"
 * no canto, símbolo TCS centralizado, um cartão branco raio 16 e o rodapé
 * institucional. Uma ação principal por cartão; o resto vira link.
 */
export function EntryFrame({
  children,
  below,
  width = 400,
  backTo = '/',
  backLabel = 'Voltar ao site',
  showBack = true,
}: {
  children: ReactNode;
  /** Links abaixo do cartão (ex.: "Ainda não tem uma conta? Criar conta"). */
  below?: ReactNode;
  width?: 400 | 420 | 440 | 460 | 500;
  backTo?: string;
  backLabel?: string;
  showBack?: boolean;
}) {
  return (
    <div className="relative flex min-h-[100svh] min-w-0 flex-col overflow-x-hidden bg-background text-foreground">
      <a
        href="#entrada-conteudo"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Pular para o conteúdo
      </a>
      {showBack && (
        <Link
          to={backTo}
          className="absolute left-3 top-3 z-10 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:left-6 sm:top-4"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </Link>
      )}
      <main
        id="entrada-conteudo"
        tabIndex={-1}
        className="flex flex-1 flex-col items-center px-4 pb-8 pt-16 outline-none sm:px-6 sm:pt-[72px]"
      >
        <span className="grid h-16 w-16 place-items-center rounded-[15px] bg-card shadow-[0_8px_24px_rgba(0,0,0,0.10)]">
          <TcsMark decorative size={52} />
        </span>
        <div className="mt-6 w-full" style={{ maxWidth: width }}>
          {children}
          {below && <div className="mt-5 space-y-1.5 text-center text-sm text-muted-foreground">{below}</div>}
        </div>
        <footer className="mt-auto flex flex-wrap items-center justify-center gap-x-1.5 pt-8 text-center text-xs text-muted-foreground">
          <span>TCS · Relatório de Risco para a Defesa Civil</span>
          <span aria-hidden="true">·</span>
          <a className="inline-flex min-h-11 items-center hover:text-foreground hover:underline lg:min-h-0" href="mailto:privacidade@tcs.app">Privacidade</a>
        </footer>
      </main>
    </div>
  );
}

/** Cartão branco raio 16, sem sombra pesada (padrão macOS/iCloud). */
export function EntryCard({ children, className, ...rest }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('rounded-2xl border border-border/70 bg-card p-5 text-card-foreground sm:p-7', className)} {...rest}>
      {children}
    </div>
  );
}

/** Título 24/30 centralizado + apoio 14/20, como nas pranchas. */
export function EntryHeading({ title, description, align = 'center', id }: { title: string; description?: ReactNode; align?: 'center' | 'left'; id?: string }) {
  return (
    <div className={align === 'center' ? 'text-center' : 'text-left'}>
      <h1 id={id} className="text-2xl font-bold leading-[30px] tracking-[0.01em]">{title}</h1>
      {description && <p className="mt-1.5 text-sm leading-5 text-muted-foreground">{description}</p>}
    </div>
  );
}

const TONE: Record<'primary' | 'neutral' | 'danger' | 'success', string> = {
  primary: 'bg-primary text-primary-foreground',
  neutral: 'bg-muted-foreground text-background',
  danger: 'bg-destructive text-destructive-foreground',
  success: 'bg-success text-success-foreground',
};

/** Selo redondo de estado (enviado, concluído, indisponível). */
export function EntryStateIcon({ icon: Icon, tone = 'primary', spin = false }: { icon: LucideIcon; tone?: keyof typeof TONE; spin?: boolean }) {
  return (
    <span className={cn('mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full', TONE[tone])} aria-hidden="true">
      <Icon className={cn('h-8 w-8', spin && 'animate-spin motion-reduce:animate-none')} />
    </span>
  );
}

/** Estado de espera dentro do cartão. */
export function EntryLoading({ label, hint }: { label: string; hint?: string }) {
  return (
    <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-center" role="status">
      <LoaderCircle className="h-6 w-6 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
      <p className="font-semibold">{label}</p>
      {hint && <p className="text-sm leading-5 text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Lista agrupada estilo Ajustes (rótulo à esquerda, valor à direita). */
export function EntryFacts({ rows }: { rows: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="overflow-hidden rounded-xl bg-background">
      {rows.map((row, index) => (
        <div key={row.label} className={cn('flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-3.5 py-2', index > 0 && 'border-t border-border/70')}>
          <dt className="text-[13px] leading-[18px] text-muted-foreground">{row.label}</dt>
          <dd className="min-w-0 break-words text-right text-sm font-medium">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
