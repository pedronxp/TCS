import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Página nova começa do topo. Sem isto a rolagem da página anterior é mantida e o
 * título abre cortado sob a barra. Voltar/avançar e recarregar ficam com o navegador.
 */
export function useScrollTopOnNavigate() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
    // Só a troca de página conta; filtros na URL (?busca=) não mexem na rolagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
}
