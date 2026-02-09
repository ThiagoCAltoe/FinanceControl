import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import type { AuthRegisterRequest, AuthLoginRequest } from '../models/types';

export const AuthController = {
  /**
   * POST /api/auth/register
   * Registrar novo usuário
   */
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { name, email, password } = req.body as AuthRegisterRequest;

      // Validação básica
      if (!name || !email || !password) {
        res.status(400).json({ error: 'Nome, email e senha são obrigatórios' });
        return;
      }

      const response = await AuthService.register(name, email, password);
      res.status(201).json(response);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('Email já cadastrado')) {
          res.status(409).json({ error: error.message });
          return;
        }
        if (error.message.includes('Email inválido') || error.message.includes('Senha')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * POST /api/auth/login
   * Login do usuário
   */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = req.body as AuthLoginRequest;

      // Validação básica
      if (!email || !password) {
        res.status(400).json({ error: 'Email e senha são obrigatórios' });
        return;
      }

      const response = await AuthService.login(email, password);
      res.status(200).json(response);
    } catch (error) {
      if (error instanceof Error && error.message === 'Credenciais inválidas') {
        res.status(401).json({ error: error.message });
        return;
      }
      next(error);
    }
  },

  /**
   * GET /api/auth/me
   * Retornar dados do usuário autenticado
   */
  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      res.status(200).json({
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        whatsapp_number: req.user.whatsapp_number,
        created_at: req.user.created_at
      });
    } catch (error) {
      next(error);
    }
  }
};
