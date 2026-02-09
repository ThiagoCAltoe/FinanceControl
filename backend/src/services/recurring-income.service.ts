import pool from '../config/database';
import { EncryptionService } from './encryption.service';

export interface RecurringIncome {
  id: string;
  user_id: string;
  description: string;
  amount: number;
  category_id: string | null;
  category_name?: string;
  day_of_month: number | null;
  day_type: 'fixed' | 'business_day';
  business_day_number: number | null;
  is_active: boolean;
  start_date: string;
  end_date: string | null;
}

export interface CreateRecurringIncomeData {
  description: string;
  amount: number;
  category_id?: string;
  day_of_month?: number;
  day_type?: 'fixed' | 'business_day';
  business_day_number?: number;
  start_date?: string;
  end_date?: string;
}

// Função auxiliar para calcular o N-ésimo dia útil do mês
function getNthBusinessDay(year: number, month: number, n: number): number {
  let businessDays = 0;
  let day = 1;
  const lastDay = new Date(year, month, 0).getDate();

  while (day <= lastDay && businessDays < n) {
    const date = new Date(year, month - 1, day);
    const dayOfWeek = date.getDay();
    // 0 = domingo, 6 = sábado
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      businessDays++;
      if (businessDays === n) {
        return day;
      }
    }
    day++;
  }
  // Se não encontrar, retorna o último dia útil
  return day - 1;
}

