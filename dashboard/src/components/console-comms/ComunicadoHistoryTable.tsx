import { Badge } from '@/components/ui/Badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { WHATSAPP_ENABLED } from '@/config/modules';
import { comunicadoSeverityLabels, type ComunicadoEnvio, type ComunicadoSeveridade, type ComunicadoStatus } from '@/lib/comunicados';

type Item = {
  id: string;
  titulo: string;
  severidade: ComunicadoSeveridade;
  status: ComunicadoStatus;
  publicadoEm: string | null;
  publicarEm: string | null;
  criadoEm: string | null;
  envios: ComunicadoEnvio[];
};

const statusLabel: Record<ComunicadoStatus, string> = { rascunho: 'Rascunho', agendado: 'Agendado', publicado: 'Publicado', arquivado: 'Arquivado' };
const statusTone: Record<ComunicadoStatus, 'secondary' | 'info' | 'success' | 'outline'> = { rascunho: 'secondary', agendado: 'info', publicado: 'success', arquivado: 'outline' };
const severityTone: Record<ComunicadoSeveridade, 'info' | 'warning' | 'destructive'> = { informacao: 'info', alerta: 'warning', emergencia: 'destructive' };

function formatDate(value: string | null) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(parsed);
}

function entregas(envios: ComunicadoEnvio[]) {
  if (envios.length === 0) return '—';
  const incertos = envios.filter((envio) => envio.status === 'incerto').length;
  if (incertos) return `${incertos} envio${incertos === 1 ? '' : 's'} incerto${incertos === 1 ? '' : 's'}`;
  return `${envios.filter((envio) => envio.status === 'enviado').length} de ${envios.length} entregues`;
}

/** Histórico de comunicados da prefeitura no padrão de tabela V4 (linha 48 px, severidade e situação em pílula). */
export function ComunicadoHistoryTable({ comunicados }: { comunicados: Item[] }) {
  if (comunicados.length === 0) {
    return <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum comunicado emitido por esta prefeitura.</p>;
  }
  return (
    <>
      <Table className="min-w-[560px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-6">Comunicado</TableHead>
            <TableHead>Severidade</TableHead>
            <TableHead>Data</TableHead>
            {WHATSAPP_ENABLED && <TableHead>Entregas</TableHead>}
            <TableHead className="pr-6">Situação</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {comunicados.map((comunicado) => {
            const quando = comunicado.status === 'agendado'
              ? `Agendado para ${formatDate(comunicado.publicarEm) ?? '—'}`
              : formatDate(comunicado.publicadoEm) ?? formatDate(comunicado.criadoEm) ?? '—';
            return (
              <TableRow key={comunicado.id}>
                <TableCell className="pl-6 font-medium">{comunicado.titulo}</TableCell>
                <TableCell><Badge variant={severityTone[comunicado.severidade]} className="whitespace-nowrap">{comunicadoSeverityLabels[comunicado.severidade]}</Badge></TableCell>
                <TableCell className="text-muted-foreground">{quando}</TableCell>
                {WHATSAPP_ENABLED && <TableCell>{entregas(comunicado.envios)}</TableCell>}
                <TableCell className="pr-6"><Badge variant={statusTone[comunicado.status]} className="whitespace-nowrap">{statusLabel[comunicado.status]}</Badge></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {WHATSAPP_ENABLED && <p className="border-t border-border px-6 py-3 text-xs text-muted-foreground">Envios incertos não são repetidos automaticamente; confira no WhatsApp antes de reenviar.</p>}
    </>
  );
}
