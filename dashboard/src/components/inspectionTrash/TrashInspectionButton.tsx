import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { useAuth } from '@/contexts/AuthContext';
import { listTrashedInspections, trashInspection, TrashUnavailableError } from '@/lib/inspectionTrash';

/** "Excluir" da vistoria: manda para a lixeira. Visível só para o dono. */
export function TrashInspectionButton({ inspectionId, protocol, onTrashed, compact = false }: {
  inspectionId: string;
  protocol: string;
  onTrashed?: () => void;
  /** Só o ícone, para linhas de lista. */
  compact?: boolean;
}) {
  const { profile } = useAuth();
  const allowed = profile?.role === 'owner';
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const availability = useQuery({ queryKey: ['inspection-trash'], queryFn: listTrashedInspections, enabled: allowed, retry: false });
  if (!allowed) return null;
  const unavailable = availability.error instanceof TrashUnavailableError ? availability.error.message : null;

  return (
    <>
      <Button
        variant={compact ? 'ghost' : 'secondary'}
        size={compact ? 'icon' : undefined}
        disabled={availability.isLoading || Boolean(unavailable)}
        title={unavailable ?? (compact ? 'Excluir vistoria' : undefined)}
        aria-label={compact ? `Excluir a vistoria ${protocol}` : undefined}
        onClick={() => setOpen(true)}
      >
        <Trash2 aria-hidden="true" />{compact ? null : 'Excluir'}
      </Button>
      {unavailable && !compact ? <p role="status" className="basis-full text-xs text-muted-foreground">{unavailable}</p> : null}
      <HighRiskDialog
        open={open}
        title={`Excluir a vistoria ${protocol}`}
        description="Ela vai para a lixeira: sai das listas, do mapa, das contagens e do app. Pode ser restaurada."
        confirmLabel="Mover para a lixeira"
        onClose={() => setOpen(false)}
        onConfirm={async (reason) => {
          await trashInspection(inspectionId, reason);
          await client.invalidateQueries();
          onTrashed?.();
        }}
      />
    </>
  );
}
