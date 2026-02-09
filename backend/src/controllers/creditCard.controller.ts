import { Request, Response, NextFunction } from 'express';
import { CreditCardModel } from '../models/creditCard.model';
import type { CreateCreditCardRequest } from '../models/types';
import pool from '../config/database';

export const CreditCardController = {
  /**
   * POST /api/cards
   * Criar novo cartão de crédito
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { name, brand, credit_limit, closing_day, due_day } = req.body as CreateCreditCardRequest;

      // Validação
      if (!name || closing_day === undefined || due_day === undefined) {
        res.status(400).json({ error: 'Nome, dia de fechamento e dia de vencimento são obrigatórios' });
        return;
      }

      if (closing_day < 1 || closing_day > 31) {
        res.status(400).json({ error: 'Dia de fechamento deve estar entre 1 e 31' });
        return;
      }

      if (due_day < 1 || due_day > 31) {
        res.status(400).json({ error: 'Dia de vencimento deve estar entre 1 e 31' });
        return;
      }

      const card = await CreditCardModel.create(
        req.user.id,
        name,
        closing_day,
        due_day,
        brand,
        credit_limit
      );

      res.status(201).json(card);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/cards
   * Listar cartões do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const activeOnly = req.query.active === 'true';

      const cards = await CreditCardModel.findByUserId(req.user.id, activeOnly);
      res.status(200).json(cards);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/cards/:id
   * Buscar cartão por ID
   */
  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const card = await CreditCardModel.findById(id, req.user.id);

      if (!card) {
        res.status(404).json({ error: 'Cartão não encontrado' });
        return;
      }

      res.status(200).json(card);
    } catch (error) {
      next(error);
    }
  },

  /**
   * PUT /api/cards/:id
   * Atualizar cartão
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { name, brand, credit_limit, closing_day, due_day, is_active } = req.body;

      if (closing_day !== undefined && (closing_day < 1 || closing_day > 31)) {
        res.status(400).json({ error: 'Dia de fechamento deve estar entre 1 e 31' });
        return;
      }

      if (due_day !== undefined && (due_day < 1 || due_day > 31)) {
        res.status(400).json({ error: 'Dia de vencimento deve estar entre 1 e 31' });
        return;
      }

      const card = await CreditCardModel.update(id, req.user.id, {
        name,
        brand,
        credit_limit,
        closing_day,
        due_day,
        is_active
      });

      if (!card) {
        res.status(404).json({ error: 'Cartão não encontrado' });
        return;
      }

      res.status(200).json(card);
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/cards/:id
   * Deletar cartão
   */
  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const deleted = await CreditCardModel.delete(id, req.user.id);

      if (!deleted) {
        res.status(404).json({ error: 'Cartão não encontrado' });
        return;
      }

      res.status(200).json({ success: true, message: 'Cartão deletado com sucesso' });
    } catch (error) {
      next(error);
    }
  },

  /**
   * PATCH /api/cards/:id/alias
   * Atualizar alias WhatsApp do cartão
   */
  async updateAlias(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { alias } = req.body;

      // Validar alias (só letras, números e hífen)
      if (alias && !/^[a-z0-9-]+$/.test(alias)) {
        res.status(400).json({ error: 'Alias deve conter apenas letras minúsculas, números e hífen' });
        return;
      }

      // Verificar se o alias já está em uso por outro cartão do usuário
      if (alias) {
        const existingCard = await pool.query(
          'SELECT id FROM credit_cards WHERE user_id = $1 AND whatsapp_alias = $2 AND id != $3',
          [req.user.id, alias, id]
        );

        if (existingCard.rows.length > 0) {
          res.status(400).json({ error: 'Este alias já está em uso em outro cartão' });
          return;
        }
      }

      // Atualizar alias
      const result = await pool.query(
        'UPDATE credit_cards SET whatsapp_alias = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
        [alias || null, id, req.user.id]
      );

      if (result.rows.length === 0) {
        res.status(404).json({ error: 'Cartão não encontrado' });
        return;
      }

      res.status(200).json({
        success: true,
        message: 'Alias atualizado com sucesso',
        card: result.rows[0]
      });
    } catch (error) {
      next(error);
    }
  }
};
