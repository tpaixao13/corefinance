import {
  CalendarOff,
  CircleCheck,
  Clock,
  GitBranch,
  Headset,
  ListChecks,
  MessageCircleQuestion,
  MessageSquare,
  NotebookPen,
  Play,
  Tag,
  Timer,
  type LucideIcon,
} from 'lucide-react';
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
  pergunta: {
    nome: 'Pergunta',
    descricao: 'O cliente digita a resposta, que fica guardada',
    icone: MessageCircleQuestion,
    cor: 'bg-indigo-600',
  },
  condicao: { nome: 'Condição', descricao: 'Escolhe o caminho pela resposta do cliente', icone: GitBranch, cor: 'bg-orange-600' },
  horario: { nome: 'Verificar horário', descricao: 'Separa dentro e fora do atendimento', icone: Clock, cor: 'bg-amber-600' },
  feriado: { nome: 'Verificar feriado', descricao: 'Desvia nas datas sem atendimento', icone: CalendarOff, cor: 'bg-cyan-700' },
  atraso: { nome: 'Atraso', descricao: 'Espera alguns segundos antes de continuar', icone: Timer, cor: 'bg-teal-600' },
  etiqueta: { nome: 'Etiqueta', descricao: 'Marca a conversa por assunto', icone: Tag, cor: 'bg-pink-600' },
  nota: { nome: 'Anotação interna', descricao: 'Recado que só os atendentes veem', icone: NotebookPen, cor: 'bg-fuchsia-700' },
  transferir: { nome: 'Transferir', descricao: 'Passa para um time ou atendente', icone: Headset, cor: 'bg-emerald-600' },
  encerrar: { nome: 'Encerrar', descricao: 'Marca a conversa como resolvida', icone: CircleCheck, cor: 'bg-rose-600' },
};

export const PALETA: { titulo: string; tipos: TipoNo[] }[] = [
  { titulo: 'Conversa', tipos: ['mensagem', 'menu', 'pergunta'] },
  { titulo: 'Roteamento', tipos: ['condicao', 'transferir', 'encerrar'] },
  { titulo: 'Tempo e espera', tipos: ['horario', 'feriado', 'atraso'] },
  { titulo: 'Dados da conversa', tipos: ['etiqueta', 'nota'] },
];

export const TIPOS_DA_PALETA: TipoNo[] = PALETA.flatMap((g) => g.tipos);

const DADOS_VAZIOS: DadosNo = {
  texto: '',
  opcoes: [],
  dias: [],
  inicio: '',
  fim: '',
  timeId: null,
  esperaMin: 0,
  variavel: '',
  operador: 'contem',
  valor: '',
  datas: [],
  segundos: 0,
  etiquetas: [],
};

/** Saídas de cada bloco, na ordem em que aparecem. Mesma regra de saidasDo no backend. */
export function saidasDoBloco(tipo: TipoNo, d: DadosNo): { id: string; rotulo: string }[] {
  const semResposta = d.esperaMin > 0 ? [{ id: 'sem_resposta', rotulo: 'Sem resposta' }] : [];
  switch (tipo) {
    case 'menu':
      return [...d.opcoes.map((o) => ({ id: o.id, rotulo: o.titulo || '(sem nome)' })), ...semResposta];
    case 'pergunta':
      return [{ id: 'proximo', rotulo: 'Respondeu' }, ...semResposta];
    case 'condicao':
      return [
        { id: 'sim', rotulo: 'Sim' },
        { id: 'nao', rotulo: 'Não' },
      ];
    case 'horario':
      return [
        { id: 'dentro', rotulo: 'Dentro do horário' },
        { id: 'fora', rotulo: 'Fora do horário' },
      ];
    case 'feriado':
      return [
        { id: 'feriado', rotulo: 'É feriado' },
        { id: 'normal', rotulo: 'Não é feriado' },
      ];
    case 'transferir':
    case 'encerrar':
      return [];
    default:
      return [{ id: 'proximo', rotulo: 'Próximo' }];
  }
}

export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** Tipo de dado usado ao arrastar um bloco da paleta para a tela */
export const MIME_BLOCO = 'application/x-corefinance-bloco';

export function novoId(prefixo: string): string {
  return `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function novoNo(tipo: TipoNo, position: { x: number; y: number }): NoTela {
  const data: DadosNo = { ...DADOS_VAZIOS };
  if (tipo === 'menu') data.opcoes = [{ id: novoId('op'), titulo: 'Opção 1' }];
  if (tipo === 'horario') Object.assign(data, { dias: [1, 2, 3, 4, 5], inicio: '09:00', fim: '18:00' });
  if (tipo === 'pergunta') data.variavel = 'resposta';
  if (tipo === 'atraso') data.segundos = 2;
  return { id: novoId(tipo), type: tipo, position, data: { ...data } };
}

/**
 * Copia blocos com ids novos, deslocados para não cobrir os originais. As ligações entre os
 * blocos copiados vão junto; as que saem do grupo ficam só no original. O Início não é copiado.
 */
export function copiarBlocos(
  originais: NoTela[],
  ligacoes: Edge[],
  desloca: number,
): { nodes: NoTela[]; edges: Edge[] } {
  const idNovo = new Map<string, string>(); // blocos e opções de menu
  const nodes = originais
    .filter((n) => n.type !== 'inicio')
    .map((n) => {
      const id = novoId(n.type!);
      idNovo.set(n.id, id);
      const opcoes = n.data.opcoes.map((o) => {
        const opId = novoId('op');
        idNovo.set(o.id, opId);
        return { ...o, id: opId };
      });
      return {
        id,
        type: n.type,
        position: { x: n.position.x + desloca, y: n.position.y + desloca },
        data: { ...n.data, opcoes },
        selected: true,
      };
    });
  const edges = ligacoes.flatMap((e) => {
    const de = idNovo.get(e.source);
    const para = idNovo.get(e.target);
    if (!de || !para) return [];
    const saida = e.sourceHandle ?? 'proximo';
    return [ligacao(de, idNovo.get(saida) ?? saida, para)];
  });
  return { nodes, edges };
}

export function paraTela(def: DefinicaoFluxo): { nodes: NoTela[]; edges: Edge[] } {
  return {
    nodes: def.nos.map(({ id, tipo, x, y, ...dados }) => ({
      id,
      type: tipo,
      position: { x, y },
      // Fluxos salvos antes de um bloco ganhar campos novos recebem os valores padrão
      data: { ...DADOS_VAZIOS, ...dados },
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
      esperaMin: n.data.esperaMin,
      variavel: n.data.variavel,
      operador: n.data.operador,
      valor: n.data.valor,
      datas: n.data.datas,
      segundos: n.data.segundos,
      etiquetas: n.data.etiquetas,
    })),
    ligacoes: edges.map((e) => ({ de: e.source, saida: e.sourceHandle ?? 'proximo', para: e.target })),
  };
}
