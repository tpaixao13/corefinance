import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatwootClient, ConversaRef } from './chatwoot.client';
import { FluxoAtendimento } from './fluxo-atendimento.entity';
import { FluxoSessao } from './fluxo-sessao.entity';
import { NoFluxo, dentroDoHorario, opcaoEscolhida, proximoNo } from './fluxo.definicao';

type Evento = ConversaRef &
  (
    | { tipo: 'mensagem'; id: string; texto: string; status: string; nome: string | null }
    | { tipo: 'escolha'; id: string; mensagemId: string; valor: string; status: string }
    | { tipo: 'humano' }
  );

const MAX_PASSOS = 50;
const MAX_TENTATIVAS = 2;
const TEXTO_OPCAO_INVALIDA = 'Não entendi. Escolha uma das opções abaixo, por favor.';
const TEXTO_CHAMAR_ATENDENTE = 'Vou chamar um atendente para ajudar você.';

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
/** Traduz o webhook do Chatwoot. Retorna null para o que o robô deve ignorar. */
export function interpretarWebhook(p: any): Evento | null {
  const conversa = String(p?.event ?? '').startsWith('message_') ? p?.conversation : p;
  const ref = { contaChatwoot: Number(p?.account?.id), conversaId: Number(conversa?.id) };
  if (!Number.isInteger(ref.contaChatwoot) || !Number.isInteger(ref.conversaId)) return null;
  const status = String(conversa?.status ?? '');

  switch (p.event) {
    case 'message_created':
      if (p.message_type !== 'incoming' || p.private) return null;
      return {
        ...ref,
        tipo: 'mensagem',
        id: `m${p.id}`,
        texto: String(p.content ?? ''),
        status,
        nome: typeof p.sender?.name === 'string' ? p.sender.name : null,
      };
    case 'message_updated': {
      const valor = p.content_attributes?.submitted_values?.[0]?.value;
      if (p.content_type !== 'input_select' || valor == null) return null;
      return {
        ...ref,
        tipo: 'escolha',
        id: `e${p.id}`,
        mensagemId: String(p.id),
        valor: String(valor),
        status,
      };
    }
    case 'conversation_opened':
    case 'conversation_resolved':
      return { ...ref, tipo: 'humano' };
    default:
      return null;
  }
}
/* eslint-enable */

/**
 * Executa os fluxos publicados. As mensagens de uma mesma conversa são processadas em fila,
 * na memória deste processo: rodar mais de uma instância do backend exigiria uma trava no banco.
 */
@Injectable()
export class MotorFluxoService {
  private readonly logger = new Logger(MotorFluxoService.name);
  private readonly filas = new Map<string, Promise<void>>();

  constructor(
    @InjectRepository(FluxoAtendimento)
    private readonly fluxoRepo: Repository<FluxoAtendimento>,
    @InjectRepository(FluxoSessao)
    private readonly sessaoRepo: Repository<FluxoSessao>,
    private readonly chatwoot: ChatwootClient,
  ) {}

  /** Enfileira o evento. A promessa só é usada nos testes: o webhook responde sem esperar. */
  receber(payload: unknown): Promise<void> {
    const evento = interpretarWebhook(payload);
    if (!evento) return Promise.resolve();

    const chave = `${evento.contaChatwoot}:${evento.conversaId}`;
    const tarefa = (this.filas.get(chave) ?? Promise.resolve()).then(() => this.processar(evento));
    this.filas.set(chave, tarefa);
    void tarefa.finally(() => {
      if (this.filas.get(chave) === tarefa) this.filas.delete(chave);
    });
    return tarefa;
  }

  /** Nunca lança: se algo falhar, a conversa vai para um atendente. */
  private async processar(evento: Evento): Promise<void> {
    const ref = { contaChatwoot: evento.contaChatwoot, conversaId: evento.conversaId };
    try {
      await this.tratar(evento, ref);
    } catch (err) {
      this.logger.error(`Conversa ${ref.conversaId}: falha no fluxo — ${(err as Error).message}`);
      await this.sessaoRepo.update(ref, { ativa: false }).catch(() => undefined);
      await this.chatwoot
        .mudarStatus(ref, 'open')
        .catch((e: Error) => this.logger.error(`Conversa ${ref.conversaId}: não foi aberta — ${e.message}`));
    }
  }

