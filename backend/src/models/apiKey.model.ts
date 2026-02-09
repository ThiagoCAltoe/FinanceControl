import pool from '../config/database';
import type { ApiKey } from './types';

export const ApiKeyModel = {
  /**
   * Criar nova API Key
   */
  async create(
    userId: number,
    keyHash: string,
    name: string,
    expiresAt?: Date
  ): Promise<ApiKey> {
    const result = await pool.query<ApiKey>(
      `INSERT INTO api_keys (user_id, key_hash, name, is_active, expires_at)
       VALUES ($1, $2, $3, true, $4)
       RETURNING id, user_id, key_hash, name, is_active, last_used_at, expires_at, created_at`,
      [userId, keyHash, name, expiresAt || null]
    );
    return result.rows[0];
  },

  /**
   * Buscar API Key por hash
   */
  async findByHash(keyHash: string): Promise<ApiKey | null> {
    const result = await pool.query<ApiKey>(
      `SELECT id, user_id, key_hash, name, is_active, last_used_at, expires_at, created_at
       FROM api_keys
       WHERE key_hash = $1 AND is_active = true`,
      [keyHash]
    );
    return result.rows[0] || null;
  },

  /**
   * Listar API Keys do usuário
   */
  async findByUserId(userId: number): Promise<ApiKey[]> {
    const result = await pool.query<ApiKey>(
      `SELECT id, user_id, name, is_active, last_used_at, expires_at, created_at
       FROM api_keys
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );
    return result.rows;
  },

  /**
   * Atualizar last_used_at
   */
  async updateLastUsed(id: number): Promise<void> {
    await pool.query(
      `UPDATE api_keys SET last_used_at = NOW() WHERE id = $1`,
      [id]
    );
  },

  /**
   * Deletar API Key
   */
  async delete(id: number, userId: number): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM api_keys WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return result.rowCount! > 0;
  },

  /**
   * Verificar se API Key está expirada
   */
  isExpired(apiKey: ApiKey): boolean {
    if (!apiKey.expires_at) return false;
    return new Date(apiKey.expires_at) < new Date();
  }
};
