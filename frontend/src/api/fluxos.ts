import { api } from './client';
import type { DefinicaoFluxo, Fluxo, FluxoResumo } from '../types/fluxos';

const BASE = '/chatbot/fluxos';

export const fluxosApi = {
  listar: () => api.get<FluxoResumo[]>(BASE).then((r) => r.data),
  buscar: (id: string) => api.get<Fluxo>(`${BASE}/${id}`).then((r) => r.data),
  criar: (nome: string) => api.post<Fluxo>(BASE, { nome }).then((r) => r.data),
  salvar: (id: string, nome: string, definicao: DefinicaoFluxo) =>
    api.put<Fluxo>(`${BASE}/${id}`, { nome, definicao }).then((r) => r.data),
  publicar: (id: string) => api.post<Fluxo>(`${BASE}/${id}/publicar`).then((r) => r.data),
  desativar: (id: string) => api.post<Fluxo>(`${BASE}/${id}/desativar`).then((r) => r.data),
  excluir: (id: string) => api.delete(`${BASE}/${id}`).then(() => undefined),
};
