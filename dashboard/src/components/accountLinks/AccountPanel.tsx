import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Archive, Ban, Building2, CreditCard, FileInput, KeyRound, ShieldPlus, Unlock } from 'lucide-react';
import { ChangeClientPasswordDialog } from '@/components/domain/ChangeClientPasswordDialog';
import { Button } from '@/components/ui/Button';
import { useCanChangeClientPassword } from '@/hooks/useCanChangeClientPassword';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/Sheet';
import { SITUATION_LABEL, type LinkAccount } from '@/hooks/useAccountLinks';

export type Destination = 'link' | 'assign' | 'access' | 'promote' | 'retire' | 'block' | 'unblock';

interface Option {
  id: Destination;
  icon: LucideIcon;
  title: string;
  text: string;
  disabled: boolean;
}

function destinations(account: LinkAccount, permissions: { write: boolean; grant: boolean; promote: boolean }): Option[] {
  const { write, grant, promote } = permissions;
  if (account.situation === 'internal') {
    return [{
      id: 'assign', icon: FileInput, title: 'Atribuir vistorias a uma organização',
      text: account.orphan_count > 0 ? 'A conta continua global; só as vistorias escolhidas mudam.' : 'Não há vistorias sem organização.',
      disabled: !write || account.orphan_count === 0,
    }];
  }
  const release: Option = { id: 'unblock', icon: Unlock, title: 'Liberar conta', text: 'Volta a poder entrar.', disabled: !write };
  if (account.situation === 'blocked' || account.situation === 'archived' || account.situation === 'test') return [release];

  const retire: Option = { id: 'retire', icon: Archive, title: 'Marcar como teste ou arquivar', text: 'Sai da lista de pendências.', disabled: !write };
  const block: Option = { id: 'block', icon: Ban, title: 'Bloquear', text: 'Encerra as sessões e impede o acesso.', disabled: !write };
  if (account.situation === 'member') return [retire, block];

  return [
    { id: 'link', icon: Building2, title: 'Vincular a organização', text: 'Entra como membro e pode levar as vistorias.', disabled: !write || !account.has_profile },
    { id: 'access', icon: CreditCard, title: 'Conceder ou renovar acesso individual', text: 'Continua individual, sem cobrança.', disabled: !grant || !account.has_profile },
    { id: 'promote', icon: ShieldPlus, title: 'Promover a equipe interna', text: 'Suporte, auditoria ou programador.', disabled: !promote || !account.has_profile || account.situation === 'unapproved' },
    retire,
    block,
    ...(account.situation === 'unapproved' ? [release] : []),
  ];
}

export function AccountPanel({ account, accounts, permissions, onClose, onSelect, onOpen }: {
  account: LinkAccount;
  accounts: LinkAccount[];
  permissions: { write: boolean; grant: boolean; promote: boolean };
  onClose: () => void;
  onSelect: (destination: Destination) => void;
  onOpen: (userId: string) => void;
}) {
  const duplicates = accounts.filter((item) => account.duplicate_ids.includes(item.user_id));
  const [changingPassword, setChangingPassword] = useState(false);
  // Conta sem organização e fora da equipe interna: a troca vale como `user:<id>`. Membros usam a Equipe do cliente.
  const canChangePassword = useCanChangeClientPassword(account.user_id) && account.situation !== 'internal' && account.situation !== 'member';
  const facts = [
    ['Situação', SITUATION_LABEL[account.situation]],
    ['Vínculo', account.organization_name ?? account.staff_role ?? account.plan_name ?? 'Nenhum'],
    ['Cidades', account.cities.map((item) => `${item.city}: ${item.total}`).join(' · ') || '—'],
    ['Vistorias', `${account.inspection_count} (${account.orphan_count} sem organização)`],
    ...(account.test_inspection_count > 0 ? [['De teste', String(account.test_inspection_count)]] : []),
  ];

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-[400px]">
        <SheetHeader>
          <SheetTitle>Distribuir conta</SheetTitle>
          <SheetDescription>{account.name} · {account.email ?? 'sem e-mail'}</SheetDescription>
        </SheetHeader>
        <dl className="mt-4 space-y-2 text-sm">
          {facts.map(([term, value]) => (
            <div key={term} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {duplicates.length > 0 && (
          <div className="mt-4 rounded-lg border bg-warning-soft p-3 text-sm">
            <p>Há outra conta que parece ser a mesma pessoa. Nada é juntado automaticamente.</p>
            {duplicates.map((item) => (
              <button key={item.user_id} type="button" className="mt-1 block font-semibold underline" onClick={() => onOpen(item.user_id)}>
                {item.email ?? item.name} · {item.inspection_count} vistoria(s)
              </button>
            ))}
          </div>
        )}
        {!permissions.write && <p className="mt-4 text-sm text-muted-foreground">Sua conta pode ver, mas não alterar vínculos.</p>}
        <ul className="mt-4 space-y-2">
          {destinations(account, permissions).map((option) => (
            <li key={option.id}>
              <button
                type="button"
                disabled={option.disabled}
                onClick={() => onSelect(option.id)}
                className="flex w-full items-start gap-3 rounded-lg border p-3 text-left hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-muted">
                  <option.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{option.title}</span>
                  <span className="block text-xs text-muted-foreground">{option.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {canChangePassword && (
          <div className="mt-6 border-t border-border pt-4">
            <p className="text-xs font-semibold text-muted-foreground">Acesso da conta</p>
            <Button type="button" variant="outline" className="mt-2" onClick={() => setChangingPassword(true)}><KeyRound />Trocar senha</Button>
          </div>
        )}
        <ChangeClientPasswordDialog
          open={changingPassword}
          customerId={`user:${account.user_id}`}
          person={{ userId: account.user_id, name: account.name, email: account.email }}
          onClose={() => setChangingPassword(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
