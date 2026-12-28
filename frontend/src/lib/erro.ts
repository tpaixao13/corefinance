/** Extrai a mensagem de erro devolvida pela API. */
export function mensagemErro(erro: unknown, padrao: string): string {
  const msg = (erro as { response?: { data?: { message?: string | string[] } } })?.response?.data
    ?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return msg ?? padrao;
}
