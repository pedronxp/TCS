import { PageHeader } from '@/components/domain/PageHeader';
import { TrashPanel } from '@/components/inspectionTrash/TrashPanel';

export function TrashPage() {
  return (
    <section className="page-stack mx-auto w-full max-w-[1160px]">
      <PageHeader title="Lixeira" description="Vistorias excluídas no app ou no site. Restaure, ou apague de vez as que não têm documento emitido." />
      <TrashPanel />
    </section>
  );
}
