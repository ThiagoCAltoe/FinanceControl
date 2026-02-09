import { Request, Response, NextFunction } from 'express';
import { SavingsService } from '../services/savings.service';

export const SavingsController = {

  async listBoxes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }
      const boxes = await SavingsService.listBoxes(req.user.id);
      res.json(boxes);
    } catch (error) { next(error); }
  },

  async createBox(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const { name, type, target_amount } = req.body;
      if (!name) { res.status(400).json({ error: 'Nome é obrigatório' }); return; }
      if (type && !['available', 'goal'].includes(type)) {
        res.status(400).json({ error: 'Tipo deve ser "available" ou "goal"' }); return;
      }

      const box = await SavingsService.createBox(req.user.id, {
        name,
        type: type || 'available',
        target_amount,
      });
      res.status(201).json(box);
    } catch (error) { next(error); }
  },

  async updateBox(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const { id } = req.params;
      const { name, target_amount, is_active } = req.body;

      const box = await SavingsService.updateBox(id, req.user.id, { name, target_amount, is_active });
      if (!box) { res.status(404).json({ error: 'Caixinha não encontrada' }); return; }

      res.json(box);
    } catch (error) { next(error); }
  },

  async deleteBox(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const deleted = await SavingsService.deleteBox(req.params.id, req.user.id);
      if (!deleted) { res.status(404).json({ error: 'Caixinha não encontrada' }); return; }

      res.json({ success: true });
    } catch (error) { next(error); }
  },

  async listMovements(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const { boxId, month, year } = req.query;
      const movements = await SavingsService.listMovements(req.user.id, {
        boxId: boxId as string,
        month: month ? parseInt(month as string) : undefined,
        year: year ? parseInt(year as string) : undefined,
      });
      res.json(movements);
    } catch (error) { next(error); }
  },

  async addMovement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const { savings_box_id, amount, description, reference_month, reference_year } = req.body;
      if (amount === undefined || !description || !reference_month || !reference_year) {
        res.status(400).json({ error: 'amount, description, reference_month e reference_year são obrigatórios' }); return;
      }

      const movement = await SavingsService.addMovement(req.user.id, {
        savings_box_id: savings_box_id || null,
        amount,
        description,
        reference_month,
        reference_year,
      });
      res.status(201).json(movement);
    } catch (error) { next(error); }
  },

  async deleteMovement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const deleted = await SavingsService.deleteMovement(req.params.id, req.user.id);
      if (!deleted) { res.status(404).json({ error: 'Movimento não encontrado' }); return; }

      res.json({ success: true });
    } catch (error) { next(error); }
  },

  async transfer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const { target_box_id, savings_box_id, amount, description, reference_month, reference_year } = req.body;
      const boxId = target_box_id || savings_box_id;
      if (!boxId || !amount || !description || !reference_month || !reference_year) {
        res.status(400).json({ error: 'target_box_id, amount, description, reference_month e reference_year são obrigatórios' }); return;
      }

      const result = await SavingsService.transferFromDefault(req.user.id, {
        target_box_id: boxId,
        amount,
        description,
        reference_month,
        reference_year,
      });
      res.status(201).json(result);
    } catch (error) { next(error); }
  },

  async monthSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) { res.status(401).json({ error: 'Não autenticado' }); return; }

      const month = parseInt(req.params.month);
      const year = parseInt(req.params.year);

      const summary = await SavingsService.getMonthSummary(req.user.id, month, year);
      res.json(summary);
    } catch (error) { next(error); }
  },
};
