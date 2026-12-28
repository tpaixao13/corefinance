import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import type { DefinicaoFluxo } from './fluxo.definicao';

@Entity('fluxo_atendimento')
export class FluxoAtendimento {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 120 })
  nome: string;

  @Column({ type: 'jsonb' })
  rascunho: DefinicaoFluxo;

  /** Versão que o robô usa; só muda ao publicar */
  @Column({ type: 'jsonb', nullable: true })
  publicado: DefinicaoFluxo | null;

  @Column({ default: false })
  ativo: boolean;

  @Column({ name: 'publicado_em', type: 'timestamptz', nullable: true })
  publicadoEm: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
