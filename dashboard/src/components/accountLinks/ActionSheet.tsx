import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Textarea } from '@/components/ui/Textarea';
import { confirmSensitiveAction } from '@/lib/sensitiveAction';

/**
 * Folha de ação: campos, resumo, motivo e senha numa tela só. A senha é a
 * confirmação (não há segundo fator) e o `operation_id` nasce com a folha.
 */
export function ActionSheet({ title, description, children, summary, ready, confirmLabel, destructive, onClose, run }: {
  title: string;
  description: string;
  children?: ReactNode;
  summary: ReactNode;
  ready: boolean;
  confirmLabel: string;
  destructive?: boolean;
  onClose: () => void;
  /** Grava e devolve a frase de sucesso. */
  run: (reason: string, operationId: string) => Promise<string>;
}) {
  const [operationId] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const canSubmit = ready && !busy && reason.trim().length >= 8 && password.length > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await confirmSensitiveAction(password);
      const message = await run(reason.trim(), operationId);
      toast.success(message);
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Operação não concluída.';
      setError(message === 'Senha incorreta.' ? 'Senha incorreta. Nada foi alterado.' : message);
      setPassword('');
      passwordRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent
        className="max-h-[92vh] max-w-[560px] overflow-y-auto"
        onEscapeKeyDown={(event) => { if (busy) event.preventDefault(); }}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)} noValidate>
          {children}
          <div>
            <Label htmlFor="sheet-reason">Motivo</Label>
            <Textarea id="sheet-reason" rows={2} className="mt-2" value={reason} onChange={(event) => setReason(event.target.value)} aria-describedby="sheet-reason-help" />
            <p id="sheet-reason-help" className="mt-1 text-xs text-muted-foreground">Fica registrado na auditoria. Mínimo de 8 caracteres.</p>
          </div>
          <div className="rounded-lg border bg-muted/40 p-3 text-sm" aria-live="polite">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Resumo</p>
            {summary}
          </div>
          <div>
            <Label htmlFor="sheet-password">Sua senha</Label>
            <Input ref={passwordRef} id="sheet-password" type="password" autoComplete="current-password" className="mt-2" value={password} onChange={(event) => setPassword(event.target.value)} />
            {error && <Alert variant="destructive" role="alert" className="mt-2"><AlertDescription>{error}</AlertDescription></Alert>}
          </div>
          <Button type="submit" variant={destructive ? 'destructive' : 'default'} disabled={!canSubmit} className="w-full">
            {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
            {busy ? 'Gravando…' : confirmLabel}
          </Button>
          <p className="text-center text-xs text-muted-foreground">Confirme com a sua senha para gravar.</p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
