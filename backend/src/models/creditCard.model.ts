import pool from '../config/database';
import { EncryptionService } from '../services/encryption.service';
import { InvoiceService } from '../services/invoice.service';
import type { CreditCard, CreditCardWithLimit } from './types';

export const CreditCardModel = {
  /**
   * Criar novo cartão de crédito
   * Cria automaticamente as faturas dos próximos 12 meses
   */
  async create(
    userId: string,
    name: string,
    closingDay: number,
    dueDay: number,
    brand?: string,
    creditLimit?: number
  ): Promise<CreditCardWithLimit> {
    let encryptedLimit = null;
    let limitIv = null;

    if (creditLimit !== undefined && creditLimit !== null) {
      const encrypted = EncryptionService.encryptAmount(creditLimit);
      encryptedLimit = encrypted.encrypted;
      limitIv = encrypted.iv;
    }

    const result = await pool.query<CreditCard>(
      `INSERT INTO credit_cards (user_id, name, brand, credit_limit_encrypted, credit_limit_iv, closing_day, due_day, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)
       RETURNING *`,
      [userId, name, brand || null, encryptedLimit, limitIv, closingDay, dueDay]
    );

    const card = result.rows[0];

    // Criar faturas dos próximos 12 meses automaticamente
    const now = new Date();
    const currentMonth = now.getMonth() + 1; // 1-12
    const currentYear = now.getFullYear();

    for (let i = 0; i < 12; i++) {
      let month = currentMonth + i;
      let year = currentYear;

      if (month > 12) {
        month -= 12;
        year++;
      }

      try {
        await InvoiceService.getOrCreateInvoice(userId, card.id, month, year);
      } catch (error) {
        // Se falhar para criar uma fatura, continua tentando as outras
        console.error(`[CREDIT CARD] Erro ao criar fatura para ${month}/${year}:`, error);
      }
    }

    return {
      ...card,
      credit_limit: creditLimit !== undefined ? creditLimit : null
    };
  },

  /**
   * Listar cartões do usuário
   */
  async findByUserId(userId: string, activeOnly: boolean = false): Promise<CreditCardWithLimit[]> {
    let query = `SELECT * FROM credit_cards WHERE user_id = $1`;

    if (activeOnly) {
      query += ` AND is_active = true`;
    }

    query += ` ORDER BY created_at DESC`;

    const result = await pool.query<CreditCard>(query, [userId]);

    return result.rows.map(card => ({
      ...card,
      credit_limit: card.credit_limit_encrypted && card.credit_limit_iv
        ? EncryptionService.decryptAmount(card.credit_limit_encrypted, card.credit_limit_iv)
        : null
    }));
  },

  /**
   * Buscar cartão por ID
   */
  async findById(id: string, userId: string): Promise<CreditCardWithLimit | null> {
    const result = await pool.query<CreditCard>(
      `SELECT * FROM credit_cards WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (!result.rows[0]) {
      return null;
    }

    const card = result.rows[0];

    return {
      ...card,
      credit_limit: card.credit_limit_encrypted && card.credit_limit_iv
        ? EncryptionService.decryptAmount(card.credit_limit_encrypted, card.credit_limit_iv)
        : null
    };
  },

  /**
   * Atualizar cartão
   */
  async update(
    id: string,
    userId: string,
    data: {
      name?: string;
      brand?: string;
      credit_limit?: number;
      closing_day?: number;
      due_day?: number;
      is_active?: boolean;
    }
  ): Promise<CreditCardWithLimit | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (data.name !== undefined) {
      fields.push(`name = $${paramIndex++}`);
      values.push(data.name);
    }
    if (data.brand !== undefined) {
      fields.push(`brand = $${paramIndex++}`);
      values.push(data.brand);
    }
    if (data.credit_limit !== undefined) {
      const encrypted = EncryptionService.encryptAmount(data.credit_limit);
      fields.push(`credit_limit_encrypted = $${paramIndex++}`);
      fields.push(`credit_limit_iv = $${paramIndex++}`);
      values.push(encrypted.encrypted, encrypted.iv);
    }
    if (data.closing_day !== undefined) {
      fields.push(`closing_day = $${paramIndex++}`);
      values.push(data.closing_day);
    }
    if (data.due_day !== undefined) {
      fields.push(`due_day = $${paramIndex++}`);
      values.push(data.due_day);
    }
    if (data.is_active !== undefined) {
      fields.push(`is_active = $${paramIndex++}`);
      values.push(data.is_active);
    }

    if (fields.length === 0) {
      return null;
    }

    fields.push(`updated_at = NOW()`);
    values.push(id, userId);

    const result = await pool.query<CreditCard>(
      `UPDATE credit_cards SET ${fields.join(', ')}
       WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
       RETURNING *`,
      values
    );

    if (!result.rows[0]) {
      return null;
    }

    const card = result.rows[0];

    return {
      ...card,
      credit_limit: card.credit_limit_encrypted && card.credit_limit_iv
        ? EncryptionService.decryptAmount(card.credit_limit_encrypted, card.credit_limit_iv)
        : null
    };
  },

  /**
   * Deletar cartão
   */
  async delete(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM credit_cards WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return result.rowCount! > 0;
  }
};
