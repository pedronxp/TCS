import { Building2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useHideGlobalSearch } from '@/components/layout/Toolbar';
import { Navigate } from 'react-router-dom';
import { fetchOrgsComunicadosConsole } from '@/lib/comunicados';
import { ComunicadosOrgRail } from '@/components/console-comms/ComunicadosOrgRail';
import { PageHeader } from '@/components/domain/PageHeader';

// Abre direto na primeira prefeitura (/app/comunicacoes/:orgId); sem nenhuma, mostra o estado vazio.
export function ConsoleComunicadosPage() {
  useHideGlobalSearch();
  const orgsQuery = useQuery({ queryKey: ['console', 'comunicados', 'orgs'], queryFn: fetchOrgsComunicadosConsole });
  const first = orgsQuery.data?.[0];
  // A primeira prefeitura já vem selecionada; a lista continua à esquerda para trocar.
  if (first) return <Navigate to={`/app/comunicacoes/${first.organizationId}`} replace />;

  return (
    <div className="page-stack">
      <PageHeader
        title="Comunicados"
        description="Conteúdo oficial das Defesas Civis, alcance territorial e histórico de entregas."
      />
      <div className="grid items-start gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
        <ComunicadosOrgRail />
        <div className="hidden min-h-[320px] place-items-center rounded-lg border border-dashed border-border px-6 py-12 text-center xl:grid">
          <div>
            <Building2 className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold">Nenhuma prefeitura selecionada</p>
            <p className="mt-1 text-sm text-muted-foreground">Escolha a prefeitura para criar comunicados e acompanhar as publicações no app e no portal.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
