import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ChatbotWebhookController } from './chatbot-webhook.controller';
import { ChatwootClient } from './chatwoot.client';
import { FluxoAtendimento } from './fluxo-atendimento.entity';
import { FluxoSessao } from './fluxo-sessao.entity';
import { FluxosController } from './fluxos.controller';
import { FluxosService } from './fluxos.service';
import { MotorFluxoService } from './motor-fluxo.service';

@Module({
  imports: [TypeOrmModule.forFeature([FluxoAtendimento, FluxoSessao]), AuditoriaModule],
  controllers: [ChatbotWebhookController, FluxosController],
  providers: [ChatwootClient, FluxosService, MotorFluxoService],
})
export class ChatbotModule {}
