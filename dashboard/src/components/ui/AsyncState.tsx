import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AsyncEmpty, AsyncError, AsyncLoading } from '@/components/states/AsyncBoundary';
import { StatusBadge as DomainStatusBadge } from '@/components/domain/Badges';
import { Alert, AlertDescription, AlertTitle } from './Alert';
import { Table, TableBody, TableHead, TableHeader, TableRow } from './Table';

export function LoadingState({ label = 'Carregando…' }: { label?: string }) { return <AsyncLoading label={label} />; }
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) { return <AsyncError error={error} onRetry={onRetry} />; }
export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) { return <AsyncEmpty title={title} description={description} action={action} />; }
export function StatusBadge({ value }: { value: string | null }) { return <DomainStatusBadge value={value} />; }

export function SuccessState({ title, description }: { title: string; description?: string }) {
  return <Alert variant="success" role="status"><CheckCircle2 className="h-4 w-4" /><AlertTitle>{title}</AlertTitle>{description && <AlertDescription>{description}</AlertDescription>}</Alert>;
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="mb-4 grid gap-3 rounded-lg bg-card p-4 shadow-card sm:grid-cols-2 xl:grid-cols-4" aria-label="Filtros">{children}</div>;
}

/** Cabeçalho: texto, ou { label, align: 'right' } para colunas numéricas. Texto vazio = coluna de ação. */
export type DataTableHeader = string | { label: string; align?: 'right' };

export function DataTable({ headers, children, minWidth = 760 }: { headers: DataTableHeader[]; children: ReactNode; minWidth?: number }) {
  // Cabeçalho vazio vira "Ações" só para leitor de tela (coluna de ação da prancha).
  return <div className="overflow-hidden rounded-lg bg-card shadow-card"><Table style={{ minWidth }}><TableHeader><TableRow>{headers.map((header, index) => { const label = typeof header === 'string' ? header : header.label; const right = typeof header !== 'string' && header.align === 'right'; return <TableHead key={label || `col-${index}`} scope="col" className={right ? 'text-right' : undefined}>{label || <span className="sr-only">Ações</span>}</TableHead>; })}</TableRow></TableHeader><TableBody>{children}</TableBody></Table></div>;
}
