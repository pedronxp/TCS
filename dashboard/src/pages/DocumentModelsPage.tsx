import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DocumentModelPreview } from '@/components/domain/DocumentModelPreview';
import { PageHeader } from '@/components/domain/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/Dialog';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { Segmented } from '@/components/ui/Segmented';
import { DOCUMENT_GROUPS, DOCUMENT_MODELS, type DocumentGroup, type DocumentModel } from '@/lib/documentModels';
import { cn } from '@/lib/utils';

const FRAME = 'rounded-lg shadow-card ring-1 ring-hairline';

function ModelBadges({ model }: { model: DocumentModel }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {model.standing === 'reference' && <Badge variant="success">Referência aprovada</Badge>}
      {model.standing === 'default' && <Badge variant="info">Padrão do app</Badge>}
      <Badge>{model.madeIn}</Badge>
      {model.differences.length > 0 && (
        <Badge variant="warning">{model.differences.length === 1 ? '1 diferença' : `${model.differences.length} diferenças`}</Badge>
      )}
    </div>
  );
}

function ModelDialog({ model, onClose }: { model: DocumentModel; onClose: () => void }) {
  const [compareId, setCompareId] = useState('none');
  const figure = useRef<HTMLElement>(null);
  const compare = DOCUMENT_MODELS.find((item) => item.id === compareId);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn('content-start', compare ? 'max-w-[1240px]' : 'max-w-[860px]')}>
        <div className="space-y-1 pr-12">
          <DialogTitle>{model.name}</DialogTitle>
          <DialogDescription>{model.when}</DialogDescription>
        </div>
        <ModelBadges model={model} />
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Onde é gerado</dt><dd>{model.where}</dd></div>
          <div><dt className="text-muted-foreground">Versão em uso</dt><dd className="break-words">{model.version}</dd></div>
        </dl>
        {model.differences.length > 0 && (
          <div className="text-sm">
            <h3 className="font-semibold">Fora do padrão</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">{model.differences.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Comparar com outro modelo"
            value={compareId}
            onChange={setCompareId}
            options={[
              { value: 'none', label: 'Comparar com…' },
              ...DOCUMENT_MODELS.filter((item) => item.id !== model.id).map((item) => ({ value: item.id, label: item.name })),
            ]}
          />
          {model.id !== 'relatorio-servidor' && (
            <Button variant="secondary" size="sm" onClick={() => figure.current?.querySelector('iframe')?.contentWindow?.print()}>
              Ver páginas na impressão
            </Button>
          )}
        </div>
        <div className={cn('grid min-w-0 gap-4', compare && 'lg:grid-cols-2')}>
          <figure className="min-w-0" ref={figure}>
            {compare && <figcaption className="mb-2 text-sm font-semibold">{model.name}</figcaption>}
            <DocumentModelPreview model={model} className={FRAME} />
          </figure>
          {compare && (
            <figure className="min-w-0">
              <figcaption className="mb-2 text-sm font-semibold">{compare.name}</figcaption>
              <DocumentModelPreview key={compare.id} model={compare} className={FRAME} />
            </figure>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DocumentModelsPage() {
  const [filter, setFilter] = useState<DocumentGroup | 'all'>('all');
  const [selected, setSelected] = useState<DocumentModel | null>(null);

  return (
    <section className="page-stack">
      <PageHeader
        title="Modelos de documento"
        description={<>Tudo o que o sistema gera hoje, com dados inventados. Para ligar, desligar ou pedir CPF, abra <Link to="/app/modelos-de-termos" className="font-medium text-accent-foreground underline-offset-2 hover:underline">Modelos de termos</Link>.</>}
      />
      <Segmented
        label="Tipo de documento"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'Todos', count: DOCUMENT_MODELS.length },
          ...DOCUMENT_GROUPS.map((group) => ({ ...group, count: DOCUMENT_MODELS.filter((model) => model.group === group.value).length })),
        ]}
      />
      {DOCUMENT_GROUPS.filter((group) => filter === 'all' || group.value === filter).map((group) => (
        <section key={group.value} aria-labelledby={`modelos-${group.value}`}>
          <h2 id={`modelos-${group.value}`} className="mb-3 text-[17px] font-semibold leading-[22px]">{group.label}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {DOCUMENT_MODELS.filter((model) => model.group === group.value).map((model) => (
              <li key={model.id} className="relative flex min-w-0 flex-col overflow-hidden rounded-lg bg-card shadow-card focus-within:ring-2 focus-within:ring-ring">
                <DocumentModelPreview model={model} thumbnail className="border-b border-hairline" />
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <h3 className="font-semibold leading-5">
                    <button type="button" onClick={() => setSelected(model)} className="text-left outline-none after:absolute after:inset-0">{model.name}</button>
                  </h3>
                  <p className="text-sm text-muted-foreground">{model.when}</p>
                  <div className="mt-auto pt-1"><ModelBadges model={model} /></div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {selected && <ModelDialog key={selected.id} model={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
