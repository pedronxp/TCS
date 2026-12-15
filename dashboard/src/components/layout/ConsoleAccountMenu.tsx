import { useState } from 'react';
import { KeyRound, LogOut, Moon, Palette, Rows3, Sun } from 'lucide-react';
import { Sym } from '@/components/icons/TcsSymbols';
import { Button } from '@/components/ui/Button';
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
 * Engrenagem do rodapé da barra lateral (prancha V4): tudo o que antes ficava no
 * avatar e no botão de tema da barra superior — senha, tema, densidade e sair.
 */
export function ConsoleAccountMenu({
  theme,
  onThemeChange,
  density,
  onDensityChange,
}: {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  density: ConsoleDensity;
  onDensityChange: (density: ConsoleDensity) => void;
}) {
  const { profile, signOut } = useAuth();
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [themePickerOpen, setThemePickerOpen] = useState(false);
  const dark = theme !== 'light';

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label="Abrir menu da conta">
            <Sym.gear className="!size-[17px]" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-60">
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
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut aria-hidden="true" />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog open={changePasswordOpen} onOpenChange={setChangePasswordOpen} />
      <ThemePickerModal open={themePickerOpen} onOpenChange={setThemePickerOpen} currentTheme={theme} onSelectTheme={onThemeChange} />
    </>
  );
}
