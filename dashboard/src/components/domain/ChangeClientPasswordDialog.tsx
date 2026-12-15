import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Eye, EyeOff, KeyRound, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { useAuth } from '@/contexts/AuthContext';
import { generateSecurePassword, isStrongPassword, PASSWORD_RULES, translatePasswordError } from '@/lib/clientPassword';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

export interface PasswordTarget {
  userId: string;
  name: string | null;
  email: string | null;
}

/**
 * "Trocar senha do cliente": define uma nova senha para uma pessoa de um cliente (organização ou
 * conta individual) pela RPC `mutate_internal_agent_access` (`reset_password`), que encerra as sessões
 * e audita. A senha vive só no estado deste componente: não vai para URL, toast, cache do React Query,
 * justificativa nem mensagem de erro, e é apagada ao fechar.
 */
export function ChangeClientPasswordDialog({ open, customerId, person, onClose }: {
  open: boolean;
  /** `customer_id` do cliente, como a lista devolve: `organization:<id>` ou `user:<id>` (conta sem organização). */
  customerId: string;
  person: PasswordTarget;
  onClose: () => void;
}) {
  // Desmontar ao fechar apaga a senha digitada, a gerada e a exibida.
  if (!open) return null;
  return <ChangeClientPasswordContent customerId={customerId} person={person} onClose={onClose} />;
}

function ChangeClientPasswordContent({ customerId, person, onClose }: {
  customerId: string;
  person: PasswordTarget;
  onClose: () => void;
}) {
  const { can, user } = useAuth();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState<'idle' | 'ok' | 'failed'>('idle');
  const [confirming, setConfirming] = useState(false);
  const [doneWith, setDoneWith] = useState<string | null>(null);
  const allowed = can('customer.write') && user?.id !== person.userId;
  const valid = isStrongPassword(password);

  if (!allowed) return null;

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  async function execute(reason: string) {
    const operationId = crypto.randomUUID();
    let failure: string | null = null;
    try {
      const { data, error } = await supabase.rpc('mutate_internal_agent_access', {
        p_customer_id: customerId,
        p_user_id: person.userId,
        p_action: 'reset_password',
        p_session_id: undefined,
        p_new_password: password,
        p_reason: reason,
        p_operation_id: operationId,
      });
      if (error) failure = translatePasswordError(error.message);
      else if (data && typeof data === 'object' && !Array.isArray(data) && data.ok === false) failure = translatePasswordError(String(data.error ?? ''));
    } catch {
      failure = translatePasswordError('');
    }
    if (failure) throw new Error(failure);
    setDoneWith(password);
    setPassword('');
    setCopied('idle');
    setVisible(false);
    toast.success('Senha trocada e sessões encerradas.');
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['internal-customers'] }),
      queryClient.invalidateQueries({ queryKey: ['customer-operations', customerId] }),
    ]);
  }

  const name = person.name || 'Pessoa sem nome';

  return (
    <>
      <Dialog open onOpenChange={(next) => { if (!next && !confirming) onClose(); }}>
        <DialogContent
          className="max-w-lg max-h-[90dvh] overflow-y-auto"
          // Com a senha nova na tela, só "Concluir" ou o X fecham: clicar fora ou Esc a perderiam.
          onInteractOutside={(event) => { if (doneWith !== null) event.preventDefault(); }}
          onEscapeKeyDown={(event) => { if (doneWith !== null) event.preventDefault(); }}
        >
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>Trocar senha do cliente</DialogTitle>
            <DialogDescription>
              <span className="font-semibold text-foreground">{name}</span>
              {' · '}
              {person.email || 'E-mail protegido'}
            </DialogDescription>
          </DialogHeader>

          {doneWith === null ? (
            <div className="space-y-4">
              <div>
                <Label htmlFor="client-new-password">Nova senha</Label>
                <div className="mt-2 flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Input
                      id="client-new-password"
                      type={visible ? 'text' : 'password'}
                      value={password}
                      onChange={(event) => { setPassword(event.target.value); setCopied('idle'); }}
                      autoComplete="new-password"
                      spellCheck={false}
                      autoCapitalize="none"
                      className="pr-10 font-mono"
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
                      aria-pressed={visible}
                      onClick={() => setVisible((current) => !current)}
                      className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                  <Button type="button" variant="secondary" onClick={() => { setPassword(generateSecurePassword()); setVisible(true); setCopied('idle'); }}>
                    <Wand2 />Gerar senha segura
                  </Button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" disabled={!password} onClick={() => void copy(password)}>
                    {copied === 'ok' ? <Check /> : <Copy />}{copied === 'ok' ? 'Copiada' : 'Copiar senha'}
                  </Button>
                  {copied === 'failed' && <span className="text-xs text-muted-foreground" role="status">Não foi possível copiar. Selecione e copie manualmente.</span>}
                </div>
              </div>

              <ul className="grid gap-1.5 text-xs sm:grid-cols-2" aria-label="Requisitos da senha">
                {PASSWORD_RULES.map((rule) => {
                  const met = rule.test(password);
                  return (
                    <li key={rule.id} className={cn('flex items-center gap-2', met ? 'text-success' : 'text-muted-foreground')}>
                      <span aria-hidden="true">{met ? '✓' : '•'}</span>
                      <span>{rule.label}<span className="sr-only">{met ? ' — atendido' : ' — pendente'}</span></span>
                    </li>
                  );
                })}
              </ul>

              <p className="text-xs leading-5 text-muted-foreground">
                Todas as sessões ativas desta pessoa serão encerradas. A troca fica registrada na auditoria, com a sua justificativa.
              </p>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
                <Button type="button" disabled={!valid} onClick={() => setConfirming(true)}><KeyRound />Trocar senha</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <Alert>
                <AlertDescription>
                  Senha trocada e sessões encerradas. Esta é a única vez em que a senha aparece: copie agora.
                </AlertDescription>
              </Alert>
              <div>
                <Label htmlFor="client-new-password-result">Nova senha</Label>
                <div className="mt-2 flex gap-2">
                  <Input id="client-new-password-result" readOnly value={doneWith} className="min-w-0 flex-1 font-mono" onFocus={(event) => event.currentTarget.select()} />
                  <Button type="button" variant="secondary" onClick={() => void copy(doneWith)}>
                    {copied === 'ok' ? <Check /> : <Copy />}{copied === 'ok' ? 'Copiada' : 'Copiar'}
                  </Button>
                </div>
                {copied === 'failed' && <p className="mt-2 text-xs text-muted-foreground" role="status">Não foi possível copiar. Selecione e copie manualmente.</p>}
              </div>
              <p className="text-sm leading-6">Envie por um canal seguro e peça para a pessoa trocar no primeiro acesso.</p>
              <DialogFooter>
                <Button type="button" onClick={onClose}>Concluir</Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <HighRiskDialog
        open={confirming}
        title="Trocar a senha desta pessoa?"
        description="A senha atual será substituída e todas as sessões ativas serão encerradas. Informe uma justificativa auditável e confirme com a sua senha."
        confirmLabel="Trocar senha"
        onClose={() => setConfirming(false)}
        onConfirm={execute}
      >
        <p className="rounded-lg bg-muted p-3 text-sm"><span className="font-semibold">{name}</span> · {person.email || 'E-mail protegido'}</p>
      </HighRiskDialog>
    </>
  );
}
