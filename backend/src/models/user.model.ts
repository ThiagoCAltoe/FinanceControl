import pool from '../config/database';
import type { User } from './types';

export const UserModel = {
  /**
   * Criar novo usuário
   */
  async create(name: string, email: string, passwordHash: string): Promise<User> {
    const result = await pool.query<User>(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at, updated_at`,
      [name, email, passwordHash]
    );
    return result.rows[0];
  },

  /**
   * Buscar usuário por email
   */
  async findByEmail(email: string): Promise<User | null> {
    const result = await pool.query<User>(
      `SELECT id, name, email, password_hash, created_at, updated_at
       FROM users
       WHERE email = $1`,
      [email]
    );
    return result.rows[0] || null;
  },

  /**
   * Buscar usuário por ID
   */
  async findById(id: number): Promise<User | null> {
    const result = await pool.query<User>(
      `SELECT id, name, email, created_at, updated_at
       FROM users
       WHERE id = $1`,
      [id]
    );
    return result.rows[0] || null;
  },

  /**
   * Verificar se email já existe
   */
  async emailExists(email: string): Promise<boolean> {
    const result = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM users WHERE email = $1)`,
      [email]
    );
    return result.rows[0].exists;
  }
};
