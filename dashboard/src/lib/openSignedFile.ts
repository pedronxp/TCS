// Abre PDF e imagem com o endereço do próprio site (blob:) em vez do endereço do armazenamento.
// Só estes tipos: um blob roda com a origem do site, então HTML ou SVG enviado por alguém não pode entrar aqui.
const SAFE_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

/** Chame direto no clique: a aba abre na hora e o arquivo entra nela depois. Devolve false se o navegador bloqueou. */
export function openFileTab(): Window | null {
  const popup = window.open('', '_blank');
  if (popup) {
    popup.opener = null;
    popup.document.title = 'Abrindo documento…';
  }
  return popup;
}

export async function showSignedFile(popup: Window, signedUrl: string): Promise<void> {
  try {
    const response = await fetch(signedUrl, { credentials: 'omit' });
    if (!response.ok) throw new Error(`file_${response.status}`);
    const blob = await response.blob();
    const type = blob.type.split(';')[0].trim().toLowerCase();
    if (!SAFE_TYPES.has(type)) throw new Error('file_type');
    const objectUrl = URL.createObjectURL(blob);
    popup.location.href = objectUrl;
    // O visualizador ainda lê o arquivo depois de abrir (baixar, imprimir).
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10 * 60_000);
  } catch {
    // Sem a cópia local, o link autorizado continua abrindo o documento.
    popup.location.href = signedUrl;
  }
}
