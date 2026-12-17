import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { accountLinkRpc, type LinkAccount } from '@/hooks/useAccountLinks';

/** Exclusão definitiva da conta (só o dono). As vistorias da pessoa continuam no histórico. */
export function DeleteAccountDialog({ account, onClose }: { account: LinkAccount | null; onClose: () => void }) {
  const client = useQueryClient();
  if (!account) return null;
  return (
    <HighRiskDialog
      open
      title={`Excluir a conta de ${account.name}`}
      description="A conta é apagada de vez e a pessoa não entra mais. Não dá para desfazer. Se for só para impedir o acesso, use Bloquear."
      confirmLabel="Excluir conta para sempre"
      onClose={onClose}
      onConfirm={async (reason) => {
        await accountLinkRpc('internal_delete_account', { p_user_id: account.user_id, p_reason: reason });
        toast.success(`Conta de ${account.name} excluída.`);
        await client.invalidateQueries();
      }}
    >
      <dl className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">E-mail</dt><dd className="break-all text-right">{account.email ?? 'sem e-mail'}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Vistorias</dt><dd className="text-right">{account.inspection_count > 0 ? `${account.inspection_count} — continuam salvas` : 'Nenhuma'}</dd></div>
      </dl>
    </HighRiskDialog>
  );
}
