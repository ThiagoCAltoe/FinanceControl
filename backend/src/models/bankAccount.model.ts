import pool from '../config/database';
import { EncryptionService } from '../services/encryption.service';
import type { BankAccount, BankAccountWithBalance } from './types';

export const BankAccountModel = {
  /**
   * Criar nova conta bancária
   */
  async create(
    userId: string,
    name: string,
    bankName?: string,
    accountType?: 'checking' | 'savings' | 'investment',
    initialBalance?: number
  ): Promise<BankAccountWithBalance> {
    let encryptedBalance = null;
    let balanceIv = null;

    if (initialBalance !== undefined && initialBalance !== null) {
      const encrypted = EncryptionService.encryptAmount(initialBalance);
      encryptedBalance = encrypted.encrypted;
      balanceIv = encrypted.iv;
    }

    const result = await pool.query<BankAccount>(
      `INSERT INTO bank_accounts (user_id, name, bank_name, account_type, initial_balance_encrypted, initial_balance_iv)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, name, bankName || null, accountType || null, encryptedBalance, balanceIv]
    );

    const account = result.rows[0];

    return {
      ...account,
      initial_balance: initialBalance !== undefined ? initialBalance : null
    };
  },

  /**
   * Listar contas do usuário
   */
  async findByUserId(userId: string): Promise<BankAccountWithBalance[]> {
    const result = await pool.query<BankAccount>(
      `SELECT * FROM bank_accounts WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );

    return result.rows.map(account => ({
      ...account,
      initial_balance: account.initial_balance_encrypted && account.initial_balance_iv
        ? EncryptionService.decryptAmount(account.initial_balance_encrypted, account.initial_balance_iv)
        : null
    }));
  },

  /**
   * Buscar conta por ID
   */
  async findById(id: string, userId: string): Promise<BankAccountWithBalance | null> {
    const result = await pool.query<BankAccount>(
      `SELECT * FROM bank_accounts WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );

    if (!result.rows[0]) {
      return null;
    }

    const account = result.rows[0];

    return {
      ...account,
      initial_balance: account.initial_balance_encrypted && account.initial_balance_iv
        ? EncryptionService.decryptAmount(account.initial_balance_encrypted, account.initial_balance_iv)
        : null
    };
  },

  /**
   * Atualizar conta
   */
  async update(
    id: string,
    userId: string,
    data: {
      name?: string;
      bank_name?: string;
      account_type?: 'checking' | 'savings' | 'investment';
      initial_balance?: number;
    }
  ): Promise<BankAccountWithBalance | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (data.name !== undefined) {
      fields.push(`name = $${paramIndex++}`);
      values.push(data.name);
    }
    if (data.bank_name !== undefined) {
      fields.push(`bank_name = $${paramIndex++}`);
      values.push(data.bank_name);
    }
    if (data.account_type !== undefined) {
      fields.push(`account_type = $${paramIndex++}`);
      values.push(data.account_type);
    }
    if (data.initial_balance !== undefined) {
      const encrypted = EncryptionService.encryptAmount(data.initial_balance);
      fields.push(`initial_balance_encrypted = $${paramIndex++}`);
      fields.push(`initial_balance_iv = $${paramIndex++}`);
      values.push(encrypted.encrypted, encrypted.iv);
    }

    if (fields.length === 0) {
      return null;
    }

    fields.push(`updated_at = NOW()`);
    values.push(id, userId);

    const result = await pool.query<BankAccount>(
      `UPDATE bank_accounts SET ${fields.join(', ')}
       WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
       RETURNING *`,
      values
    );

    if (!result.rows[0]) {
      return null;
    }

    const account = result.rows[0];

    return {
      ...account,
      initial_balance: account.initial_balance_encrypted && account.initial_balance_iv
        ? EncryptionService.decryptAmount(account.initial_balance_encrypted, account.initial_balance_iv)
        : null
    };
  },

  /**
   * Deletar conta
   */
  async delete(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM bank_accounts WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return result.rowCount! > 0;
  }
};
