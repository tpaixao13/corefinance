/** Mensagens de erro devolvidas pela API (uma por problema). */
export function mensagensErro(erro: unknown, padrao: string): string[] {
  const msg = (erro as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg;
  return [msg ?? padrao];
}

export function mensagemErro(erro: unknown, padrao: string): string {
  return mensagensErro(erro, padrao).join(', ');
}
