import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/database';
import jwtConfig from '../config/jwt';
import { EncryptionService } from './encryption.service';
import {
  User,
  UserPublic,
  AuthResponse,
  ApiKey,
  ApiKeyPublic,
  JWTPayload,
} from '../models/types';

export class AuthService {
  /**
   * Registra um novo usuário
   */
  static async register(name: string, email: string, password: string): Promise<AuthResponse> {
    // Validar senha
    if (password.length < 8) {
      throw new Error('Senha deve ter no mínimo 8 caracteres');
    }

    // Validar email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error('Email inválido');
    }

    // Verificar se email já existe
    const existingUser = await query<User>(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (existingUser.rows.length > 0) {
      throw new Error('Email já cadastrado');
    }

    // Hash da senha
    const passwordHash = await bcrypt.hash(password, 10);

    // Criar usuário
    const result = await query<User>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, created_at',
      [name, email.toLowerCase(), passwordHash]
    );

    const user = result.rows[0];

    // Criar categorias padrão
    await this.createDefaultCategories(user.id);

    // Gerar token JWT
    const token = this.generateJWT(user.id);

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        whatsapp_number: user.whatsapp_number,
        created_at: user.created_at,
      },
      token,
    };
  }

  /**
   * Login de usuário
   */
  static async login(email: string, password: string): Promise<AuthResponse> {
    // Buscar usuário
    const result = await query<User>(
      'SELECT * FROM users WHERE email = $1',
      [email.toLowerCase()]
    );

    if (result.rows.length === 0) {
      throw new Error('Credenciais inválidas');
    }

    const user = result.rows[0];

    // Verificar senha
    const isValidPassword = await bcrypt.compare(password, user.password_hash);

    if (!isValidPassword) {
      throw new Error('Credenciais inválidas');
    }

    // Gerar token JWT
    const token = this.generateJWT(user.id);

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        whatsapp_number: user.whatsapp_number,
        created_at: user.created_at,
      },
      token,
    };
  }

  /**
   * Gera um token JWT
   */
  static generateJWT(userId: string): string {
    const payload: JWTPayload = { userId };

    // @ts-ignore - expiresIn aceita string
    return jwt.sign(payload, jwtConfig.secret, {
      expiresIn: jwtConfig.expiresIn,
    });
  }

  /**
   * Verifica e decodifica um token JWT
   */
  static verifyJWT(token: string): JWTPayload {
    try {
      return jwt.verify(token, jwtConfig.secret) as JWTPayload;
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error('Token expirado');
      }
      throw new Error('Token inválido');
    }
  }

  /**
   * Cria uma nova API Key para o usuário
   */
  static async createApiKey(
    userId: string,
    name: string,
    expiresAt?: Date
  ): Promise<{ apiKey: string; id: string; name: string; expiresAt: Date | null }> {
    // Gerar API Key
    const apiKey = EncryptionService.generateApiKey();
    const keyHash = EncryptionService.hashApiKey(apiKey);

    // Salvar no banco
    const result = await query<ApiKey>(
      'INSERT INTO api_keys (user_id, key_hash, name, expires_at) VALUES ($1, $2, $3, $4) RETURNING id, name, expires_at',
      [userId, keyHash, name, expiresAt || null]
    );

    const apiKeyRecord = result.rows[0];

    // Retornar API Key em plain text (única vez!)
    return {
      apiKey,
      id: apiKeyRecord.id,
      name: apiKeyRecord.name,
      expiresAt: apiKeyRecord.expires_at,
    };
  }

  /**
   * Lista todas as API Keys do usuário
   */
  static async listApiKeys(userId: string): Promise<ApiKeyPublic[]> {
    const result = await query<ApiKey>(
      'SELECT id, name, last_used_at, is_active, created_at, expires_at FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );

    return result.rows;
  }

  /**
   * Deleta uma API Key
   */
  static async deleteApiKey(userId: string, apiKeyId: string): Promise<boolean> {
    const result = await query(
      'DELETE FROM api_keys WHERE id = $1 AND user_id = $2',
      [apiKeyId, userId]
    );

    return (result.rowCount || 0) > 0;
  }

  /**
   * Valida uma API Key e retorna o usuário
   */
  static async validateApiKey(apiKey: string): Promise<User | null> {
    const keyHash = EncryptionService.hashApiKey(apiKey);

    // Buscar API Key
    const apiKeyResult = await query<ApiKey>(
      `SELECT user_id, is_active, expires_at
       FROM api_keys
       WHERE key_hash = $1 AND is_active = true`,
      [keyHash]
    );

    if (apiKeyResult.rows.length === 0) {
      return null;
    }

    const apiKeyRecord = apiKeyResult.rows[0];

    // Verificar expiração
    if (apiKeyRecord.expires_at && new Date(apiKeyRecord.expires_at) < new Date()) {
      return null;
    }

    // Atualizar last_used_at
    await query(
      'UPDATE api_keys SET last_used_at = CURRENT_TIMESTAMP WHERE key_hash = $1',
      [keyHash]
    );

    // Buscar usuário
    const userResult = await query<User>(
      'SELECT * FROM users WHERE id = $1',
      [apiKeyRecord.user_id]
    );

    if (userResult.rows.length === 0) {
      return null;
    }

    return userResult.rows[0];
  }

  /**
   * Busca um usuário por ID
   */
  static async getUserById(userId: string): Promise<UserPublic | null> {
    const result = await query<User>(
      'SELECT id, name, email, whatsapp_number, created_at FROM users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const user = result.rows[0];
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      whatsapp_number: user.whatsapp_number,
      created_at: user.created_at,
    };
  }

  /**
   * Cria categorias padrão para um novo usuário
   */
  private static async createDefaultCategories(userId: string): Promise<void> {
    const defaultCategories = [
      { name: 'Alimentação', type: 'expense', color: '#FF6B6B', icon: 'utensils' },
      { name: 'Transporte', type: 'expense', color: '#4ECDC4', icon: 'car' },
      { name: 'Moradia', type: 'expense', color: '#45B7D1', icon: 'home' },
      { name: 'Lazer', type: 'expense', color: '#FFA07A', icon: 'gamepad' },
      { name: 'Saúde', type: 'expense', color: '#98D8C8', icon: 'heart' },
      { name: 'Educação', type: 'expense', color: '#F7DC6F', icon: 'book' },
      { name: 'Compras', type: 'expense', color: '#BB8FCE', icon: 'shopping-bag' },
      { name: 'Contas', type: 'expense', color: '#F8B500', icon: 'file-text' },
      { name: 'Salário', type: 'income', color: '#52C41A', icon: 'dollar-sign' },
      { name: 'Freela', type: 'income', color: '#1890FF', icon: 'briefcase' },
      { name: 'Investimentos', type: 'income', color: '#13C2C2', icon: 'trending-up' },
    ];

    for (const cat of defaultCategories) {
      await query(
        'INSERT INTO categories (user_id, name, type, color, icon) VALUES ($1, $2, $3, $4, $5)',
        [userId, cat.name, cat.type, cat.color, cat.icon]
      );
    }
  }
}
