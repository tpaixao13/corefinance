import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import * as crypto from 'crypto';
import { MotorFluxoService } from './motor-fluxo.service';

const VALIDADE_SEGUNDOS = 5 * 60;

/** Recebe os eventos do Chatwoot. Não usa JWT: a autenticação é a assinatura HMAC do webhook. */
@Controller('chatbot/webhook')
export class ChatbotWebhookController {
  constructor(
    private readonly config: ConfigService,
    private readonly motor: MotorFluxoService,
  ) {}

  @Post()
  @HttpCode(200)
  receber(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-chatwoot-timestamp') timestamp?: string,
    @Headers('x-chatwoot-signature') assinatura?: string,
  ) {
    if (!this.assinaturaValida(req.rawBody, timestamp, assinatura)) {
      throw new UnauthorizedException('Assinatura inválida');
    }
    // Responde logo: o Chatwoot espera só alguns segundos
    void this.motor.receber(req.body);
    return { ok: true };
  }

  private assinaturaValida(corpo?: Buffer, timestamp?: string, assinatura?: string): boolean {
    const segredo = this.config.get<string>('CHATWOOT_BOT_SECRET');
    if (!segredo || !corpo || !timestamp || !assinatura || !/^\d+$/.test(timestamp)) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > VALIDADE_SEGUNDOS) return false;

    const esperada = Buffer.from(
      'sha256=' +
        crypto.createHmac('sha256', segredo).update(`${timestamp}.`).update(corpo).digest('hex'),
    );
    const recebida = Buffer.from(assinatura);
    return esperada.length === recebida.length && crypto.timingSafeEqual(esperada, recebida);
  }
}
