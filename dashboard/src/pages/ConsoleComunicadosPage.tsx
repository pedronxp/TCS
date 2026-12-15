import { Building2 } from 'lucide-react';
import { ComunicadosOrgRail } from '@/components/console-comms/ComunicadosOrgRail';
import { PageHeader } from '@/components/domain/PageHeader';

// Prefeituras à esquerda; o clique abre o espaço da prefeitura (/app/comunicacoes/:orgId),
// que repete a mesma lista para trocar de prefeitura sem voltar.
export function ConsoleComunicadosPage() {
  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Comunicação"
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
