import pool from '../config/database';
import { EncryptionService } from '../services/encryption.service';
import type { Transaction, TransactionWithAmount, TransactionWithDetails, TransactionType } from './types';

export const TransactionModel = {
  /**
   * Criar nova transação
   */
  async create(
    userId: string,
    data: {
      type: TransactionType;
      description: string;
      amount: number;
      category_id?: string;
      transaction_date: Date;
      due_date?: Date;
      installments?: number;
      current_installment?: number;
      parent_transaction_id?: string;
      is_recurring?: boolean;
      recurrence_frequency?: 'monthly' | 'yearly' | 'weekly';
      recurrence_end_date?: Date;
      recurrence_total_months?: number;
      recurrence_current_month?: number;
      credit_card_id?: string;
      bank_account_id?: string;
      notes?: string;
      tags?: string[];
    }
  ): Promise<TransactionWithAmount> {
    const encrypted = EncryptionService.encryptAmount(data.amount);

    const result = await pool.query<Transaction>(
      `INSERT INTO transactions (
        user_id, type, description, category_id,
        amount_encrypted, amount_iv,
        transaction_date, due_date,
        installments, current_installment, parent_transaction_id,
        is_recurring, recurrence_frequency, recurrence_end_date,
        recurrence_total_months, recurrence_current_month,
        credit_card_id, bank_account_id,
        notes, tags
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      RETURNING *`,
      [
        userId,
        data.type,
        data.description,
        data.category_id || null,
        encrypted.encrypted,
        encrypted.iv,
        data.transaction_date,
        data.due_date || null,
        data.installments || 1,
        data.current_installment || 1,
        data.parent_transaction_id || null,
        data.is_recurring || false,
        data.recurrence_frequency || null,
        data.recurrence_end_date || null,
        data.recurrence_total_months || null,
        data.recurrence_current_month || null,
        data.credit_card_id || null,
        data.bank_account_id || null,
        data.notes || null,
        data.tags || null
      ]
    );

    const transaction = result.rows[0];

    return {
      ...transaction,
      amount: data.amount
    };
  },

  /**
   * Listar transações do usuário (com joins para categoria e cartão)
   */
  async findByUserId(
    userId: string,
    filters?: {
      type?: TransactionType;
      category_id?: string;
      credit_card_id?: string;
      bank_account_id?: string;
      start_date?: Date;
      end_date?: Date;
      is_paid?: boolean;
    }
  ): Promise<TransactionWithDetails[]> {
    let query = `
      SELECT t.*,
             c.name as category_name,
             c.color as category_color,
             cc.name as credit_card_name,
             ba.name as bank_account_name
      FROM transactions t
      LEFT JOIN categories c ON t.category_id = c.id
      LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
      LEFT JOIN bank_accounts ba ON t.bank_account_id = ba.id
      WHERE t.user_id = $1`;
    const params: any[] = [userId];
    let paramIndex = 2;

    if (filters?.type) {
      query += ` AND t.type = $${paramIndex++}`;
      params.push(filters.type);
    }

    if (filters?.category_id) {
      query += ` AND t.category_id = $${paramIndex++}`;
      params.push(filters.category_id);
    }

    if (filters?.credit_card_id) {
      query += ` AND t.credit_card_id = $${paramIndex++}`;
      params.push(filters.credit_card_id);
    }

    if (filters?.bank_account_id) {
      query += ` AND t.bank_account_id = $${paramIndex++}`;
      params.push(filters.bank_account_id);
    }

    if (filters?.start_date) {
      query += ` AND t.transaction_date >= $${paramIndex++}`;
      params.push(filters.start_date);
    }

    if (filters?.end_date) {
      query += ` AND t.transaction_date <= $${paramIndex++}`;
      params.push(filters.end_date);
    }

    if (filters?.is_paid !== undefined) {
      query += ` AND t.is_paid = $${paramIndex++}`;
      params.push(filters.is_paid);
    }

    query += ` ORDER BY t.transaction_date DESC, t.created_at DESC`;

    const result = await pool.query<any>(query, params);

    return result.rows.map(transaction => ({
      ...transaction,
      amount: EncryptionService.decryptAmount(transaction.amount_encrypted, transaction.amount_iv)
    }));
  },

  /**
   * Buscar transação por ID
   */
  async findById(id: string, userId: string): Promise<TransactionWithAmount | null> {
    const result = await pool.query<Transaction>(
      `SELECT * FROM transactions WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (!result.rows[0]) {
      return null;
    }

    const transaction = result.rows[0];

    return {
      ...transaction,
      amount: EncryptionService.decryptAmount(transaction.amount_encrypted, transaction.amount_iv)
    };
  },

  /**
   * Buscar transações filhas (parcelas)
   */
  async findChildren(parentId: string, userId: string): Promise<TransactionWithAmount[]> {
    const result = await pool.query<Transaction>(
      `SELECT * FROM transactions
       WHERE parent_transaction_id = $1 AND user_id = $2
       ORDER BY current_installment ASC`,
      [parentId, userId]
    );

    return result.rows.map(transaction => ({
      ...transaction,
      amount: EncryptionService.decryptAmount(transaction.amount_encrypted, transaction.amount_iv)
    }));
  },

  /**
   * Atualizar transação
   */
  async update(
    id: string,
    userId: string,
    data: Partial<{
      description: string;
      amount: number;
      category_id: string;
      due_date: Date;
      is_paid: boolean;
      notes: string;
      tags: string[];
    }>
  ): Promise<TransactionWithAmount | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (data.description !== undefined) {
      fields.push(`description = $${paramIndex++}`);
      values.push(data.description);
    }

    if (data.amount !== undefined) {
      const encrypted = EncryptionService.encryptAmount(data.amount);
      fields.push(`amount_encrypted = $${paramIndex++}`);
      fields.push(`amount_iv = $${paramIndex++}`);
      values.push(encrypted.encrypted, encrypted.iv);
    }

    if (data.category_id !== undefined) {
      fields.push(`category_id = $${paramIndex++}`);
      values.push(data.category_id);
    }

    if (data.due_date !== undefined) {
      fields.push(`due_date = $${paramIndex++}`);
      values.push(data.due_date);
    }

    if (data.is_paid !== undefined) {
      fields.push(`is_paid = $${paramIndex++}`);
      fields.push(`paid_at = $${paramIndex++}`);
      values.push(data.is_paid, data.is_paid ? new Date() : null);
    }

    if (data.notes !== undefined) {
      fields.push(`notes = $${paramIndex++}`);
      values.push(data.notes);
    }

    if (data.tags !== undefined) {
      fields.push(`tags = $${paramIndex++}`);
      values.push(data.tags);
    }

    if (fields.length === 0) {
      return null;
    }

    fields.push(`updated_at = NOW()`);
    values.push(id, userId);

    const result = await pool.query<Transaction>(
      `UPDATE transactions SET ${fields.join(', ')}
       WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
       RETURNING *`,
      values
    );

    if (!result.rows[0]) {
      return null;
    }

    const transaction = result.rows[0];

    return {
      ...transaction,
      amount: EncryptionService.decryptAmount(transaction.amount_encrypted, transaction.amount_iv)
    };
  },

  /**
   * Deletar transação e suas filhas (se houver)
   * Se for uma parcela filha, deleta o pai e todas as parcelas
   */
  async delete(id: string, userId: string): Promise<boolean> {
    // Primeiro, verificar se é uma parcela filha
    const transaction = await pool.query<any>(
      `SELECT parent_transaction_id FROM transactions WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (transaction.rows.length === 0) {
      return false;
    }

    const parentId = transaction.rows[0].parent_transaction_id;

    if (parentId) {
      // É uma parcela filha - deletar o pai (que vai deletar todas as filhas via CASCADE)
      await pool.query(
        `DELETE FROM transactions WHERE parent_transaction_id = $1 AND user_id = $2`,
        [parentId, userId]
      );
      const result = await pool.query(
        `DELETE FROM transactions WHERE id = $1 AND user_id = $2`,
        [parentId, userId]
      );
      return result.rowCount! > 0;
    } else {
      // É uma transação principal ou sem parcelamento
      // Deletar filhas primeiro (parcelas)
      await pool.query(
        `DELETE FROM transactions WHERE parent_transaction_id = $1 AND user_id = $2`,
        [id, userId]
      );

      // Deletar a principal
      const result = await pool.query(
        `DELETE FROM transactions WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );

      return result.rowCount! > 0;
    }
  },

  /**
   * Adiantar parcelas - mover para data atual
   */
  async advanceInstallments(
    parentId: string,
    userId: string,
    fromInstallment: number,
    toInstallment: number,
    newDate: Date
  ): Promise<number> {
    const result = await pool.query(
      `UPDATE transactions
       SET transaction_date = $1
       WHERE parent_transaction_id = $2
       AND user_id = $3
       AND current_installment >= $4
       AND current_installment <= $5`,
      [newDate, parentId, userId, fromInstallment, toInstallment]
    );

    return result.rowCount || 0;
  },

  /**
   * Buscar parcelas de uma transação parcelada
   */
  async getInstallmentsInfo(transactionId: string, userId: string): Promise<{
    parentId: string;
    totalInstallments: number;
    installments: Array<{
      id: string;
      current_installment: number;
      transaction_date: Date;
      amount: number;
    }>;
  } | null> {
    // Primeiro, verificar se é pai ou filho
    const transaction = await pool.query<any>(
      `SELECT id, parent_transaction_id, installments, current_installment
       FROM transactions WHERE id = $1 AND user_id = $2`,
      [transactionId, userId]
    );

    if (transaction.rows.length === 0) return null;

    const { parent_transaction_id, installments } = transaction.rows[0];
    const parentId = parent_transaction_id || transactionId;

    // Buscar todas as parcelas
    const children = await pool.query<any>(
      `SELECT id, current_installment, transaction_date, amount_encrypted, amount_iv
       FROM transactions
       WHERE parent_transaction_id = $1 AND user_id = $2
       ORDER BY current_installment ASC`,
      [parentId, userId]
    );

    return {
      parentId,
      totalInstallments: installments,
      installments: children.rows.map(row => ({
        id: row.id,
        current_installment: row.current_installment,
        transaction_date: row.transaction_date,
        amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv)
      }))
    };
  },

  /**
   * Atualizar transação pai e propagar para filhas
   */
  async updateWithChildren(
    id: string,
    userId: string,
    data: Partial<{
      description: string;
      category_id: string;
    }>
  ): Promise<boolean> {
    // Verificar se é uma transação pai (current_installment = 0) ou filha
    const transaction = await pool.query<any>(
      `SELECT current_installment, parent_transaction_id, installments FROM transactions WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (transaction.rows.length === 0) {
      return false;
    }

    const { current_installment, parent_transaction_id, installments } = transaction.rows[0];
    let parentId = id;

    // Se é uma parcela filha, pegar o parent_id
    if (parent_transaction_id) {
      parentId = parent_transaction_id;
    }

    // Se tem parcelamento, atualizar descrição e categoria em todas
    if (installments > 1 || parent_transaction_id) {
      // Buscar o pai original para pegar a descrição base
      const parent = await pool.query<any>(
        `SELECT description FROM transactions WHERE id = $1`,
        [parentId]
      );

      if (parent.rows.length > 0) {
        // Extrair descrição base (sem o sufixo de parcela)
        let baseDescription = data.description || parent.rows[0].description;
        baseDescription = baseDescription.replace(/\s*\(\d+x\)$/, '').replace(/\s*\(\d+\/\d+\)$/, '');

        // Atualizar transação pai
        const updateFields: string[] = [];
        const updateValues: any[] = [];
        let paramIdx = 1;

        if (data.description !== undefined) {
          updateFields.push(`description = $${paramIdx++}`);
          updateValues.push(`${baseDescription} (${installments}x)`);
        }
        if (data.category_id !== undefined) {
          updateFields.push(`category_id = $${paramIdx++}`);
          updateValues.push(data.category_id || null);
        }

        if (updateFields.length > 0) {
          updateValues.push(parentId, userId);
          await pool.query(
            `UPDATE transactions SET ${updateFields.join(', ')} WHERE id = $${paramIdx++} AND user_id = $${paramIdx++}`,
            updateValues
          );

          // Atualizar todas as parcelas filhas
          const children = await pool.query<any>(
            `SELECT id, current_installment FROM transactions WHERE parent_transaction_id = $1`,
            [parentId]
          );

          for (const child of children.rows) {
            const childFields: string[] = [];
            const childValues: any[] = [];
            let childIdx = 1;

            if (data.description !== undefined) {
              childFields.push(`description = $${childIdx++}`);
              childValues.push(`${baseDescription} (${child.current_installment}/${installments})`);
            }
            if (data.category_id !== undefined) {
              childFields.push(`category_id = $${childIdx++}`);
              childValues.push(data.category_id || null);
            }

            if (childFields.length > 0) {
              childValues.push(child.id);
              await pool.query(
                `UPDATE transactions SET ${childFields.join(', ')} WHERE id = $${childIdx++}`,
                childValues
              );
            }
          }
        }
      }
    }

    return true;
  }
};