  private async tratar(evento: Evento, ref: ConversaRef): Promise<void> {
    let sessao = await this.sessaoRepo.findOneBy(ref);

    if (evento.tipo === 'humano') {
      if (sessao?.ativa) await this.sessaoRepo.update(sessao.id, { ativa: false });
      return;
    }
    // "pending" é a conversa que está com o robô; nas demais, quem responde é um atendente
    if (evento.status !== 'pending') return;
    if (sessao?.eventos.includes(evento.id)) return;

    if (evento.tipo === 'escolha') {
      // Clique em um menu antigo é ignorado
      if (!sessao?.ativa || sessao.menuMensagemId !== evento.mensagemId) return;
      this.marcarEvento(sessao, evento.id);
      return this.seguirMenu(sessao, evento.valor);
    }

    if (sessao?.ativa) {
      this.marcarEvento(sessao, evento.id);
      return this.responderTexto(sessao, evento.texto);
    }

    // Mensagem enviada enquanto a conversa era transferida ainda chega como "pending"
    if (sessao && (await this.chatwoot.statusAtual(ref)) !== 'pending') return;

    const fluxo = await this.fluxoRepo.findOneBy({ ativo: true });
    const inicio = fluxo?.publicado?.nos.find((n) => n.tipo === 'inicio');
    if (!fluxo?.publicado || !inicio) {
      await this.chatwoot.mudarStatus(ref, 'open'); // sem fluxo no ar, vai direto para um atendente
      return;
    }

    sessao = await this.sessaoRepo.save(
      this.sessaoRepo.create({
        ...(sessao ?? ref),
        definicao: fluxo.publicado,
        noAtual: null,
        menuMensagemId: null,
        tentativas: 0,
        ativa: true,
        nomeContato: evento.nome?.slice(0, 200) ?? null,
        eventos: [...(sessao?.eventos ?? []), evento.id].slice(-20),
      }),
    );
    return this.executar(sessao, inicio);
  }

  private marcarEvento(sessao: FluxoSessao, id: string): void {
    sessao.eventos = [...sessao.eventos, id].slice(-20);
  }

  private async responderTexto(sessao: FluxoSessao, texto: string): Promise<void> {
    const menu = sessao.definicao.nos.find((n) => n.id === sessao.noAtual && n.tipo === 'menu');
    if (!menu) return this.chamarAtendente(sessao);

    const opcao = opcaoEscolhida(menu, texto);
    if (opcao) return this.seguirMenu(sessao, opcao.id);

    sessao.tentativas += 1;
    if (sessao.tentativas >= MAX_TENTATIVAS) return this.chamarAtendente(sessao);
    await this.enviarMenu(sessao, menu, TEXTO_OPCAO_INVALIDA);
  }

  private async seguirMenu(sessao: FluxoSessao, opcaoId: string): Promise<void> {
    const destino = sessao.noAtual && proximoNo(sessao.definicao, sessao.noAtual, opcaoId);
    if (!destino) return this.chamarAtendente(sessao);
    sessao.tentativas = 0;
    return this.executar(sessao, destino);
  }

  /** Percorre os blocos até um menu (espera o cliente) ou o fim do fluxo. */
  private async executar(sessao: FluxoSessao, primeiro: NoFluxo): Promise<void> {
    let no: NoFluxo | undefined = primeiro;

    for (let passo = 0; no && passo < MAX_PASSOS; passo++) {
      const texto = this.preencher(no.texto, sessao);

      switch (no.tipo) {
        case 'inicio':
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'mensagem':
          await this.chatwoot.enviarTexto(sessao, texto);
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'horario':
          no = proximoNo(sessao.definicao, no.id, dentroDoHorario(no, new Date()) ? 'dentro' : 'fora');
          break;
        case 'menu':
          return this.enviarMenu(sessao, no, texto);
        case 'transferir':
          if (texto) await this.chatwoot.enviarTexto(sessao, texto);
          return this.entregarAoAtendente(sessao, no.timeId);
        case 'encerrar':
          if (texto) await this.chatwoot.enviarTexto(sessao, texto);
          await this.finalizar(sessao);
          return this.chatwoot.mudarStatus(sessao, 'resolved');
      }
    }

    return this.chamarAtendente(sessao); // caminho sem saída
  }

  private async enviarMenu(sessao: FluxoSessao, menu: NoFluxo, texto: string): Promise<void> {
    sessao.menuMensagemId = await this.chatwoot.enviarMenu(sessao, texto, menu.opcoes);
    sessao.noAtual = menu.id;
    await this.sessaoRepo.save(sessao);
  }

  private async chamarAtendente(sessao: FluxoSessao): Promise<void> {
    await this.chatwoot.enviarTexto(sessao, TEXTO_CHAMAR_ATENDENTE);
    return this.entregarAoAtendente(sessao, null);
  }

  private async entregarAoAtendente(sessao: FluxoSessao, timeId: number | null): Promise<void> {
    await this.finalizar(sessao);
    if (timeId) {
      // Time errado não pode impedir o atendimento
      await this.chatwoot
        .atribuirTime(sessao, timeId)
        .catch((e: Error) => this.logger.warn(`Time ${timeId} não atribuído — ${e.message}`));
    }
    await this.chatwoot.mudarStatus(sessao, 'open');
  }

  private async finalizar(sessao: FluxoSessao): Promise<void> {
    sessao.ativa = false;
    sessao.noAtual = null;
    sessao.menuMensagemId = null;
    await this.sessaoRepo.save(sessao);
  }

  /** {{nome}} vira o primeiro nome do cliente; sem nome, some junto com a vírgula. */
  private preencher(texto: string, sessao: FluxoSessao): string {
    const nome = sessao.nomeContato?.trim().split(/\s+/)[0];
    return nome
      ? texto.replace(/\{\{\s*nome\s*\}\}/g, () => nome)
      : texto.replace(/,?\s*\{\{\s*nome\s*\}\}/g, '');
  }
}
