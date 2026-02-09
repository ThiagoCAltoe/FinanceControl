import { Request, Response, NextFunction } from 'express';
import { RecurringIncomeService } from '../services/recurring-income.service';

export const RecurringIncomeController = {
  /**
   * GET /api/recurring-incomes
   * Listar rendas recorrentes do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const incomes = await RecurringIncomeService.listRecurringIncomes(req.user.id);
      res.status(200).json(incomes);
    } catch (error) {
      next(error);
    }
  },

  /**
   * POST /api/recurring-incomes
   * Criar renda recorrente
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { description, amount, category_id, day_of_month, day_type, business_day_number, start_date, end_date } = req.body;

      // Validação: aceita dia fixo OU dia útil
      const hasFixedDay = day_of_month !== undefined && day_of_month !== null;
      const hasBusinessDay = day_type === 'business_day' && business_day_number !== undefined && business_day_number !== null;

      if (!description || !amount || !hasFixedDay && !hasBusinessDay) {
        res.status(400).json({ error: 'Descrição, valor e dia do mês são obrigatórios' });
        return;
      }

      const income = await RecurringIncomeService.createRecurringIncome(req.user.id, {
        description,
        amount,
        category_id,
        day_of_month: hasBusinessDay ? null : day_of_month,
        day_type: day_type || 'fixed',
        business_day_number: hasBusinessDay ? business_day_number : null,
        start_date,
        end_date,
      });

      res.status(201).json(income);
    } catch (error) {
      next(error);
    }
  },

  /**
   * PUT /api/recurring-incomes/:id
   * Atualizar renda recorrente
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { description, amount, category_id, day_of_month, end_date } = req.body;

      const income = await RecurringIncomeService.updateRecurringIncome(id, req.user.id, {
        description,
        amount,
        category_id,
        day_of_month,
        end_date,
      });

      res.status(200).json(income);
    } catch (error) {
      if (error instanceof Error && error.message === 'Renda recorrente não encontrada') {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  },

  /**
   * DELETE /api/recurring-incomes/:id
   * Desativar renda recorrente
   */
  async deactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      await RecurringIncomeService.deactivateRecurringIncome(id, req.user.id);

      res.status(204).send();
    } catch (error) {
      if (error instanceof Error && error.message === 'Renda recorrente não encontrada') {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  },

  /**
   * POST /api/recurring-incomes/generate/:month/:year
   * Gerar transações de renda recorrente para um mês específico
   */
  async generateForMonth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { month, year } = req.params;

      const transactions = await RecurringIncomeService.generateIncomeTransactionsForMonth(
        req.user.id,
        parseInt(month),
        parseInt(year)
      );

      res.status(200).json({
        message: `${transactions.length} transações geradas`,
        transactions,
      });
    } catch (error) {
      next(error);
    }
  },
};
