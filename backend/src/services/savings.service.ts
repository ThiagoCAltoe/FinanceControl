import pool from '../config/database';
import { EncryptionService } from './encryption.service';

export interface SavingsBox {
  id: string;
  user_id: string;
  name: string;
  type: 'available' | 'goal';
  target_amount: number | null;
  is_active: boolean;
  is_default: boolean;
  balance: number;
  created_at: Date;
}

export interface SavingsMovement {
  id: string;
  user_id: string;
  savings_box_id: string | null;
  amount: number;
  description: string;
  reference_month: number;
  reference_year: number;
  box_name?: string;
  created_at: Date;
}

const DEFAULT_BOX_NAME = 'Sobra Mensal Total';
const MONTH_SURPLUS_PREFIX = '__SOBRA_MES__';

export const SavingsService = {

  async ensureDefaultBox(userId: string): Promise<SavingsBox> {
    // Procura por qualquer nome antigo ou novo
    const existing = await pool.query<any>(
      `SELECT * FROM savings_boxes WHERE user_id = $1 AND type = 'available' AND is_active = true
       AND (name = $2 OR name = 'Sobras')
       ORDER BY created_at ASC LIMIT 1`,
      [userId, DEFAULT_BOX_NAME]
    );

    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      // Renomear se for o nome antigo
      if (row.name !== DEFAULT_BOX_NAME) {
        await pool.query(`UPDATE savings_boxes SET name = $1 WHERE id = $2`, [DEFAULT_BOX_NAME, row.id]);
        row.name = DEFAULT_BOX_NAME;
      }
      const balance = await this.getBoxBalance(row.id, userId);
      return {
        id: row.id, user_id: row.user_id, name: DEFAULT_BOX_NAME, type: 'available',
        target_amount: null, is_active: true, is_default: true, balance, created_at: row.created_at,
      };
    }

    return this.createBox(userId, { name: DEFAULT_BOX_NAME, type: 'available' });
  },

  /**
   * Auto-sincroniza a sobra de um mês específico na caixinha padrão.
   * Cria ou atualiza um movimento especial por mês.
   */
  async syncMonthSurplus(userId: string, month: number, year: number, currentMonthBalance: number): Promise<void> {
    // Mesma lógica do dashboard pra determinar o mês financeiro atual
    const now = new Date();
    const closingDayResult = await pool.query<any>(
      `SELECT MIN(closing_day) as min_closing_day FROM credit_cards
       WHERE user_id = $1 AND is_active = true`,
      [userId]
    );
    const fechamentoDia = closingDayResult.rows[0]?.min_closing_day || 1;

    let maxMonth = now.getMonth() + 1;
    let maxYear = now.getFullYear();
    if (now.getDate() > fechamentoDia) {
      maxMonth++;
      if (maxMonth > 12) { maxMonth = 1; maxYear++; }
    }

    // Não sincronizar meses além do mês financeiro atual
    if (year > maxYear || (year === maxYear && month > maxMonth)) {
      return;
    }

    const defaultBox = await this.ensureDefaultBox(userId);
    const desc = `${MONTH_SURPLUS_PREFIX}${month}/${year}`;

    const existing = await pool.query<any>(
      `SELECT id, amount_encrypted, amount_iv FROM savings_movements
       WHERE user_id = $1 AND savings_box_id = $2 AND description = $3`,
      [userId, defaultBox.id, desc]
    );

    if (existing.rows.length > 0) {
      // Já existe - atualizar se mudou
      const currentAmount = EncryptionService.decryptAmount(existing.rows[0].amount_encrypted, existing.rows[0].amount_iv);
      if (Math.abs(currentAmount - currentMonthBalance) > 0.01) {
        const enc = EncryptionService.encryptAmount(currentMonthBalance);
        await pool.query(
          `UPDATE savings_movements SET amount_encrypted = $1, amount_iv = $2 WHERE id = $3`,
          [enc.encrypted, enc.iv, existing.rows[0].id]
        );
      }
    } else {
      // Criar novo
      await this.addMovement(userId, {
        savings_box_id: defaultBox.id,
        amount: currentMonthBalance,
        description: desc,
        reference_month: month,
        reference_year: year,
      });
    }
  },

  async listBoxes(userId: string): Promise<SavingsBox[]> {
    await this.ensureDefaultBox(userId);

    const result = await pool.query<any>(
      `SELECT sb.*,
              COALESCE(
                (SELECT json_agg(json_build_object('encrypted', sm.amount_encrypted, 'iv', sm.amount_iv))
                 FROM savings_movements sm WHERE sm.savings_box_id = sb.id),
                '[]'
              ) as movements
       FROM savings_boxes sb
       WHERE sb.user_id = $1 AND sb.is_active = true
       ORDER BY CASE WHEN sb.name = $2 THEN 0 ELSE 1 END, sb.type, sb.name`,
      [userId, DEFAULT_BOX_NAME]
    );

    return result.rows.map(row => {
      let balance = 0;
      if (row.movements && Array.isArray(row.movements)) {
        for (const m of row.movements) {
          balance += EncryptionService.decryptAmount(m.encrypted, m.iv);
        }
      }

      return {
        id: row.id, user_id: row.user_id, name: row.name, type: row.type,
        target_amount: row.target_amount_encrypted && row.target_amount_iv
          ? EncryptionService.decryptAmount(row.target_amount_encrypted, row.target_amount_iv) : null,
        is_active: row.is_active, is_default: row.name === DEFAULT_BOX_NAME,
        balance, created_at: row.created_at,
      };
    });
  },

  /**
   * Listar caixinhas com saldo calculado apenas até um mês/ano específico.
   * Usado na página do mês para mostrar o acumulado ATÉ aquele mês.
   */
  async listBoxesUpToMonth(userId: string, month: number, year: number): Promise<SavingsBox[]> {
    await this.ensureDefaultBox(userId);

    const result = await pool.query<any>(
      `SELECT sb.*,
              COALESCE(
                (SELECT json_agg(json_build_object('encrypted', sm.amount_encrypted, 'iv', sm.amount_iv))
                 FROM savings_movements sm WHERE sm.savings_box_id = sb.id
                 AND (sm.reference_year < $3 OR (sm.reference_year = $3 AND sm.reference_month <= $2))),
                '[]'
              ) as movements
       FROM savings_boxes sb
       WHERE sb.user_id = $1 AND sb.is_active = true
       ORDER BY CASE WHEN sb.name = $4 THEN 0 ELSE 1 END, sb.type, sb.name`,
      [userId, month, year, DEFAULT_BOX_NAME]
    );

    return result.rows.map(row => {
      let balance = 0;
      if (row.movements && Array.isArray(row.movements)) {
        for (const m of row.movements) {
          balance += EncryptionService.decryptAmount(m.encrypted, m.iv);
        }
      }

      return {
        id: row.id, user_id: row.user_id, name: row.name, type: row.type,
        target_amount: row.target_amount_encrypted && row.target_amount_iv
          ? EncryptionService.decryptAmount(row.target_amount_encrypted, row.target_amount_iv) : null,
        is_active: row.is_active, is_default: row.name === DEFAULT_BOX_NAME,
        balance, created_at: row.created_at,
      };
    });
  },

  async createBox(userId: string, data: { name: string; type: 'available' | 'goal'; target_amount?: number }): Promise<SavingsBox> {
    let targetEncrypted = null;
    let targetIv = null;
    if (data.target_amount !== undefined && data.target_amount !== null) {
      const enc = EncryptionService.encryptAmount(data.target_amount);
      targetEncrypted = enc.encrypted;
      targetIv = enc.iv;
    }

    const result = await pool.query<any>(
      `INSERT INTO savings_boxes (user_id, name, type, target_amount_encrypted, target_amount_iv)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [userId, data.name, data.type, targetEncrypted, targetIv]
    );

    const row = result.rows[0];
    return {
      id: row.id, user_id: row.user_id, name: row.name, type: row.type,
      target_amount: data.target_amount || null, is_active: row.is_active,
      is_default: row.name === DEFAULT_BOX_NAME, balance: 0, created_at: row.created_at,
    };
  },

  async updateBox(id: string, userId: string, data: { name?: string; target_amount?: number; is_active?: boolean }): Promise<SavingsBox | null> {
    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.name !== undefined) { updates.push(`name = $${paramCount++}`); values.push(data.name); }
    if (data.target_amount !== undefined) {
      const enc = EncryptionService.encryptAmount(data.target_amount);
      updates.push(`target_amount_encrypted = $${paramCount++}`); values.push(enc.encrypted);
      updates.push(`target_amount_iv = $${paramCount++}`); values.push(enc.iv);
    }
    if (data.is_active !== undefined) { updates.push(`is_active = $${paramCount++}`); values.push(data.is_active); }
    if (updates.length === 0) return null;

    values.push(id, userId);
    const result = await pool.query<any>(
      `UPDATE savings_boxes SET ${updates.join(', ')} WHERE id = $${paramCount++} AND user_id = $${paramCount++} RETURNING *`,
      values
    );
    if (result.rows.length === 0) return null;

    const row = result.rows[0];
    const balance = await this.getBoxBalance(id, userId);
    return {
      id: row.id, user_id: row.user_id, name: row.name, type: row.type,
      target_amount: row.target_amount_encrypted && row.target_amount_iv
        ? EncryptionService.decryptAmount(row.target_amount_encrypted, row.target_amount_iv) : null,
      is_active: row.is_active, is_default: row.name === DEFAULT_BOX_NAME, balance, created_at: row.created_at,
    };
  },

  async deleteBox(id: string, userId: string): Promise<boolean> {
    const box = await pool.query<any>(`SELECT name FROM savings_boxes WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (box.rows.length > 0 && box.rows[0].name === DEFAULT_BOX_NAME) {
      throw new Error('Não é possível excluir a caixinha "Sobra Mensal Total"');
    }
    const result = await pool.query(`UPDATE savings_boxes SET is_active = false WHERE id = $1 AND user_id = $2`, [id, userId]);
    return (result.rowCount ?? 0) > 0;
  },

  async getBoxBalance(boxId: string, userId: string): Promise<number> {
    const result = await pool.query<any>(
      `SELECT amount_encrypted, amount_iv FROM savings_movements WHERE savings_box_id = $1 AND user_id = $2`,
      [boxId, userId]
    );
    let balance = 0;
    for (const row of result.rows) { balance += EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv); }
    return balance;
  },

  async listMovements(userId: string, filters: { boxId?: string; month?: number; year?: number; hideAutoSync?: boolean }): Promise<SavingsMovement[]> {
    let query = `SELECT sm.*, sb.name as box_name FROM savings_movements sm
                 LEFT JOIN savings_boxes sb ON sm.savings_box_id = sb.id
                 WHERE sm.user_id = $1`;
    const params: any[] = [userId];
    let paramCount = 2;

    if (filters.boxId) { query += ` AND sm.savings_box_id = $${paramCount++}`; params.push(filters.boxId); }
    if (filters.month) { query += ` AND sm.reference_month = $${paramCount++}`; params.push(filters.month); }
    if (filters.year) { query += ` AND sm.reference_year = $${paramCount++}`; params.push(filters.year); }
    if (filters.hideAutoSync) { query += ` AND sm.description NOT LIKE '${MONTH_SURPLUS_PREFIX}%'`; }

    // Nunca mostrar os movimentos auto-sync na listagem do usuário
    query += ` AND sm.description NOT LIKE '${MONTH_SURPLUS_PREFIX}%'`;
    query += ` ORDER BY sm.created_at DESC`;

    const result = await pool.query<any>(query, params);
    return result.rows.map(row => ({
      id: row.id, user_id: row.user_id, savings_box_id: row.savings_box_id,
      amount: EncryptionService.decryptAmount(row.amount_encrypted, row.amount_iv),
      description: row.description, reference_month: row.reference_month,
      reference_year: row.reference_year, box_name: row.box_name, created_at: row.created_at,
    }));
  },

  async addMovement(userId: string, data: {
    savings_box_id?: string | null; amount: number; description: string;
    reference_month: number; reference_year: number;
  }): Promise<SavingsMovement> {
    const enc = EncryptionService.encryptAmount(data.amount);
    const result = await pool.query<any>(
      `INSERT INTO savings_movements (user_id, savings_box_id, amount_encrypted, amount_iv, description, reference_month, reference_year)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [userId, data.savings_box_id || null, enc.encrypted, enc.iv, data.description, data.reference_month, data.reference_year]
    );
    const row = result.rows[0];
    return {
      id: row.id, user_id: row.user_id, savings_box_id: row.savings_box_id, amount: data.amount,
      description: row.description, reference_month: row.reference_month, reference_year: row.reference_year,
      created_at: row.created_at,
    };
  },

  async deleteMovement(id: string, userId: string): Promise<boolean> {
    // Não permitir deletar movimentos auto-sync
    const mov = await pool.query<any>(`SELECT description FROM savings_movements WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (mov.rows.length > 0 && mov.rows[0].description.startsWith(MONTH_SURPLUS_PREFIX)) {
      throw new Error('Este movimento é automático e não pode ser excluído');
    }
    const result = await pool.query(`DELETE FROM savings_movements WHERE id = $1 AND user_id = $2`, [id, userId]);
    return (result.rowCount ?? 0) > 0;
  },

  /**
   * Transferir da Sobra Mensal Total para outra caixinha.
   * Cria -X na Sobra Mensal Total e +X na caixinha destino.
   */
  async transferFromDefault(userId: string, data: {
    target_box_id: string; amount: number; description: string;
    reference_month: number; reference_year: number;
  }): Promise<{ withdrawal: SavingsMovement; deposit: SavingsMovement }> {
    const defaultBox = await this.ensureDefaultBox(userId);

    const withdrawal = await this.addMovement(userId, {
      savings_box_id: defaultBox.id,
      amount: -Math.abs(data.amount),
      description: data.description,
      reference_month: data.reference_month,
      reference_year: data.reference_year,
    });

    const deposit = await this.addMovement(userId, {
      savings_box_id: data.target_box_id,
      amount: Math.abs(data.amount),
      description: data.description,
      reference_month: data.reference_month,
      reference_year: data.reference_year,
    });

    return { withdrawal, deposit };
  },

  async getMonthSummary(userId: string, month: number, year: number): Promise<{
    movements: SavingsMovement[];
    boxes: SavingsBox[];
  }> {
    const [movements, boxes] = await Promise.all([
      this.listMovements(userId, { month, year }),
      this.listBoxesUpToMonth(userId, month, year),
    ]);
    return { movements, boxes };
  },
};
