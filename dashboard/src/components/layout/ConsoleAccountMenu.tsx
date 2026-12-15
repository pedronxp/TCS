import { useState } from 'react';
import { KeyRound, LogOut, Moon, Palette, Rows3, Sun } from 'lucide-react';
import { SidebarAccountButton } from './SidebarKit';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { useAuth } from '@/contexts/AuthContext';
import { ChangePasswordDialog } from '@/components/account/ChangePasswordDialog';
import { ThemePickerModal } from '@/components/ThemePickerModal';
import type { Theme } from '@/hooks/useTheme';
import { ptBrLabel } from '@/lib/ptBrLabels';

export type ConsoleDensity = 'comfortable' | 'compact';

/**
 * Menu da conta no rodapé da barra lateral (prancha V4): o rodapé inteiro (avatar,
 * nome, papel e engrenagem) abre o menu com tema, densidade, senha e sair.
 */
export function ConsoleAccountMenu({
  theme,
  onThemeChange,
  density,
  onDensityChange,
  name,
  detail,
  compact = false,
}: {
  name: string;
  detail: string;
  /** Barra recolhida: o botão mostra só as iniciais. */
  compact?: boolean;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  density: ConsoleDensity;
  onDensityChange: (density: ConsoleDensity) => void;
}) {
  const { profile, signOut } = useAuth();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const dark = theme !== 'light';

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    const { error } = await signOut();
    if (error) {
      setSignOutError(error);
      setSigningOut(false);
      setOpen(true);
    }
  }

  return (
    <>
      <DropdownMenu open={open} onOpenChange={(next) => { setOpen(next); if (!next) setSignOutError(null); }}>
        <DropdownMenuTrigger asChild>
          <SidebarAccountButton name={name} detail={detail} compact={compact} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align={compact ? 'start' : 'end'} side={compact ? 'right' : 'top'} collisionPadding={8} className="w-60 max-w-[calc(100vw-16px)]">
          <DropdownMenuLabel>
            <span className="block truncate text-sm">{profile?.displayName}</span>
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{ptBrLabel(profile?.role)}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onThemeChange(dark ? 'light' : 'dark')}>
            {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            {dark ? 'Ativar tema claro' : 'Ativar tema escuro'}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Palette className="h-4 w-4" aria-hidden="true" />
              Tema
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-48">
              <DropdownMenuRadioGroup value={theme} onValueChange={(value) => onThemeChange(value as Theme)}>
                <DropdownMenuRadioItem value="light">Claro</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Escuro</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setThemePickerOpen(true)}>Personalizar tema…</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Rows3 className="h-4 w-4" aria-hidden="true" />
              Densidade
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              <DropdownMenuRadioGroup value={density} onValueChange={(value) => onDensityChange(value as ConsoleDensity)}>
                <DropdownMenuRadioItem value="comfortable">Confortável</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="compact">Compacta</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => setChangePasswordOpen(true)}>
            <KeyRound aria-hidden="true" />
            Alterar minha senha
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={signingOut} onSelect={(event) => { event.preventDefault(); void handleSignOut(); }}>
            <LogOut aria-hidden="true" />
            {signingOut ? 'Saindo…' : 'Sair'}
          </DropdownMenuItem>
          {signOutError && <p role="alert" className="mx-1 mb-1 mt-1.5 rounded-md bg-destructive-soft px-2.5 py-2 text-xs leading-4 text-destructive-ink">{signOutError}</p>}
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      <ThemePickerModal open={themePickerOpen} onOpenChange={setThemePickerOpen} currentTheme={theme} onSelectTheme={onThemeChange} />
    </>
  );
}
