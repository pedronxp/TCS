import { RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConsoleSegmented } from '@/components/console/ConsoleSegmented';
import { PageHeader } from '@/components/domain/PageHeader';
import { Button } from '@/components/ui/Button';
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
  return (
    <PageHeader
      title="Sessões e dispositivos"
      description="Acessos registrados na plataforma · app e painel web"
      actions={(
        <>
          <ConsoleSegmented
            label="Seção"
            value={view}
            options={[{ value: 'sessions', label: 'Sessões' }, { value: 'devices', label: 'Dispositivos' }]}
            onChange={(next) => navigate(next === 'devices' ? '/app/dispositivo' : '/app/sessoes')}
            className="self-center"
          />
          <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
            {refreshing ? 'Atualizando…' : 'Atualizar'}
          </Button>
        </>
      )}
    />
  );
}
