import { Clock, Headset, ListChecks, MessageSquare, Play, CircleCheck, type LucideIcon } from 'lucide-react';
import type { Edge, Node } from '@xyflow/react';
import type { DadosNo, DefinicaoFluxo, TipoNo } from '../../types/fluxos';

export type NoTela = Node<DadosNo & Record<string, unknown>, TipoNo>;

interface InfoTipo {
  nome: string;
  descricao: string;
  icone: LucideIcon;
  cor: string;
}

export const TIPOS: Record<TipoNo, InfoTipo> = {
  inicio: { nome: 'Início', descricao: 'Onde a conversa começa', icone: Play, cor: 'bg-slate-600' },
  mensagem: { nome: 'Mensagem', descricao: 'Envia um texto', icone: MessageSquare, cor: 'bg-blue-600' },
  menu: { nome: 'Menu', descricao: 'Mostra botões e espera a escolha', icone: ListChecks, cor: 'bg-violet-600' },
  horario: { nome: 'Horário', descricao: 'Separa dentro e fora do atendimento', icone: Clock, cor: 'bg-amber-600' },
  transferir: { nome: 'Transferir', descricao: 'Passa para um time ou atendente', icone: Headset, cor: 'bg-emerald-600' },
  encerrar: { nome: 'Encerrar', descricao: 'Marca a conversa como resolvida', icone: CircleCheck, cor: 'bg-rose-600' },
};

export const TIPOS_DA_PALETA: TipoNo[] = ['mensagem', 'menu', 'horario', 'transferir', 'encerrar'];

export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Tipo de dado usado ao arrastar um bloco da paleta para a tela */
export const MIME_BLOCO = 'application/x-corefinance-bloco';

export function novoId(prefixo: string): string {
  return `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function novoNo(tipo: TipoNo, position: { x: number; y: number }): NoTela {
  const data: DadosNo = { texto: '', opcoes: [], dias: [], inicio: '', fim: '', timeId: null };
  if (tipo === 'menu') data.opcoes = [{ id: novoId('op'), titulo: 'Opção 1' }];
  if (tipo === 'horario') Object.assign(data, { dias: [1, 2, 3, 4, 5], inicio: '09:00', fim: '18:00' });
  return { id: novoId(tipo), type: tipo, position, data: { ...data } };
}

export function paraTela(def: DefinicaoFluxo): { nodes: NoTela[]; edges: Edge[] } {
  return {
    nodes: def.nos.map(({ id, tipo, x, y, ...dados }) => ({
      id,
      type: tipo,
      position: { x, y },
      data: { ...dados },
      deletable: tipo !== 'inicio',
    })),
    edges: def.ligacoes.map((l) => ligacao(l.de, l.saida, l.para)),
  };
}

export function ligacao(de: string, saida: string, para: string): Edge {
  return { id: `${de}:${saida}`, source: de, sourceHandle: saida, target: para, type: 'smoothstep' };
}

export function paraDefinicao(nodes: NoTela[], edges: Edge[]): DefinicaoFluxo {
  return {
    nos: nodes.map((n) => ({
      id: n.id,
      tipo: n.type as TipoNo,
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
      texto: n.data.texto,
      opcoes: n.data.opcoes,
      dias: n.data.dias,
      inicio: n.data.inicio,
      fim: n.data.fim,
      timeId: n.data.timeId,
    })),
    ligacoes: edges.map((e) => ({ de: e.source, saida: e.sourceHandle ?? 'proximo', para: e.target })),
  };
}
