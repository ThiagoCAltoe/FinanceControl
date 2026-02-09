import { Request, Response, NextFunction } from 'express';
import { DashboardService } from '../services/dashboard.service';

export const DashboardController = {
  /**
   * GET /api/dashboard
   * Obter dados do dashboard
   */
  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const dashboard = await DashboardService.getDashboard(req.user.id);
      res.status(200).json(dashboard);
    } catch (error) {
      next(error);
    }
  }
};
