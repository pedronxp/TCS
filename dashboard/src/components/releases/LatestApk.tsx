import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { formatApkSize, groupReleaseNotes, parseReleaseNotes, safeApkUrl } from '@/lib/releaseNotes';

export interface LatestApkInfo {
  version: string;
  versionCode: number | null;
  apkUrl: string | null;
  sizeBytes: number | null;
  publishedAt: string | null;
  /** Esta própria versão é a mínima exigida. */
  mandatory: boolean;
  /** Menor versão que o aplicativo aceita; nulo quando nada é exigido. */
  minimumVersion: string | null;
  changelog: string;
}

function formatDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('pt-BR');
}

/** APK mais recente em destaque. Antes de baixar, mostra as novidades da versão. */
export function LatestApk({ info }: { info: LatestApkInfo | null }) {
  const [open, setOpen] = useState(false);
  const url = safeApkUrl(info?.apkUrl);

  if (!info || !info.version) {
    return (
      <Card className="shadow-none">
        <CardContent className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
          <Smartphone className="h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="text-[17px] font-bold text-foreground">Aplicativo mais recente</h2>
            <p className="mt-1">Nenhum APK foi publicado ainda.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const date = formatDate(info.publishedAt);
  const size = formatApkSize(info.sizeBytes);
  const details = [date && `Publicado em ${date}`, size, info.versionCode ? `Build ${info.versionCode}` : null].filter(Boolean).join(' · ');

  return (
    <>
      <Card className="shadow-none" aria-labelledby="latest-apk-title">
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="latest-apk-title" className="text-[17px] font-bold leading-6">Aplicativo mais recente</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[22px] font-bold leading-7">{info.version}</span>
                {info.mandatory ? <Badge variant="warning">Atualização obrigatória</Badge> : <Badge variant="success">Disponível</Badge>}
              </div>
              {details ? <p className="mt-1 text-[13px] text-muted-foreground">{details}</p> : null}
              {info.minimumVersion ? <p className="mt-1 text-[13px] text-muted-foreground">Versão mínima exigida: {info.minimumVersion}</p> : null}
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <Button type="button" onClick={() => setOpen(true)} disabled={!url} className="w-full sm:w-auto">
              <Download />Baixar APK
            </Button>
            {!url ? <p className="text-xs text-muted-foreground">O arquivo desta versão ainda não está disponível.</p> : null}
          </div>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novidades da versão {info.version}</DialogTitle>
            <DialogDescription>{details || 'Confira o que mudou antes de baixar.'}</DialogDescription>
          </DialogHeader>
          <ReleaseNotesList changelog={info.changelog} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
            {url ? (
              <Button asChild>
                <a href={url} rel="noopener noreferrer" onClick={() => setOpen(false)}><Download />Baixar APK {info.version}</a>
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Novidades agrupadas (novidades, melhorias, correções), em linguagem simples. */
export function ReleaseNotesList({ changelog }: { changelog: string }) {
  const groups = groupReleaseNotes(parseReleaseNotes(changelog));
  if (!groups.length) {
    return <p className="rounded-xl bg-secondary p-4 text-sm text-muted-foreground">Esta versão não tem novidades registradas.</p>;
  }
  return (
    <div className="max-h-[50vh] space-y-5 overflow-y-auto pr-1">
      {groups.map((group) => (
        <section key={group.kind} aria-label={group.label}>
          <h3 className="text-sm font-bold">{group.label}</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6">
            {group.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
