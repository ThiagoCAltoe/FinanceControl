import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { User } from '../models/types';

/**
 * Middleware de autenticação que suporta JWT e API Key
 *
 * Ordem de verificação:
 * 1. Verifica se há API Key no header X-API-Key
 * 2. Se não, verifica JWT no header Authorization
 */
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // 1. Verificar API Key
    const apiKey = req.headers['x-api-key'] as string;

    if (apiKey) {
      const user = await AuthService.validateApiKey(apiKey);
      if (user) {
        req.user = user;
        return next();
      }
      res.status(401).json({ error: 'API Key inválida ou expirada' });
      return;
    }

    // 2. Verificar JWT
    const authHeader = req.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Token de autenticação não fornecido' });
      return;
    }

    const token = authHeader.substring(7);

    try {
      const decoded = AuthService.verifyJWT(token);

      // Buscar usuário
      const user = await AuthService.getUserById(decoded.userId);

      if (!user) {
        res.status(401).json({ error: 'Usuário não encontrado' });
        return;
      }

      // Adicionar usuário completo ao request (com password_hash para compatibilidade)
      req.user = {
        ...user,
        password_hash: '', // Não expor o hash
        updated_at: new Date(),
      } as User;

      next();
    } catch (error) {
      if (error instanceof Error && error.message === 'Token expirado') {
        res.status(401).json({ error: 'Token expirado', code: 'TOKEN_EXPIRED' });
        return;
      }
      res.status(401).json({ error: 'Token inválido' });
      return;
    }
  } catch (error) {
    console.error('Erro no middleware de autenticação:', error);
    res.status(500).json({ error: 'Erro interno de autenticação' });
  }
};

/**
 * Middleware opcional de autenticação
 * Adiciona o usuário ao request se autenticado, mas não bloqueia se não estiver
 */
export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const apiKey = req.headers['x-api-key'] as string;

    if (apiKey) {
      const user = await AuthService.validateApiKey(apiKey);
      if (user) {
        req.user = user;
      }
      return next();
    }

    const authHeader = req.headers['authorization'];

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7);

      try {
        const decoded = AuthService.verifyJWT(token);
        const user = await AuthService.getUserById(decoded.userId);

        if (user) {
          req.user = {
            ...user,
            password_hash: '',
            updated_at: new Date(),
          } as User;
        }
      } catch (error) {
        // Ignorar erros de token no modo opcional
      }
    }

    next();
  } catch (error) {
    // Ignorar erros no modo opcional
    next();
  }
};
