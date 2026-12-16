import { Link, useParams } from 'react-router-dom';
import { DocumentHeaderEditor } from '@/components/documentIdentity/DocumentHeaderEditor';
import { PageHeader } from '@/components/domain/PageHeader';
import { customerIdFromRoute } from '@/lib/customerRoutes';

export function OrganizationDocumentHeaderPage() {
  const { recordId = '' } = useParams();
  const organizationId = (customerIdFromRoute('organization', recordId) ?? '').replace(/^organization:/, '');

  return (
    <section className="page-stack mx-auto w-full max-w-[900px]">
      <Link to={`/app/clientes/organizacoes/${recordId}`} className="text-sm font-semibold text-primary underline-offset-2 hover:underline">Voltar à organização</Link>
      <PageHeader title="Cabeçalho dos documentos" description="Brasão e textos usados no documento de Vistoria Geral." />
      {organizationId
        ? <DocumentHeaderEditor organizationId={organizationId} />
        : <p className="text-sm" role="alert">Organização não encontrada.</p>}
    </section>
  );
}
