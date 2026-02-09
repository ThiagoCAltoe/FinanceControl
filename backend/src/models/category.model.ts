import pool from '../config/database';
import type { Category } from './types';

export const CategoryModel = {
  /**
   * Criar nova categoria
   */
  async create(
    userId: string,
    name: string,
    type: 'expense' | 'income',
    color?: string,
    icon?: string,
    keywords?: string[]
  ): Promise<Category> {
    const result = await pool.query<Category>(
      `INSERT INTO categories (user_id, name, type, color, icon, keywords)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [userId, name, type, color || null, icon || null, keywords || []]
    );
    return result.rows[0];
  },

  /**
   * Listar categorias do usuário
   */
  async findByUserId(userId: string, type?: 'expense' | 'income'): Promise<Category[]> {
    let query = `SELECT * FROM categories WHERE user_id = $1`;
    const params: any[] = [userId];

    if (type) {
      query += ` AND type = $2`;
      params.push(type);
    }

    query += ` ORDER BY name ASC`;

    const result = await pool.query<Category>(query, params);
    return result.rows;
  },

  /**
   * Buscar categoria por ID
   */
  async findById(id: string, userId: string): Promise<Category | null> {
    const result = await pool.query<Category>(
      `SELECT * FROM categories WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return result.rows[0] || null;
  },

  /**
   * Buscar categoria por keyword na descrição (case-insensitive)
   */
  async findByKeyword(userId: string, description: string): Promise<Category | null> {
    const result = await pool.query<Category>(
      `SELECT * FROM categories
       WHERE user_id = $1
       AND EXISTS (SELECT 1 FROM unnest(keywords) k WHERE $2 ILIKE '%' || k || '%')
       LIMIT 1`,
      [userId, description]
    );
    return result.rows[0] || null;
  },

  /**
   * Atualizar categoria
   */
  async update(
    id: string,
    userId: string,
    data: Partial<Pick<Category, 'name' | 'type' | 'color' | 'icon' | 'keywords'>>
  ): Promise<Category | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (data.name !== undefined) {
      fields.push(`name = $${paramIndex++}`);
      values.push(data.name);
    }
    if (data.type !== undefined) {
      fields.push(`type = $${paramIndex++}`);
      values.push(data.type);
    }
    if (data.color !== undefined) {
      fields.push(`color = $${paramIndex++}`);
      values.push(data.color);
    }
    if (data.icon !== undefined) {
      fields.push(`icon = $${paramIndex++}`);
      values.push(data.icon);
    }
    if (data.keywords !== undefined) {
      fields.push(`keywords = $${paramIndex++}`);
      values.push(data.keywords);
    }

    if (fields.length === 0) {
      return null;
    }

    values.push(id, userId);

    const result = await pool.query<Category>(
      `UPDATE categories SET ${fields.join(', ')}
       WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
       RETURNING *`,
      values
    );

    return result.rows[0] || null;
  },

  /**
   * Deletar categoria
   */
  async delete(id: string, userId: string): Promise<boolean> {
    const result = await pool.query(
      `DELETE FROM categories WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return result.rowCount! > 0;
  },

  /**
   * Verificar se categoria existe
   */
  async exists(id: string, userId: string): Promise<boolean> {
    const result = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM categories WHERE id = $1 AND user_id = $2)`,
      [id, userId]
    );
    return result.rows[0].exists;
  }
};
