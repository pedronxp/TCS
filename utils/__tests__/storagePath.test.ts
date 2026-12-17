import { storageFolder } from '../../supabase/functions/_shared/storagePath';

describe('storageFolder', () => {
  it('tira o acento, que o Storage recusa', () => {
    expect(storageFolder('Dona Eusébia')).toBe('Dona Eusebia');
    expect(storageFolder('São Sebastião da Vargem Alegre')).toBe('Sao Sebastiao da Vargem Alegre');
    expect(storageFolder('Ubá')).toBe('Uba');
  });
  it('não muda a pasta de quem já funcionava', () => {
    expect(storageFolder('Cataguases')).toBe('Cataguases');
  });
  it('não deixa sair da pasta nem ficar vazia', () => {
    expect(storageFolder('../a/b')).toBe('___a_b');
    expect(storageFolder("Pingo-d'Água")).toBe('Pingo-d_Agua');
    expect(storageFolder('  ')).toBe('geral');
    expect(storageFolder(null)).toBe('geral');
  });
});