export const RecurringIncomeService = {
  /**
   * Listar rendas recorrentes do usuário
   */
  async listRecurringIncomes(userId: string): Promise<RecurringIncome[]> {
    const result = await pool.query<any>(
      `SELECT ri.id, ri.user_id, ri.description, ri.amount_encrypted, ri.amount_iv,
              ri.category_id, ri.day_of_month, ri.day_type, ri.business_day_number,
              ri.is_active, ri.start_date, ri.end_date,
              c.name as category_name
       FROM recurring_incomes ri
       LEFT JOIN categories c ON ri.category_id = c.id
       WHERE ri.user_id = $1
       ORDER BY COALESCE(ri.day_of_month, ri.business_day_number)`,
      [userId]
    );

    return result.rows.map(row => ({
      id: row.id,
      user_id: row.user_id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_id: row.category_id,
      category_name: row.category_name,
      day_of_month: row.day_of_month,
      day_type: row.day_type || 'fixed',
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    }));
  },

  /**
   * Criar renda recorrente
   */
  async createRecurringIncome(userId: string, data: CreateRecurringIncomeData): Promise<RecurringIncome> {
    const { encrypted, iv } = EncryptionService.encryptAmount(data.amount);
    const dayType = data.day_type || 'fixed';

    const result = await pool.query<any>(
      `INSERT INTO recurring_incomes (user_id, description, amount_encrypted, amount_iv,
                                      category_id, day_of_month, day_type, business_day_number, start_date, end_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, user_id, description, amount_encrypted, amount_iv,
                 category_id, day_of_month, day_type, business_day_number, is_active, start_date, end_date`,
      [
        userId,
        data.description,
        encrypted,
        iv,
        data.category_id || null,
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
      day_of_month: row.day_of_month,
      day_type: row.day_type,
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    };
  },

  /**
   * Atualizar renda recorrente
   */
  async updateRecurringIncome(id: string, userId: string, data: Partial<CreateRecurringIncomeData>): Promise<RecurringIncome> {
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
    if (data.day_type !== undefined) {
      updates.push(`day_type = $${paramCount++}`);
      values.push(data.day_type);
      // Limpar o campo não usado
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
      `UPDATE recurring_incomes
       SET ${updates.join(', ')}
       WHERE id = $${paramCount++} AND user_id = $${paramCount++}
       RETURNING id, user_id, description, amount_encrypted, amount_iv,
                 category_id, day_of_month, day_type, business_day_number, is_active, start_date, end_date`,
      values
    );

    if (result.rows.length === 0) {
      throw new Error('Renda recorrente não encontrada');
    }

    const row = result.rows[0];
    return {
      id: row.id,
      user_id: row.user_id,
      description: row.description,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      category_id: row.category_id,
      day_of_month: row.day_of_month,
      day_type: row.day_type,
      business_day_number: row.business_day_number,
      is_active: row.is_active,
      start_date: row.start_date,
      end_date: row.end_date,
    };
  },

  /**
   * Desativar renda recorrente
   */
  async deactivateRecurringIncome(id: string, userId: string): Promise<void> {
    const result = await pool.query(
      `UPDATE recurring_incomes
       SET is_active = false
       WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (result.rowCount === 0) {
      throw new Error('Renda recorrente não encontrada');
    }
  },

  /**
   * Gerar transações de renda recorrente para um mês específico
   * Retorna as transações criadas
   */
  async generateIncomeTransactionsForMonth(userId: string, month: number, year: number): Promise<any[]> {
    const lastDayOfMonth = new Date(year, month, 0).getDate();

    const recurringIncomes = await pool.query<any>(
      `SELECT id, description, amount_encrypted, amount_iv, category_id, day_of_month, day_type, business_day_number, start_date
       FROM recurring_incomes
       WHERE user_id = $1
       AND is_active = true
       AND start_date <= $2
       AND (end_date IS NULL OR end_date >= $3)`,
      [
        userId,
        `${year}-${String(month).padStart(2, '0')}-${lastDayOfMonth}`,
        `${year}-${String(month).padStart(2, '0')}-01`,
      ]
    );

    const createdTransactions = [];

    for (const recurring of recurringIncomes.rows) {
      let day: number;

      // Calcular o dia correto baseado no tipo
      if (recurring.day_type === 'business_day' && recurring.business_day_number) {
        // Calcular o N-ésimo dia útil do mês
        day = getNthBusinessDay(year, month, recurring.business_day_number);
      } else {
        // Dia fixo do mês
        day = recurring.day_of_month || 1;
        if (day > lastDayOfMonth) {
          day = lastDayOfMonth;
        }
      }

      // Criar data ao meio-dia para evitar problema de timezone
      const transactionDate = new Date(year, month - 1, day, 12, 0, 0);
      const now = new Date();
      now.setHours(12, 0, 0, 0);

      // SÓ gera se a data já chegou (hoje ou passado)
      // Se for data futura, NÃO gera - só conta como "esperado"
      if (transactionDate > now) {
        continue;
      }

      // VERIFICAR: se a data calculada é ANTES do start_date, NÃO gera
      const startDate = new Date(recurring.start_date);
      startDate.setHours(12, 0, 0, 0);
      if (transactionDate < startDate) {
        continue;
      }

      // Verificar se já existe transação para esta renda recorrente neste mês
      const existing = await pool.query(
        `SELECT id FROM transactions
         WHERE user_id = $1
         AND description = $2
         AND type = 'fixed_income'
         AND transaction_date >= $3
         AND transaction_date <= $4`,
        [
          userId,
          recurring.description,
          `${year}-${String(month).padStart(2, '0')}-01`,
          `${year}-${String(month).padStart(2, '0')}-${lastDayOfMonth}`,
        ]
      );

      if (existing.rows.length === 0) {
        const amount = EncryptionService.decryptAmount(recurring.amount_encrypted, recurring.amount_iv);

        const result = await pool.query<any>(
          `INSERT INTO transactions (user_id, description, amount_encrypted, amount_iv,
                                    type, category_id, transaction_date)
           VALUES ($1, $2, $3, $4, 'fixed_income', $5, $6)
           RETURNING *`,
          [
            userId,
            recurring.description,
            recurring.amount_encrypted,
            recurring.amount_iv,
            recurring.category_id,
            transactionDate,
          ]
        );

        createdTransactions.push({
          ...result.rows[0],
          amount,
        });
      }
    }

    return createdTransactions;
  },
};
