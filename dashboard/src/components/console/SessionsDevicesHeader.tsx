import { RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/domain/PageHeader';
import { ToolbarActions, useHideGlobalSearch } from '@/components/layout/Toolbar';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { cn } from '@/lib/utils';

/** Cabeçalho comum de /app/sessoes e /app/dispositivo: o segmento troca de rota, como na prancha. */
export function SessionsDevicesHeader({
  view,
  refreshing,
  onRefresh,
}: {
  view: 'sessions' | 'devices';
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const navigate = useNavigate();
  // Prancha: a barra leva só "Atualizar"; cada lista tem a própria busca.
  useHideGlobalSearch();
  return (
    <>
      <ToolbarActions>
        <Button onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
          {refreshing ? 'Atualizando…' : 'Atualizar'}
        </Button>
      </ToolbarActions>
      <PageHeader
        title="Sessões e dispositivos"
        description="Acessos registrados na plataforma · app e painel web"
        segments={(
          <Segmented
            label="Seção"
            value={view}
            options={[{ value: 'sessions', label: 'Sessões' }, { value: 'devices', label: 'Dispositivos' }]}
            onChange={(next) => navigate(next === 'devices' ? '/app/dispositivo' : '/app/sessoes')}
          />
        )}
      />
    </>
  );
}
