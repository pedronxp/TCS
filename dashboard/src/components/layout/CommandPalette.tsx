import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Moon, Sun } from 'lucide-react';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/Command';
import { useAuth } from '@/contexts/AuthContext';
import { resolveNavigation } from '@/config/navigation';
import type { Theme } from '@/hooks/useTheme';
import { useCustomers } from '@/hooks/useCustomers';
import { customerDetailPath } from '@/lib/customerRoutes';

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
};

/**
 * Paleta global de comandos (Ctrl/⌘ K): navega entre páginas liberadas para o
 * perfil, alterna tema e encontra clientes (busca única do cabeçalho).
 */
export function CommandPalette({ open, onOpenChange, theme, onThemeChange }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [term, setTerm] = useState('');
  const customers = useCustomers(term, '', 0, 6);
  const showCustomers = open && term.trim().length >= 2;
  const groups = useMemo(
    () =>
      resolveNavigation(
        profile?.role === 'developer' ? 'developer' : 'owner',
        profile?.permissions ?? [],
      ),
    [profile],
  );

  function close() {
    onOpenChange(false);
    setTerm('');
  }

  return (
    <CommandDialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setTerm(''); }}>
      <CommandInput value={term} onValueChange={setTerm} placeholder="Buscar páginas, ações e clientes… (Esc para fechar)" />
      <CommandList>
        <CommandEmpty>{showCustomers && customers.isLoading ? 'Buscando…' : 'Nada corresponde à busca.'}</CommandEmpty>
        {showCustomers && (customers.data?.items.length ?? 0) > 0 && (
          <CommandGroup heading="Clientes">
            {customers.data?.items.map((customer) => (
              <CommandItem
                key={customer.customer_id}
                value={`${term} ${customer.display_name}`}
                onSelect={() => {
                  close();
                  navigate(customerDetailPath(customer.customer_id));
                }}
              >
                <span className="font-medium">{customer.display_name}</span>
                <span className="ml-2 text-xs text-muted-foreground">{customer.municipality_name || customer.kind} · {customer.plan_name || 'sem plano'}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {groups.map((group) => (
          <CommandGroup key={group.label || 'geral'} heading={group.label || 'Geral'}>
            {group.items.map((item) => (
              <CommandItem
                key={item.to}
                value={`${item.label} ${item.to}`}
                onSelect={() => {
                  close();
                  navigate(item.to);
                }}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        <CommandSeparator />
        <CommandGroup heading="Preferências">
          <CommandItem
            value="alternar tema claro escuro"
            onSelect={() => {
              close();
              onThemeChange(theme === 'light' ? 'dark' : 'light');
            }}
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Sun className="h-4 w-4" aria-hidden="true" />
            )}
            Alternar para tema {theme === 'light' ? 'escuro' : 'claro'}
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
