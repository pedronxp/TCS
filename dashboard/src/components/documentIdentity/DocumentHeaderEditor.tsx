import { useState, type ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { HighRiskDialog } from '@/components/ui/HighRiskDialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import {
  DocumentHeaderUnavailableError,
  loadDocumentHeader,
  prepareCrest,
  saveDocumentHeader,
  type DocumentHeader,
} from '@/lib/documentIdentity';
import { DEFESA_CIVIL_LOGO_BASE64 } from '../../../../supabase/functions/_shared/defesaCivilLogo';

interface Props {
  /** null = a organização de quem está conectado (portal). */
  organizationId: string | null;
}

export function DocumentHeaderEditor({ organizationId }: Props) {
  // Fica aqui porque o formulário é recriado quando a versão muda.
  const [saved, setSaved] = useState(false);
  const query = useQuery({
    queryKey: ['document-header', organizationId],
    queryFn: () => loadDocumentHeader(organizationId),
    retry: false,
  });

  if (query.isLoading) return <p className="rounded-lg bg-card p-6 text-sm text-muted-foreground shadow-card" role="status">Carregando cabeçalho…</p>;
  if (query.isError) {
    return (
      <div className="space-y-3 rounded-lg bg-card p-6 text-sm shadow-card" role="alert">
        <p className="font-semibold">{(query.error as Error).message}</p>
        {!(query.error instanceof DocumentHeaderUnavailableError) && (
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button>
        )}
      </div>
    );
  }
  return query.data ? <Form key={`${query.data.organizationId}:${query.data.version}`} header={query.data} saved={saved} onSaved={() => { setSaved(true); void query.refetch(); }} /> : null;
}

function Form({ header, saved, onSaved }: { header: DocumentHeader; saved: boolean; onSaved: () => void }) {
  const [municipal, setMunicipal] = useState(header.useMunicipalCrest);
  const [newCrest, setNewCrest] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [title, setTitle] = useState(header.title);
  const [motto, setMotto] = useState(header.motto);
  const [agencyLine, setAgencyLine] = useState(header.agencyLine);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const image = removed ? null : newCrest ?? header.crest;
  const dirty = municipal !== header.useMunicipalCrest || Boolean(newCrest) || removed
    || title !== header.title || motto !== header.motto || agencyLine !== header.agencyLine;
  const readOnly = !header.canEdit;

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    try {
      setNewCrest(await prepareCrest(file));
      setRemoved(false);
      setMunicipal(true);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  return (
    <div className="space-y-4">
      {readOnly && <p className="rounded-lg bg-fill/[0.06] p-3 text-sm text-muted-foreground" role="status">Seu papel permite consultar o cabeçalho, mas não alterá-lo.</p>}
      {saved && !dirty && <p className="rounded-lg bg-success-soft p-2.5 text-sm" role="status">Salvo e registrado na auditoria.</p>}
      {error && <p className="rounded-lg bg-destructive/10 p-2.5 text-sm text-destructive" role="alert">{error}</p>}

      <figure className="space-y-2">
        <figcaption className="text-sm font-semibold">Prévia do cabeçalho</figcaption>
        {/* Papel: o documento é sempre branco com texto preto, também no tema escuro. */}
        <div className="overflow-hidden rounded-lg border border-hairline bg-white p-5 text-black" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
          <div className="relative min-h-[80px] px-[88px] text-center max-sm:px-0 max-sm:pt-[88px]">
            <img
              src={municipal && image ? `data:image/webp;base64,${image}` : DEFESA_CIVIL_LOGO_BASE64}
              alt={municipal && image ? 'Brasão da prefeitura' : 'Brasão do sistema'}
              className="absolute left-0 top-0 h-20 w-[74px] object-contain max-sm:left-1/2 max-sm:-translate-x-1/2"
            />
            <p className="break-words text-xl font-bold">{title.trim() || (header.municipality ? `Defesa Civil de ${header.municipality}` : 'Defesa Civil')}</p>
            {motto.trim() && <p className="mt-1 break-words italic">“{motto.trim()}”</p>}
            {agencyLine.trim() && <p className="mt-1 break-words font-bold">{agencyLine.trim()}</p>}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Vale para o documento de Vistoria Geral de {header.organizationName}.</p>
      </figure>

      <div className="space-y-4 rounded-lg bg-card p-4 shadow-card">
        <fieldset className="space-y-2" disabled={readOnly}>
          <legend className="text-sm font-semibold">Brasão no documento</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="crest-source" checked={!municipal} onChange={() => setMunicipal(false)} />
            Brasão do sistema (padrão)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="crest-source" checked={municipal} disabled={!image} onChange={() => setMunicipal(true)} />
            Brasão da prefeitura{!image && ' (envie a imagem primeiro)'}
          </label>
          {!readOnly && (
            <div className="space-y-1">
              <Label htmlFor="crest-file">Imagem do brasão</Label>
              <input id="crest-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void chooseFile(event)} className="block w-full text-sm file:mr-3 file:min-h-11 file:rounded-md file:border-0 file:bg-fill/[0.08] file:px-3 file:font-semibold" />
              <p className="text-xs text-muted-foreground">PNG, JPG ou WebP até 5 MB, de preferência com fundo transparente. É reduzida e salva em WebP.</p>
              {image && <Button type="button" variant="outline" size="sm" onClick={() => { setRemoved(true); setNewCrest(null); setMunicipal(false); }}>Apagar imagem enviada</Button>}
            </div>
          )}
        </fieldset>

        <Field id="header-title" label="Título" value={title} onChange={setTitle} max={120} disabled={readOnly} placeholder={`Defesa Civil de ${header.municipality || 'Cidade Exemplo'}`} />
        <Field id="header-motto" label="Frase institucional" value={motto} onChange={setMotto} max={160} disabled={readOnly} placeholder="Opcional" />
        <Field id="header-agency" label="Linha do órgão" value={agencyLine} onChange={setAgencyLine} max={200} disabled={readOnly} placeholder="Prefeitura Municipal de … – COMPDEC" />

        {!readOnly && <Button type="button" disabled={!dirty} onClick={() => { setError(null); setConfirming(true); }}>Salvar cabeçalho</Button>}
      </div>

      <HighRiskDialog
        open={confirming}
        title="Salvar cabeçalho dos documentos"
        description="Os próximos documentos desta organização saem com este cabeçalho. A alteração fica registrada."
        confirmLabel="Salvar"
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          await saveDocumentHeader(header, { useMunicipalCrest: municipal, newCrest, removeCrest: removed, title, motto, agencyLine, reason });
          onSaved();
        }}
      />
    </div>
  );
}

function Field({ id, label, value, onChange, max, disabled, placeholder }: {
  id: string; label: string; value: string; onChange: (value: string) => void; max: number; disabled: boolean; placeholder: string;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} maxLength={max} disabled={disabled} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
