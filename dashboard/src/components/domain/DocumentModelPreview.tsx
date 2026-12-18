import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/Skeleton';
import type { DocumentModel } from '@/lib/documentModels';
import { cn } from '@/lib/utils';

const A4 = { short: 794, long: 1123 };
/** A margem do papel só existe na impressão; sem isto o texto encosta na borda da prévia. */
const PAPER_CSS = '<style>@media screen{html{background:#fff;overflow:hidden}body{padding:51px 60px 76px!important}}</style>';

/** Folha do documento na largura disponível: só o topo (miniatura) ou o texto inteiro. */
export function DocumentModelPreview({ model, thumbnail = false, className }: { model: DocumentModel; thumbnail?: boolean; className?: string }) {
  const preview = useQuery({ queryKey: ['document-model-preview', model.id], queryFn: model.preview, staleTime: Infinity, retry: false });
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const data = preview.data;
  const landscape = Boolean(data && 'html' in data && data.landscape);
  const paperWidth = landscape ? A4.long : A4.short;
  const paperHeight = landscape ? A4.short : A4.long;
  const scale = width / paperWidth;
  const height = thumbnail ? paperHeight : Math.max(paperHeight, contentHeight);

  return (
    <div ref={box} className={cn('relative w-full overflow-hidden bg-white', thumbnail && 'aspect-square', className)}>
      {preview.isPending && <Skeleton className={cn('w-full rounded-none', thumbnail ? 'absolute inset-0' : 'h-[60vh]')} />}
      {preview.isError && <p role="alert" className="p-6 text-center text-sm text-destructive-ink">Não foi possível montar esta prévia.</p>}
      {data && 'images' in data && (thumbnail ? data.images.slice(0, 1) : data.images).map((src, index) => (
        <img key={src} src={src} alt={thumbnail ? '' : `${model.name}, página ${index + 1}`} className="block w-full border-b border-hairline last:border-0" />
      ))}
      {data && 'html' in data && width > 0 && (
        <div style={{ height: height * scale }}>
          {/* Sem allow-scripts nada dentro do documento roda; allow-same-origin só mede a altura e imprime. */}
          <iframe
            title={thumbnail ? `Miniatura: ${model.name}` : `Prévia: ${model.name}`}
            sandbox="allow-same-origin allow-modals"
            srcDoc={data.html.replace('</head>', `${PAPER_CSS}</head>`)}
            tabIndex={thumbnail ? -1 : undefined}
            aria-hidden={thumbnail || undefined}
            onLoad={thumbnail ? undefined : (event) => setContentHeight(event.currentTarget.contentDocument?.documentElement.scrollHeight ?? 0)}
            className={cn('max-w-none origin-top-left border-0', thumbnail && 'pointer-events-none')}
            style={{ width: paperWidth, height, transform: `scale(${scale})` }}
          />
        </div>
      )}
    </div>
  );
}
