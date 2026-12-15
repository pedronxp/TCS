import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { fetchOrgsComunicadosConsole } from '@/lib/comunicados';
import { orgMeta } from './orgMeta';
import { cn } from '@/lib/utils';

/**
 * Lista de prefeituras à esquerda (prancha Web-Console-Comunicados): o item ativo fica em azul suave
 * e o clique abre o espaço da prefeitura sem sair da página de Comunicados.
 */
export function ComunicadosOrgRail({ activeId, className }: { activeId?: string; className?: string }) {
  const orgsQuery = useQuery({ queryKey: ['console', 'comunicados', 'orgs'], queryFn: fetchOrgsComunicadosConsole });
  const orgs = orgsQuery.data ?? [];
  return (
    <nav aria-label="Prefeituras" className={cn('rounded-lg border border-border bg-card p-2', className)}>
      <h2 className="px-2 pb-1 pt-1 text-xs font-semibold text-muted-foreground">Prefeituras</h2>
      {orgsQuery.isLoading && <p className="px-2 py-3 text-sm text-muted-foreground">Carregando…</p>}
      {orgsQuery.isError && (
        <div className="space-y-2 px-2 py-3 text-sm text-destructive" role="alert">
          <p>Não foi possível carregar as prefeituras.</p>
          <Button variant="outline" size="sm" onClick={() => void orgsQuery.refetch()}>Tentar novamente</Button>
        </div>
      )}
      {!orgsQuery.isLoading && !orgsQuery.isError && orgs.length === 0 && (
        <p className="px-2 py-3 text-sm text-muted-foreground">Nenhuma organização encontrada.</p>
      )}
      <ul className="space-y-0.5">
        {orgs.map((item) => {
          const active = item.organizationId === activeId;
          return (
            <li key={item.organizationId}>
              <Link
                to={`/app/comunicacoes/${item.organizationId}`}
                aria-label={`Abrir operação de ${item.organizationName}`}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-w-0 items-center gap-2.5 rounded-md px-2.5 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'bg-primary/10' : 'hover:bg-muted',
                )}
              >
                <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', item.enviosFalhas > 0 ? 'bg-destructive' : item.enviosPendentes > 0 ? 'bg-warning' : 'bg-success')} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{item.organizationName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.municipality ? `${item.municipality} · ` : ''}{orgMeta(item)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
