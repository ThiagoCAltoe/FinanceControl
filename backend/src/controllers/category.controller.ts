import { Request, Response, NextFunction } from 'express';
import { CategoryModel } from '../models/category.model';
import type { CreateCategoryRequest } from '../models/types';

export const CategoryController = {
  /**
   * POST /api/categories
   * Criar nova categoria
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { name, type, color, icon, keywords } = req.body as CreateCategoryRequest;

      // Validação
      if (!name || !type) {
        res.status(400).json({ error: 'Nome e tipo são obrigatórios' });
        return;
      }

      if (!['expense', 'income'].includes(type)) {
        res.status(400).json({ error: 'Tipo deve ser "expense" ou "income"' });
        return;
      }

      const category = await CategoryModel.create(req.user.id, name, type, color, icon, keywords);
      res.status(201).json(category);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/categories
   * Listar categorias do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const type = req.query.type as 'expense' | 'income' | undefined;

      if (type && !['expense', 'income'].includes(type)) {
        res.status(400).json({ error: 'Tipo deve ser "expense" ou "income"' });
        return;
      }

      const categories = await CategoryModel.findByUserId(req.user.id, type);
      res.status(200).json(categories);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/categories/:id
   * Buscar categoria por ID
   */
  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const category = await CategoryModel.findById(id, req.user.id);

      if (!category) {
        res.status(404).json({ error: 'Categoria não encontrada' });
        return;
      }

      res.status(200).json(category);
    } catch (error) {
      next(error);
    }
  },

  /**
   * PUT /api/categories/:id
   * Atualizar categoria
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { name, type, color, icon, keywords } = req.body;

      if (type && !['expense', 'income'].includes(type)) {
        res.status(400).json({ error: 'Tipo deve ser "expense" ou "income"' });
        return;
      }

      const category = await CategoryModel.update(id, req.user.id, {
        name,
        type,
        color,
        icon,
        keywords
      });

      if (!category) {
        res.status(404).json({ error: 'Categoria não encontrada' });
        return;
      }

      res.status(200).json(category);
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/categories/:id
   * Deletar categoria
   */
  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const deleted = await CategoryModel.delete(id, req.user.id);

      if (!deleted) {
        res.status(404).json({ error: 'Categoria não encontrada' });
        return;
      }

      res.status(200).json({ success: true, message: 'Categoria deletada com sucesso' });
    } catch (error) {
      next(error);
    }
  }
};
