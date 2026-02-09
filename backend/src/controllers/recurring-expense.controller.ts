/**
 * Controller de Despesas Recorrentes
 */

import { Request, Response } from 'express';
import { RecurringExpenseService } from '../services/recurring-expense.service';
import { authenticate } from '../middleware/auth';

export const RecurringExpenseController = {
  /**
   * Listar despesas recorrentes do usuário
   */
  async listRecurringExpenses(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const expenses = await RecurringExpenseService.listRecurringExpenses(userId);
      res.json(expenses);
    } catch (error) {
      console.error('[RecurringExpenseController] Erro ao listar despesas recorrentes:', error);
      res.status(500).json({ error: 'Erro ao listar despesas recorrentes' });
    }
  },

  /**
   * Criar assinatura de cartão de crédito
   */
  async createCardSubscription(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { description, amount, credit_card_id, category_id, day_of_month } = req.body;

      if (!description || !amount || !credit_card_id || !day_of_month) {
        res.status(400).json({ error: 'Descrição, valor, cartão e dia do mês são obrigatórios' });
        return;
      }

      const expense = await RecurringExpenseService.createRecurringExpense(userId, {
        description,
        amount,
        credit_card_id,
        category_id,
        day_of_month,
        day_type: 'fixed'
      });

      res.json(expense);
    } catch (error) {
      console.error('[RecurringExpenseController] Erro ao criar assinatura:', error);
      res.status(500).json({ error: 'Erro ao criar assinatura' });
    }
  },

  /**
   * Atualizar despesa recorrente
   */
  async updateRecurringExpense(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const expense = await RecurringExpenseService.updateRecurringExpense(id, userId, req.body);
      res.json(expense);
    } catch (error: any) {
      console.error('[RecurringExpenseController] Erro ao atualizar despesa recorrente:', error);
      res.status(500).json({ error: error.message || 'Erro ao atualizar despesa recorrente' });
    }
  },

  /**
   * Desativar despesa recorrente
   */
  async deactivateRecurringExpense(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      await RecurringExpenseService.deactivateRecurringExpense(id, userId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[RecurringExpenseController] Erro ao desativar despesa recorrente:', error);
      res.status(500).json({ error: error.message || 'Erro ao desativar despesa recorrente' });
    }
  },

  /**
   * Deletar despesa recorrente
   */
  async deleteRecurringExpense(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      await RecurringExpenseService.deleteRecurringExpense(id, userId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[RecurringExpenseController] Erro ao deletar despesa recorrente:', error);
      res.status(500).json({ error: error.message || 'Erro ao deletar despesa recorrente' });
    }
  }
};
