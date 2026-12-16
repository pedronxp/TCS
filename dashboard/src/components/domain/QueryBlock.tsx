import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/utils';

/** Lugar reservado de um bloco que ainda está carregando. */
export function BlockLoading({ label, className }: { label: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={cn('flex min-w-0 flex-col gap-3 rounded-lg bg-card p-4 shadow-card sm:p-[18px]', className)}>
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="w-full flex-1" />
    </div>
  );
}

/** Ocupa o lugar do bloco que falhou: nada some em silêncio. */
export function BlockError({ message, onRetry, busy, className }: { message: string; onRetry: () => void; busy?: boolean; className?: string }) {
  return (
    <div role="alert" className={cn('flex min-w-0 flex-col items-start justify-center gap-3 rounded-lg bg-card p-4 shadow-card sm:p-[18px]', className)}>
      <p className="text-sm leading-5">{message}</p>
      <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={onRetry}>{busy ? 'Tentando…' : 'Tentar de novo'}</Button>
    </div>
  );
}
