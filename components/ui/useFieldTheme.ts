// components/ui/useFieldTheme.ts
// Tema de campo: wizard, câmera e mapa usam SEMPRE o tema claro, mesmo com o app em modo escuro.
// Motivo: leitura sob sol forte. Ver docs/design-system/00-fonte-de-verdade.md.
import { FieldTheme } from '../../constants/Colors';
import type { TCSTheme } from '../../constants/Colors';

export function useFieldTheme(): TCSTheme {
  return FieldTheme;
}
