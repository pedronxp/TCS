/**
 * Nome da cidade como pasta do arquivo. O Storage recusa acento no caminho
 * ("Dona Eusébia" devolvia erro 400), então sai sem acento e sem símbolo.
 */
export function storageFolder(name: string | null | undefined): string {
  const folder = (name ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 _-]/g, '_')
    .trim();
  return folder || 'geral';
}
