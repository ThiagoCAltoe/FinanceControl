import pool from '../config/database';
import { EncryptionService } from './encryption.service';

export interface RecurringExpense {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  category_id: string | null;
  category_name?: string;
  credit_card_id: string | null;
  credit_card_name?: string;
  day_of_month: number | null;
  day_type: 'fixed' | 'business_day';
  business_day_number: number | null;
  is_active: boolean;
  start_date: string;
  end_date: string | null;
}

export interface CreateRecurringExpenseData {
  description: string;
  amount: number;
  category_id?: string;
  credit_card_id?: string;
  day_of_month?: number;
  day_type?: 'fixed' | 'business_day';
  business_day_number?: number;
  start_date?: string;
  end_date?: string;
}

export const RecurringExpenseService = {
  /**
   * Listar despesas recorrentes do usuário
   */
  async listRecurringExpenses(userId: string): Promise<RecurringExpense[]> {
    const result = await pool.query<any>(
      `SELECT re.id, re.user_id, re.description, re.amount_encrypted, re.amount_iv,
              re.category_id, re.credit_card_id, re.day_of_month, re.day_type, re.business_day_number,
              re.is_active, re.start_date, re.end_date,
              c.name as category_name,
              cc.name as credit_card_name
       FROM recurring_expenses re
       LEFT JOIN categories c ON re.category_id = c.id
       LEFT JOIN credit_cards cc ON re.credit_card_id = cc.id
       WHERE re.user_id = $1
       ORDER BY COALESCE(re.day_of_month, re.business_day_number)`,
      [userId]
    );

    return result.rows.map(row => ({
      id: row.id,
      user_id: row.user_id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_id: row.category_id,
      category_name: row.category_name,
      credit_card_id: row.credit_card_id,
      credit_card_name: row.credit_card_name,
      day_of_month: row.day_of_month,
      day_type: row.day_type || 'fixed',
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    }));
  },

  /**
   * Criar despesa recorrente
   */
  async createRecurringExpense(userId: string, data: CreateRecurringExpenseData): Promise<RecurringExpense> {
    const { encrypted, iv } = EncryptionService.encryptAmount(data.amount);
    const dayType = data.day_type || 'fixed';

    const result = await pool.query<any>(
      `INSERT INTO recurring_expenses (user_id, description, amount_encrypted, amount_iv,
                                      category_id, credit_card_id, day_of_month, day_type, business_day_number, start_date, end_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, user_id, description, amount_encrypted, amount_iv,
                 category_id, credit_card_id, day_of_month, day_type, business_day_number, is_active, start_date, end_date`,
      [
        userId,
        data.description,
        encrypted,
        iv,
        data.category_id || null,
        data.credit_card_id || null,
        dayType === 'fixed' ? data.day_of_month : null,
        dayType,
        dayType === 'business_day' ? data.business_day_number : null,
        data.start_date || new Date().toISOString().split('T')[0],
        data.end_date || null,
      ]
    );

    const row = result.rows[0];
    return {
      id: row.id,
      user_id: row.user_id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_id: row.category_id,
      credit_card_id: row.credit_card_id,
      day_of_month: row.day_of_month,
      day_type: row.day_type,
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    };
  },

  /**
   * Atualizar despesa recorrente
   */
  async updateRecurringExpense(id: string, userId: string, data: Partial<CreateRecurringExpenseData>): Promise<RecurringExpense> {
    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.description !== undefined) {
      updates.push(`description = $${paramCount++}`);
      values.push(data.description);
    }
    if (data.amount !== undefined) {
      const { encrypted, iv } = EncryptionService.encryptAmount(data.amount);
      updates.push(`amount_encrypted = $${paramCount++}`);
      updates.push(`amount_iv = $${paramCount++}`);
      values.push(encrypted, iv);
    }
    if (data.category_id !== undefined) {
      updates.push(`category_id = $${paramCount++}`);
      values.push(data.category_id || null);
    }
    if (data.credit_card_id !== undefined) {
      updates.push(`credit_card_id = $${paramCount++}`);
      values.push(data.credit_card_id || null);
    }
    if (data.day_type !== undefined) {
      updates.push(`day_type = $${paramCount++}`);
      values.push(data.day_type);
      if (data.day_type === 'fixed') {
        updates.push(`business_day_number = NULL`);
      } else {
        updates.push(`day_of_month = NULL`);
      }
    }
    if (data.day_of_month !== undefined) {
      updates.push(`day_of_month = $${paramCount++}`);
      values.push(data.day_of_month);
    }
    if (data.business_day_number !== undefined) {
      updates.push(`business_day_number = $${paramCount++}`);
      values.push(data.business_day_number);
    }
    if (data.end_date !== undefined) {
      updates.push(`end_date = $${paramCount++}`);
      values.push(data.end_date);
    }

    values.push(id, userId);

    const result = await pool.query<any>(
      `UPDATE recurring_expenses
       SET ${updates.join(', ')}
       WHERE id = $${paramCount++} AND user_id = $${paramCount++}
       RETURNING id, user_id, description, amount_encrypted, amount_iv,
                 category_id, credit_card_id, day_of_month, day_type, business_day_number, is_active, start_date, end_date`,
      values
    );

    if (result.rows.length === 0) {
      throw new Error('Despesa recorrente não encontrada');
    }

    const row = result.rows[0];
    return {
      id: row.id,
      user_id: row.user_id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_id: row.category_id,
      credit_card_id: row.credit_card_id,
      day_of_month: row.day_of_month,
      day_type: row.day_type,
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    };
  },

  /**
   * Desativar despesa recorrente
   */
  async deactivateRecurringExpense(id: string, userId: string): Promise<void> {
    const result = await pool.query(
      `UPDATE recurring_expenses
       SET is_active = false
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rowCount === 0) {
      throw new Error('Despesa recorrente não encontrada');
    }
  },

  /**
   * Deletar despesa recorrente
   */
  async deleteRecurringExpense(id: string, userId: string): Promise<void> {
    const result = await pool.query(
      `DELETE FROM recurring_expenses
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rowCount === 0) {
      throw new Error('Despesa recorrente não encontrada');
    }
  },

  /**
   * Calcular despesas recorrentes esperadas para um mês
   * Retorna o valor total das despesas recorrentes que deveriam ocorrer no mês
   */
  async getExpectedExpensesForMonth(userId: string, month: number, year: number): Promise<{
    total: number;
    items: Array<{ id: string; description: string; amount: number; day: number }>;
  }> {
    const monthStartStr = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const monthEndStr = `${year}-${String(month).padStart(2, '0')}-${lastDay}`;

    const result = await pool.query<any>(
      `SELECT re.id, re.description, re.amount_encrypted, re.amount_iv,
              re.day_of_month, re.day_type, re.business_day_number, re.start_date
       FROM recurring_expenses re
       WHERE re.user_id = $1
       AND re.is_active = true
       AND re.start_date <= $2
       AND (re.end_date IS NULL OR re.end_date >= $3)`,
      [userId, monthEndStr, monthStartStr]
    );

    let total = 0;
    const items: Array<{ id: string; description: string; amount: number; day: number }> = [];

    for (const row of result.rows) {
      // Verificar se start_date é antes do primeiro dia do mês
      const startDate = row.start_date instanceof Date ? row.start_date : new Date(row.start_date);
      const startDateStr = startDate.toISOString().split('T')[0];
      if (startDateStr > monthStartStr) {
        continue; // Despesa ainda não iniciada para este mês
      }

      const amount = EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv);
      const day = row.day_of_month || row.business_day_number || 1;

      total += amount;
      items.push({ id: row.id, description: row.description, amount, day });
    }

    return { total, items };
  },

  /**
   * Gerar transações de assinaturas de cartão para um mês específico
   * Cria transações card_expense (1x) para cada assinatura ativa
   */
  async generateCardSubscriptionTransactionsForMonth(userId: string, month: number, year: number): Promise<void> {
    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const monthStartStr = `${year}-${String(month).padStart(2, '0')}-01`;
    const monthEndStr = `${year}-${String(month).padStart(2, '0')}-${lastDayOfMonth}`;

    // Buscar assinaturas de cartão ativas (com credit_card_id)
    const cardSubscriptions = await pool.query<any>(
      `SELECT re.id, re.description, re.amount_encrypted, re.amount_iv, re.category_id,
              re.credit_card_id, re.day_of_month, re.day_type, re.business_day_number, re.start_date
       FROM recurring_expenses re
       WHERE re.user_id = $1
       AND re.is_active = true
       AND re.credit_card_id IS NOT NULL
       AND re.start_date <= $2
       AND (re.end_date IS NULL OR re.end_date >= $3)`,
      [userId, monthEndStr, monthStartStr]
    );

    // Importar TransactionModel para criar transações
    const { TransactionModel } = await import('../models/transaction.model');

    for (const subscription of cardSubscriptions.rows) {
      // Calcular o dia da transação
      let day: number;
      if (subscription.day_type === 'business_day' && subscription.business_day_number) {
        // Calcular o N-ésimo dia útil do mês
        day = this.getNthBusinessDay(year, month, subscription.business_day_number);
      } else {
        // Dia fixo do mês
        day = subscription.day_of_month || 1;
        if (day > lastDayOfMonth) {
          day = lastDayOfMonth;
        }
      }

      // Verificar se já existe transação para esta assinatura neste mês
      const transactionDate = new Date(year, month - 1, day);
      const existingTransaction = await pool.query(
        `SELECT id FROM transactions
         WHERE user_id = $1
         AND type = 'card_expense'
         AND description LIKE $2
         AND transaction_date >= $3 AND transaction_date <= $4
         AND credit_card_id = $5
         AND installments = 1
         LIMIT 1`,
        [
          userId,
          `${subscription.description}%`,
          `${year}-${String(month).padStart(2, '0')}-01`,
          monthEndStr,
          subscription.credit_card_id
        ]
      );

      // Se não existe transação, criar uma
      if (existingTransaction.rows.length === 0) {
        const amount = EncryptionService.decryptAmount(subscription.amount_encrypted, subscription.amount_iv);

        await TransactionModel.create(userId, {
          type: 'card_expense',
          description: subscription.description,
          amount: amount,
          credit_card_id: subscription.credit_card_id,
          category_id: subscription.category_id || undefined,
          transaction_date: transactionDate,
          installments: 1
        });

        console.log('[RecurringExpenseService] Transação criada para assinatura:', subscription.description, 'no dia', day);
      }
    }
  },

  /**
   * Calcula o N-ésimo dia útil do mês
   */
  getNthBusinessDay(year: number, month: number, n: number): number {
    let businessDays = 0;
    const lastDay = new Date(year, month, 0).getDate();

    for (let day = 1; day <= lastDay; day++) {
      const date = new Date(year, month - 1, day);
      const dayOfWeek = date.getDay();

      // 0 = domingo, 6 = sábado
      if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        businessDays++;
        if (businessDays === n) {
          return day;
        }
      }
    }

    // Se não achou N dias úteis, retorna o último dia
    return lastDay;
  },
};
