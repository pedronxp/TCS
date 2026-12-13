/** Confere o tamanho e os dígitos verificadores de um CPF. */
export function cpfValido(cpf: string): boolean {
  const digitos = cpf.replace(/\D/g, '');
  if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false;
  return [9, 10].every(tamanho => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(digitos[i]) * (tamanho + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(digitos[tamanho]);
  });
}
