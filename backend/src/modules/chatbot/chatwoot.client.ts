import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OpcaoMenu } from './fluxo.definicao';

export interface ConversaRef {
  contaChatwoot: number;
  conversaId: number;
}

/** Chamadas à API do Chatwoot feitas com o token do robô. */
@Injectable()
export class ChatwootClient {
  constructor(private readonly config: ConfigService) {}

  private async chamar(
    metodo: 'GET' | 'POST',
    conversa: ConversaRef,
    caminho: string,
    corpo?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const base = this.config.get<string>('CHATWOOT_URL', 'http://127.0.0.1:3001').replace(/\/+$/, '');
    const token = this.config.get<string>('CHATWOOT_BOT_TOKEN');
    if (!token) throw new Error('CHATWOOT_BOT_TOKEN não configurado');

    const res = await fetch(
      `${base}/api/v1/accounts/${conversa.contaChatwoot}/conversations/${conversa.conversaId}${caminho}`,
      {
        method: metodo,
        headers: { 'Content-Type': 'application/json', api_access_token: token },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`Chatwoot respondeu ${res.status} em ${metodo} ${caminho || '/'}`);
    return (await res.json().catch(() => ({}))) as Record<string, unknown>;
  }

  async enviarTexto(conversa: ConversaRef, texto: string): Promise<void> {
    await this.chamar('POST', conversa, '/messages', { content: texto, message_type: 'outgoing' });
  }

  /** Envia os botões e devolve o id da mensagem, usado para reconhecer o clique. */
  async enviarMenu(conversa: ConversaRef, texto: string, opcoes: OpcaoMenu[]): Promise<string | null> {
    const msg = await this.chamar('POST', conversa, '/messages', {
      content: texto,
      message_type: 'outgoing',
      content_type: 'input_select',
      content_attributes: { items: opcoes.map((o) => ({ title: o.titulo, value: o.id })) },
    });
    return msg.id == null ? null : String(msg.id as number);
  }

  /** Mensagem que só os atendentes veem. */
  async enviarNota(conversa: ConversaRef, texto: string): Promise<void> {
    await this.chamar('POST', conversa, '/messages', {
      content: texto,
      message_type: 'outgoing',
      private: true,
    });
  }

  /** A API troca a lista inteira de etiquetas, então as atuais são mantidas na nova lista. */
  async adicionarEtiquetas(conversa: ConversaRef, etiquetas: string[]): Promise<void> {
    const atuais = (await this.chamar('GET', conversa, '/labels')).payload;
    const labels = [...new Set([...(Array.isArray(atuais) ? (atuais as string[]) : []), ...etiquetas])];
    await this.chamar('POST', conversa, '/labels', { labels });
  }

  async atribuirTime(conversa: ConversaRef, timeId: number): Promise<void> {
    await this.chamar('POST', conversa, '/assignments', { team_id: timeId });
  }

  async mudarStatus(conversa: ConversaRef, status: 'open' | 'resolved'): Promise<void> {
    await this.chamar('POST', conversa, '/toggle_status', { status });
  }

  async statusAtual(conversa: ConversaRef): Promise<string | undefined> {
    return (await this.chamar('GET', conversa, '')).status as string | undefined;
  }
}
