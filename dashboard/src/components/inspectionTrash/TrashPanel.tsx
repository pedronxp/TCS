import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import {
  listTrashedInspections, purgeInspection, restoreInspection, TrashUnavailableError, type TrashedInspection,
} from '@/lib/inspectionTrash';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const name = (item: TrashedInspection) => item.protocol ?? 'Protocolo pendente';

export function TrashPanel() {
  const client = useQueryClient();
  const trash = useQuery({ queryKey: ['inspection-trash'], queryFn: listTrashedInspections, retry: false });
  const [restoring, setRestoring] = useState<TrashedInspection | null>(null);
  const [purging, setPurging] = useState<TrashedInspection | null>(null);
  const [purgeStep, setPurgeStep] = useState<'confirm' | 'password'>('confirm');

  if (trash.isLoading) return <p role="status" className="text-sm text-muted-foreground">Carregando a lixeira…</p>;
  if (trash.error) {
    return (
      <div role="alert" className="rounded-lg border border-dashed p-6 text-center text-sm">
        <p>{trash.error instanceof Error ? trash.error.message : 'Não foi possível abrir a lixeira.'}</p>
        {!(trash.error instanceof TrashUnavailableError) && <Button size="sm" variant="secondary" className="mt-3" onClick={() => void trash.refetch()}>Tentar de novo</Button>}
      </div>
    );
  }
  const items = trash.data ?? [];

  return (
    <>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">A lixeira está vazia.</p>
      ) : (
        <ul className="divide-y rounded-lg bg-card shadow-card">
          {items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-mono text-xs font-semibold">{name(item)}</p>
                <p>{[item.address, item.municipality, item.agentName].filter(Boolean).join(' · ')}</p>
                <p className="text-xs text-muted-foreground">Excluída em {dateFormat.format(new Date(item.deletedAt))}{item.deletedByName ? ` por ${item.deletedByName}` : ''}{item.reason ? ` · Motivo: ${item.reason}` : ''}</p>
                {item.hasDocuments && <p className="text-xs text-muted-foreground">Tem documento emitido: fica guardada na lixeira e não pode ser apagada definitivamente, para o documento continuar conferível.</p>}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setRestoring(item)}>Restaurar</Button>
                {!item.hasDocuments && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setPurging(item); setPurgeStep('confirm'); }}>Excluir definitivamente</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <HighRiskDialog
        open={Boolean(restoring)}
        title={`Restaurar ${restoring ? name(restoring) : ''}`}
        description="A vistoria volta para as listas, o mapa, as contagens e o app."
        confirmLabel="Restaurar"
        onClose={() => setRestoring(null)}
        onConfirm={async (reason) => {
          await restoreInspection(restoring!.id, reason);
          await client.invalidateQueries();
        }}
      />

      <Dialog open={Boolean(purging) && purgeStep === 'confirm'} onOpenChange={(open) => { if (!open) setPurging(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir definitivamente?</DialogTitle>
            <DialogDescription>Não há como desfazer. O protocolo não será reutilizado. Fotos já enviadas continuam no armazenamento.</DialogDescription>
          </DialogHeader>
          <p className="text-center font-mono text-lg font-bold">{purging ? name(purging) : ''}</p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPurging(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => setPurgeStep('password')}>Continuar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <HighRiskDialog
        open={Boolean(purging) && purgeStep === 'password'}
        title={`Excluir definitivamente ${purging ? name(purging) : ''}`}
        description="Confirme com a sua senha e informe o motivo."
        confirmLabel="Excluir definitivamente"
        onClose={() => setPurging(null)}
        onConfirm={async (reason) => {
          await purgeInspection(purging!.id, reason, purging!.protocol);
          await client.invalidateQueries();
        }}
      />
    </>
  );
}
