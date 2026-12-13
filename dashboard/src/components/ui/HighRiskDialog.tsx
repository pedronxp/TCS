import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { confirmSensitiveAction } from '@/lib/sensitiveAction';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Label } from '@/components/ui/Label';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';

interface Props {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  /** Consultas auditadas pelo servidor (ex.: revelar token) não pedem justificativa. */
  requireReason?: boolean;
  /** Resumo do que muda, mostrado antes da justificativa. */
  children?: ReactNode;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}

export function HighRiskDialog({ open, title, description, confirmLabel, requireReason = true, children, onClose, onConfirm }: Props) {
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (!open) return;
    setReason('');
    setPassword('');
    setError(null);
  }, [open]);
  if (!open) return null;

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (requireReason && reason.trim().length < 8) { setError('Informe uma justificativa com pelo menos 8 caracteres.'); return; }
    if (!password) { setError('Informe sua senha.'); return; }
    lock.current = true; setBusy(true); setError(null);
    try {
      await confirmSensitiveAction(password);
      await onConfirm(reason.trim());
      setReason('');
      onClose();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Operação não concluída.'); }
    finally { lock.current = false; setPassword(''); setBusy(false); }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen && !busy) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto motion-reduce:animate-none">
        <DialogHeader className="pr-8 text-left">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded-full bg-muted p-1.5">
              <ShieldCheck className="h-4 w-4 text-foreground" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription className="mt-1">{description}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form className="mt-6 space-y-4" onSubmit={(event) => void confirm(event)} noValidate>
          {children}
          {requireReason && (
            <div>
              <Label htmlFor="high-risk-reason">Justificativa</Label>
              <Textarea
                id="high-risk-reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                maxLength={500}
                className="mt-2"
                placeholder="Explique por que esta ação é necessária"
              />
            </div>
          )}
          <div>
            <Label htmlFor="high-risk-password">Sua senha</Label>
            <Input
              id="high-risk-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              className="mt-2"
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full bg-foreground text-background hover:bg-foreground/90">
            {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
            {confirmLabel}
          </Button>
        </form>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      </DialogContent>
    </Dialog>
  );
}
