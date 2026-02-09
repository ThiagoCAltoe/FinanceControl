import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import type { CreateApiKeyRequest } from '../models/types';

export const ApiKeyController = {
  /**
   * POST /api/api-keys
   * Criar nova API Key
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { name, expires_at } = req.body as CreateApiKeyRequest;

      // Validação
      if (!name) {
        res.status(400).json({ error: 'Nome da API Key é obrigatório' });
        return;
      }

      const result = await AuthService.createApiKey(
        req.user.id,
        name,
        expires_at ? new Date(expires_at) : undefined
      );

      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/api-keys
   * Listar API Keys do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const apiKeys = await AuthService.listApiKeys(req.user.id);
      res.status(200).json(apiKeys);
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/api-keys/:id
   * Deletar API Key
   */
  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const deleted = await AuthService.deleteApiKey(req.user.id, id);

      if (!deleted) {
        res.status(404).json({ error: 'API Key não encontrada' });
        return;
      }

      res.status(200).json({ success: true, message: 'API Key deletada com sucesso' });
    } catch (error) {
      next(error);
    }
  }
};
