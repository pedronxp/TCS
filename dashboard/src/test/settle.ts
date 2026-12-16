import { act } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';

/**
 * Espera o estado, não o relógio: roda a fila de tarefas até não haver consulta em
 * andamento. Evita o limite de 1 s do findBy/waitFor, que estoura com a máquina cheia.
 */
export async function settle(client?: QueryClient) {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  await act(async () => {
    do { await tick(); } while (client && client.isFetching() > 0);
    // O react-query avisa a tela num setTimeout(0) depois que a consulta termina.
    await tick();
  });
}
