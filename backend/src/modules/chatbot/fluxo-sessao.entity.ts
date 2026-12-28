import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import type { DefinicaoFluxo } from './fluxo.definicao';

/** Ponto do fluxo em que cada conversa do Chatwoot está. */
@Entity('fluxo_sessao')
@Unique('uq_fluxo_sessao_conversa', ['contaChatwoot', 'conversaId'])
export class FluxoSessao {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'conta_chatwoot', type: 'int' })
  contaChatwoot: number;

  @Column({ name: 'conversa_id', type: 'int' })
  conversaId: number;

  @Column({ type: 'jsonb' })
  definicao: DefinicaoFluxo;

  @Column({ name: 'no_atual', type: 'varchar', length: 60, nullable: true })
  noAtual: string | null;

  @Column({ name: 'menu_mensagem_id', type: 'varchar', length: 30, nullable: true })
  menuMensagemId: string | null;

  @Column({ type: 'int', default: 0 })
  tentativas: number;

  @Column({ default: true })
  ativa: boolean;

  @Column({ name: 'nome_contato', type: 'varchar', length: 200, nullable: true })
  nomeContato: string | null;

  /** Respostas do cliente aos blocos Pergunta */
  @Column({ type: 'jsonb', default: {} })
  variaveis: Record<string, string>;

  /** Quando a espera pela resposta do cliente termina; nulo = espera sem limite */
  @Column({ name: 'espera_ate', type: 'timestamptz', nullable: true })
  esperaAte: Date | null;

  /** O lembrete de inatividade já foi enviado nesta espera */
  @Column({ default: false })
  lembrado: boolean;

  /** Últimas mensagens processadas, para ignorar reenvios do webhook */
  @Column({ type: 'jsonb', default: [] })
  eventos: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
