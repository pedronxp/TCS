/**
 * Telas de campo (wizard e foto) são sempre claras, para leitura sob sol.
 * Envolve a tela para que ela, o kit e os componentes filhos recebam o tema claro.
 */
import React, { useContext, useMemo } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFieldTheme } from '../components/ui/useFieldTheme';
import { ThemeContext } from './ThemeContext';

function FieldThemeScope({ children }: { children: React.ReactNode }) {
  const app = useContext(ThemeContext);
  const theme = useFieldTheme();
  const value = useMemo(() => ({ ...app, theme, isDark: false }), [app, theme]);
  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style="dark" />
      {children}
    </ThemeContext.Provider>
  );
}

export function FieldThemeProvider({ children }: { children: React.ReactNode }) {
  // Testes de tela substituem o ThemeContext por um mock sem o contexto.
  return typeof ThemeContext === 'object' ? <FieldThemeScope>{children}</FieldThemeScope> : <>{children}</>;
}
