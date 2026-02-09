/**
 * Controller de WebHook WhatsApp
 * Recebe eventos da Evolution API
 */

import { Request, Response } from 'express';
import { WhatsAppCommandService } from '../services/whatsapp-command.service';

export const WhatsAppController = {
  /**
   * Webhook que recebe mensagens da Evolution API
   * POST /api/whatsapp/webhook
   */
  async webhook(req: Request, res: Response): Promise<void> {
    try {
      const { event, data } = req.body;

      console.log('[WhatsAppWebhook] Evento recebido:', event);
      console.log('[WhatsAppWebhook] Payload completo:', JSON.stringify(req.body, null, 2));

      // Processar apenas mensagens recebidas (não enviadas por nós)
      if (event === 'messages.upsert') {
        // A mensagem vem diretamente em 'data', não em 'data.messages[0]'
        const message = data;

        console.log('[WhatsAppWebhook] Message object:', JSON.stringify(message, null, 2));

        if (!message) {
          console.log('[WhatsAppWebhook] Nenhuma mensagem encontrada');
          res.status(200).json({ success: true });
          return;
        }

        // Ignorar mensagens enviadas por nós mesmos
        if (message.key?.fromMe) {
          console.log('[WhatsAppWebhook] Mensagem enviada por nós, ignorando');
          res.status(200).json({ success: true });
          return;
        }

        // Extrair informações da mensagem
        const fromNumber = message.key?.remoteJid || '';
        const messageText = message.message?.conversation ||
                           message.message?.extendedTextMessage?.text || '';

        console.log('[WhatsAppWebhook] fromNumber:', fromNumber);
        console.log('[WhatsAppWebhook] messageText:', messageText);

        if (!fromNumber || !messageText) {
          console.log('[WhatsAppWebhook] fromNumber ou messageText vazio');
          res.status(200).json({ success: true });
          return;
        }

        console.log('[WhatsAppWebhook] Processando mensagem de:', fromNumber);
        console.log('[WhatsAppWebhook] Texto:', messageText);

        // Processar comando em background (não bloqueia a resposta)
        WhatsAppCommandService.processMessage(fromNumber, messageText).catch(error => {
          console.error('[WhatsAppWebhook] Erro ao processar mensagem:', error);
        });
      }

      // Sempre retornar 200 para confirmar recebimento
      res.status(200).json({ success: true });
    } catch (error) {
      console.error('[WhatsAppWebhook] Erro:', error);
      res.status(200).json({ success: true }); // Mesmo com erro, confirma recebimento
    }
  },

  /**
   * Endpoint para testar conexão Evolution
   * GET /api/whatsapp/status
   */
  async status(req: Request, res: Response): Promise<void> {
    try {
      const { EvolutionService } = await import('../services/evolution.service');
      const isConnected = await EvolutionService.checkConnection();

      res.json({
        connected: isConnected,
        instance: process.env.EVOLUTION_INSTANCE || 'fincontrol'
      });
    } catch (error) {
      console.error('[WhatsAppController] Erro ao verificar status:', error);
      res.status(500).json({
        error: 'Erro ao verificar status da conexão'
      });
    }
  },

  /**
   * Enviar código de verificação
   * POST /api/whatsapp/send-code
   */
  async sendCode(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      const { whatsappNumber } = req.body;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      if (!whatsappNumber) {
        res.status(400).json({ error: 'Número WhatsApp é obrigatório' });
        return;
      }

      const { WhatsAppVerificationService } = await import('../services/whatsapp-verification.service');
      const result = await WhatsAppVerificationService.sendVerificationCode(userId, whatsappNumber);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.json({ success: true, message: 'Código enviado via WhatsApp' });
    } catch (error) {
      console.error('[WhatsAppController] Erro ao enviar código:', error);
      res.status(500).json({ error: 'Erro ao enviar código de verificação' });
    }
  },

  /**
   * Verificar código e vincular número
   * POST /api/whatsapp/verify-code
   */
  async verifyCode(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      const { code } = req.body;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      if (!code) {
        res.status(400).json({ error: 'Código é obrigatório' });
        return;
      }

      const { WhatsAppVerificationService } = await import('../services/whatsapp-verification.service');
      const result = await WhatsAppVerificationService.verifyCode(userId, code);

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.json({ success: true, message: 'Número verificado e vinculado com sucesso' });
    } catch (error) {
      console.error('[WhatsAppController] Erro ao verificar código:', error);
      res.status(500).json({ error: 'Erro ao verificar código' });
    }
  },

  /**
   * Remover vínculo do número WhatsApp
   * DELETE /api/whatsapp/unlink
   */
  async unlink(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { WhatsAppVerificationService } = await import('../services/whatsapp-verification.service');
      await WhatsAppVerificationService.unlinkNumber(userId);

      res.json({ success: true, message: 'Número desvinculado com sucesso' });
    } catch (error) {
      console.error('[WhatsAppController] Erro ao desvincular número:', error);
      res.status(500).json({ error: 'Erro ao desvincular número' });
    }
  }
};
