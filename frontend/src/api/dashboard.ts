import { api } from './client';
import type { ResumoContaPeriodo, ResumoEmpresa, ResumoReal, ResumoPrevisao, PontoFluxoCaixa, Simulacao } from '../types';

export const dashboardApi = {
  resumoConta: (contaId: string, dataInicio?: string, dataFim?: string) =>
    api
      .get<ResumoContaPeriodo>(`/dashboard/conta/${contaId}`, {
        params: { dataInicio, dataFim },
      })
      .then((r) => r.data),

  resumoEmpresa: (dataInicio?: string, dataFim?: string) =>
    api
      .get<ResumoEmpresa>('/dashboard/empresa', { params: { dataInicio, dataFim } })
      .then((r) => r.data),

  resumoTodasEmpresas: () =>
    api.get<ResumoEmpresa[]>('/dashboard/empresas').then((r) => r.data),

  evolucaoSaldo: (contaId: string, meses = 6) =>
    api
      .get<{ mes: string; entradas: number; saidas: number }[]>(
        `/dashboard/conta/${contaId}/evolucao`,
        { params: { meses } },
      )
      .then((r) => r.data),

  resumoReal: (dataInicio?: string, dataFim?: string) =>
    api
      .get<ResumoReal>('/dashboard/real', { params: { dataInicio, dataFim } })
      .then((r) => r.data),

  resumoPrevisao: () =>
    api.get<ResumoPrevisao>('/dashboard/previsao').then((r) => r.data),

  fluxoCaixa: () =>
    api.get<PontoFluxoCaixa[]>('/dashboard/fluxo-caixa').then((r) => r.data),

  simulacao: (dataFim: string) =>
    api.get<Simulacao>('/dashboard/simulacao', { params: { dataFim } }).then((r) => r.data),
};
