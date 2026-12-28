import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fluxosApi } from '../api/fluxos';
import type { DefinicaoFluxo } from '../types/fluxos';

export function useFluxos() {
  return useQuery({ queryKey: ['fluxos'], queryFn: fluxosApi.listar });
}

export function useFluxo(id: string) {
  return useQuery({
    queryKey: ['fluxos', id],
    queryFn: () => fluxosApi.buscar(id),
    // O editor guarda as alterações na tela: recarregar em segundo plano não ajudaria
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
}

function useAcao<T, R>(acao: (dados: T) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: acao,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fluxos'], exact: true }),
  });
}

export const useCriarFluxo = () => useAcao(fluxosApi.criar);
export const usePublicarFluxo = () => useAcao(fluxosApi.publicar);
export const useDesativarFluxo = () => useAcao(fluxosApi.desativar);
export const useExcluirFluxo = () => useAcao(fluxosApi.excluir);
export const useSalvarFluxo = () =>
  useAcao(({ id, nome, definicao }: { id: string; nome: string; definicao: DefinicaoFluxo }) =>
    fluxosApi.salvar(id, nome, definicao),
  );
