// Mesmo formato de backend/src/modules/chatbot/fluxo.definicao.ts
export type TipoNo = 'inicio' | 'mensagem' | 'menu' | 'horario' | 'transferir' | 'encerrar';

export interface OpcaoMenu {
  id: string;
  titulo: string;
}

export interface DadosNo {
  texto: string;
  opcoes: OpcaoMenu[];
  dias: number[];
  inicio: string;
  fim: string;
  timeId: number | null;
}

export interface NoFluxo extends DadosNo {
  id: string;
  tipo: TipoNo;
  x: number;
  y: number;
}

export interface LigacaoFluxo {
  de: string;
  saida: string;
  para: string;
}

export interface DefinicaoFluxo {
  nos: NoFluxo[];
  ligacoes: LigacaoFluxo[];
}

export interface FluxoResumo {
  id: string;
  nome: string;
  ativo: boolean;
  publicadoEm: string | null;
  updatedAt: string;
}

export interface Fluxo extends FluxoResumo {
  rascunho: DefinicaoFluxo;
  publicado: DefinicaoFluxo | null;
}
