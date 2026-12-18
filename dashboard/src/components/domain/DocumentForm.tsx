import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { PenLine, RotateCcw } from 'lucide-react';
import { RiskBadge } from '@/components/domain/Badges';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { fieldA11yProps, FormField } from '@/components/ui/FormField';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { isDefaultLegalBasis } from '@/lib/documentGeneration';
import { asRiskCode } from '@/lib/riskLevels';
import { cn } from '@/lib/utils';

/** Peças do preenchimento de documentos (Relatório e Termo): blocos numerados, campos e resumo. */

/** O servidor corta a partir daqui (generate-inspection-laudo). */
const TEXT_LIMIT = 20_000;

export function FormBlock({ step, title, className, children }: { step: number; title: string; className?: string; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className={cn('min-w-0 space-y-4', className)}>
    <h3 id={id} className="flex items-center gap-2 text-base font-semibold">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{step}</span>{title}
    </h3>
    {children}
  </section>;
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id'> & {
  id: string; label: string; value: string; onChange: (value: string) => void; description?: string; error?: string | null;
};

/** O erro só aparece depois que a pessoa sai do campo; o motivo do bloqueio fica junto do botão. */
export function TextField({ id, label, value, onChange, description, error, required, ...input }: TextFieldProps) {
  const [touched, setTouched] = useState(false);
  const shown = touched && error ? error : undefined;
  return <FormField id={id} label={label} description={description} error={shown} required={required}>
    <Input {...input} {...fieldA11yProps(id, { description, error: shown })} aria-required={required || undefined} className="aria-[invalid=true]:border-destructive"
      value={value} onChange={event => onChange(event.target.value)} onBlur={() => setTouched(true)} />
  </FormField>;
}

/** Começa baixa e cresce com o texto, até rolar por dentro. */
function GrowingTextarea({ value, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    const fit = () => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value]);
  return <Textarea ref={ref} value={value} maxLength={TEXT_LIMIT} className={cn('max-h-[480px] resize-none leading-6', className)} {...props} />;
}

function Counter({ id, length }: { id: string; length: number }) {
  return <p id={id} className={cn('shrink-0 text-xs leading-5 tabular-nums text-muted-foreground', length >= TEXT_LIMIT && 'font-medium text-destructive')}>{length.toLocaleString('pt-BR')} de {TEXT_LIMIT.toLocaleString('pt-BR')} caracteres</p>;
}

export function NotesField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <div className="space-y-2">
    <label htmlFor="report-notes" className="text-sm font-semibold">Observações técnicas do vistoriador</label>
    <GrowingTextarea id="report-notes" rows={3} value={value} onChange={event => onChange(event.target.value)} aria-describedby="report-notes-help report-notes-count"
      placeholder="Ex.: Trinca diagonal na parede dos fundos, com cerca de 3 mm. Morador orientado a não usar o cômodo até nova vistoria." />
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <p id="report-notes-help" className="text-xs leading-5 text-muted-foreground">Vale só para esta versão. Não altera as respostas da vistoria.</p>
      <Counter id="report-notes-count" length={value.length} />
    </div>
  </div>;
}

export function LegalBasisField({ value, standard, onChange }: { value: string; standard: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const toggled = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const isDefault = isDefaultLegalBasis(value, standard);
  // O botão clicado some da tela: o foco vai para o que entrou no lugar.
  useEffect(() => {
    if (!toggled.current) return;
    if (!editing) { editButton.current?.focus(); return; }
    const area = document.getElementById('base-legal') as HTMLTextAreaElement | null;
    area?.focus();
    area?.setSelectionRange(area.value.length, area.value.length);
  }, [editing]);
  const toggle = (open: boolean) => { toggled.current = true; setEditing(open); };
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      {editing ? <label htmlFor="base-legal" className="text-sm font-semibold">Base legal</label> : <p className="text-sm font-semibold">Base legal</p>}
      <Badge variant={isDefault ? 'secondary' : 'info'}>{isDefault ? 'Texto padrão' : 'Texto editado'}</Badge>
      {editing
        ? <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={() => { onChange(standard); toggle(false); }}><RotateCcw />{isDefault ? 'Manter o texto padrão' : 'Voltar ao texto padrão'}</Button>
        : <Button ref={editButton} type="button" size="sm" variant="ghost" className="ml-auto" aria-label="Editar base legal" onClick={() => toggle(true)}><PenLine />Editar</Button>}
    </div>
    {editing ? <>
      <GrowingTextarea id="base-legal" rows={3} value={value} onChange={event => onChange(event.target.value)} aria-describedby="base-legal-help base-legal-count" />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p id="base-legal-help" className="text-xs leading-5 text-muted-foreground">Edite só se houver norma específica. Em branco, sai o texto padrão.</p>
        <Counter id="base-legal-count" length={value.length} />
      </div>
    </> : <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">{value}</p>}
  </div>;
}

export type SummaryRow = { label: string; value: string | null | undefined; empty?: string; note?: string };

/** Espelha os campos na hora. O que sai por padrão ou em branco aparece mais claro. */
export function DocumentSummary({ risk, rows }: { risk: string | null; rows: SummaryRow[] }) {
  const code = asRiskCode(risk);
  return <dl className="divide-y rounded-xl border bg-muted/30 px-4 text-sm">
    <Row label="Risco">{code ? <RiskBadge risk={code} /> : <span className="font-normal text-muted-foreground">{risk || 'Não informado'}</span>}</Row>
    {rows.map(({ label, value, empty = 'Em branco', note }) => <Row key={label} label={label}>
      {value ? value : <span className="font-normal text-muted-foreground">{empty}</span>}
      {note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}
    </Row>)}
  </dl>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-w-0 items-start justify-between gap-4 py-2.5"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium [overflow-wrap:anywhere]">{children}</dd></div>;
}

/** Bloqueado, o botão diz o que falta logo ao lado. */
export function GenerateAction({ missing, disabled, onClick, children }: { missing: string[]; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">
    <Button disabled={disabled || missing.length > 0} aria-describedby="generate-missing" onClick={onClick}>{children}</Button>
    <p id="generate-missing" role="status" className="text-sm text-muted-foreground">{missing.length > 0 && `Falta ${missing.join(' e ')}.`}</p>
  </div>;
}
