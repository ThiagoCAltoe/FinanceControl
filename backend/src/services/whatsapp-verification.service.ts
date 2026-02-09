/**
 * Serviço de verificação de número WhatsApp
 * Gera e valida códigos de verificação
 */

import pool from '../config/database';
import { EvolutionService } from './evolution.service';

export const WhatsAppVerificationService = {
  /**
   * Gera um código de 6 dígitos
   */
  generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  },

  /**
   * Normaliza número para formato padrão (com código do país 55)
   */
  normalizeNumber(phoneNumber: string): string {
    let clean = phoneNumber.replace(/\D/g, '');

    // Se não tiver código do país (55), adiciona
    if (clean.length === 11 || clean.length === 10) {
      clean = '55' + clean;
    }

    return clean;
  },

  /**
   * Envia código de verificação via WhatsApp
   */
  async sendVerificationCode(userId: string, whatsappNumber: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Validar formato do número (apenas dígitos)
      const cleanNumber = whatsappNumber.replace(/\D/g, '');
      if (cleanNumber.length < 10 || cleanNumber.length > 15) {
        return { success: false, error: 'Número inválido' };
      }

      // Normalizar número (adicionar 55 se necessário)
      const normalizedNumber = this.normalizeNumber(cleanNumber);

      // Verificar se o número já está em uso por outro usuário
      const existingUser = await pool.query(
        'SELECT id FROM users WHERE whatsapp_number = $1 AND id != $2',
        [normalizedNumber, userId]
      );

      if (existingUser.rows.length > 0) {
        return { success: false, error: 'Este número já está vinculado a outra conta' };
      }

      // Buscar email do usuário
      const userResult = await pool.query(
        'SELECT email FROM users WHERE id = $1',
        [userId]
      );

      const userEmail = userResult.rows[0]?.email || '';

      // Invalidar códigos anteriores do usuário
      await pool.query(
        'UPDATE whatsapp_verifications SET is_used = true WHERE user_id = $1 AND is_used = false',
        [userId]
      );

      // Gerar novo código
      const code = this.generateCode();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos

      // Salvar código no banco
      await pool.query(
        `INSERT INTO whatsapp_verifications (user_id, whatsapp_number, code, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [userId, normalizedNumber, code, expiresAt]
      );

      // Enviar código via WhatsApp
      const message = `🔐 *FinControl - Código de Verificação*\n\nSeu código é: *${code}*\n\n📧 Vinculando ao email: ${userEmail}\n\n⏱️ Válido por 10 minutos.`;

      const sent = await EvolutionService.sendTextMessage(normalizedNumber, message);

      if (!sent) {
        return { success: false, error: 'Erro ao enviar mensagem. Verifique se o número está correto.' };
      }

      return { success: true };
    } catch (error) {
      console.error('[WhatsAppVerificationService] Erro ao enviar código:', error);
      return { success: false, error: 'Erro ao processar solicitação' };
    }
  },

  /**
   * Verifica código e vincula número ao usuário
   */
  async verifyCode(userId: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Buscar código válido
      const result = await pool.query(
        `SELECT whatsapp_number, expires_at
         FROM whatsapp_verifications
         WHERE user_id = $1 AND code = $2 AND is_used = false
         ORDER BY created_at DESC
         LIMIT 1`,
        [userId, code]
      );

      if (result.rows.length === 0) {
        return { success: false, error: 'Código inválido' };
      }

      const verification = result.rows[0];

      // Verificar se expirou
      if (new Date() > new Date(verification.expires_at)) {
        return { success: false, error: 'Código expirado. Solicite um novo código.' };
      }

      // Verificar novamente se o número não foi vinculado a outro usuário enquanto isso
      const existingUser = await pool.query(
        'SELECT id FROM users WHERE whatsapp_number = $1 AND id != $2',
        [verification.whatsapp_number, userId]
      );

      if (existingUser.rows.length > 0) {
        return { success: false, error: 'Este número já está vinculado a outra conta' };
      }

      // Vincular número ao usuário
      await pool.query(
        'UPDATE users SET whatsapp_number = $1 WHERE id = $2',
        [verification.whatsapp_number, userId]
      );

      // Marcar código como usado
      await pool.query(
        'UPDATE whatsapp_verifications SET is_used = true WHERE user_id = $1 AND code = $2',
        [userId, code]
      );

      // Enviar mensagem de boas-vindas
      const welcomeMessage = `✅ *Número verificado com sucesso!*\n\nAgora você pode usar os comandos do FinControl.\n\nEnvie *#ajuda* para ver todos os comandos disponíveis.`;

      await EvolutionService.sendTextMessage(verification.whatsapp_number, welcomeMessage);

      return { success: true };
    } catch (error) {
      console.error('[WhatsAppVerificationService] Erro ao verificar código:', error);
      return { success: false, error: 'Erro ao processar verificação' };
    }
  },

  /**
   * Remove vínculo de número WhatsApp
   */
  async unlinkNumber(userId: string): Promise<void> {
    await pool.query(
      'UPDATE users SET whatsapp_number = NULL WHERE id = $1',
      [userId]
    );

    // Invalidar códigos pendentes
    await pool.query(
      'UPDATE whatsapp_verifications SET is_used = true WHERE user_id = $1 AND is_used = false',
      [userId]
    );
  }
};
