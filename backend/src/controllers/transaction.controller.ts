import { Request, Response, NextFunction } from 'express';
import { TransactionService } from '../services/transaction.service';
import type { CreateTransactionRequest, QuickTransactionRequest } from '../models/types';

export const TransactionController = {
  /**
   * POST /api/transactions
   * Criar nova transação (com suporte a parcelamento)
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const data = req.body as CreateTransactionRequest;

      // Validação
      if (!data.type || !data.description || !data.amount || !data.transaction_date) {
        res.status(400).json({ error: 'Tipo, descrição, valor e data são obrigatórios' });
        return;
      }

      const validTypes = ['card_expense', 'recurring_bill', 'recurring_bill_limited', 'one_time_bill', 'fixed_income', 'variable_income'];
      if (!validTypes.includes(data.type)) {
        res.status(400).json({ error: 'Tipo de transação inválido' });
        return;
      }

      const result = await TransactionService.createTransaction(req.user.id, data);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * POST /api/transactions/quick
   * Criar transação rápida (para automação)
   */
  async quick(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { description, amount, credit_card_id } = req.body as QuickTransactionRequest;

      // Validação
      if (!description || !amount || !credit_card_id) {
        res.status(400).json({ error: 'Descrição, valor e ID do cartão são obrigatórios' });
        return;
      }

      const transaction = await TransactionService.quickTransaction(
        req.user.id,
        description,
        amount,
        credit_card_id
      );

      res.status(201).json(transaction);
    } catch (error) {
      if (error instanceof Error && error.message === 'Cartão não encontrado') {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  },

  /**
   * GET /api/transactions
   * Listar transações com filtros
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const filters = {
        type: req.query.type as any,
        category_id: req.query.category_id as string,
        credit_card_id: req.query.credit_card_id as string,
        bank_account_id: req.query.bank_account_id as string,
        start_date: req.query.start_date as string,
        end_date: req.query.end_date as string,
        is_paid: req.query.is_paid ? req.query.is_paid === 'true' : undefined
      };

      const transactions = await TransactionService.listTransactions(req.user.id, filters);
      res.status(200).json(transactions);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/transactions/:id
   * Buscar transação por ID
   */
  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const transaction = await TransactionService.getTransaction(id, req.user.id);

      if (!transaction) {
        res.status(404).json({ error: 'Transação não encontrada' });
        return;
      }

      res.status(200).json(transaction);
    } catch (error) {
      next(error);
    }
  },

  /**
   * PUT /api/transactions/:id
   * Atualizar transação
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { description, amount, category_id, due_date, is_paid, notes, tags } = req.body;

      const transaction = await TransactionService.updateTransaction(id, req.user.id, {
        description,
        amount,
        category_id,
        due_date,
        is_paid,
        notes,
        tags
      });

      if (!transaction) {
        res.status(404).json({ error: 'Transação não encontrada' });
        return;
      }

      res.status(200).json(transaction);
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/transactions/:id
   * Deletar transação (e parcelas se houver)
   */
  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(id)) {
        res.status(400).json({ error: 'ID de transação inválido' });
        return;
      }

      const deleted = await TransactionService.deleteTransaction(id, req.user.id);

      if (!deleted) {
        res.status(404).json({ error: 'Transação não encontrada' });
        return;
      }

      res.status(200).json({ success: true, message: 'Transação deletada com sucesso' });
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/transactions/:id/installments
   * Buscar informações das parcelas
   */
  async getInstallments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const info = await TransactionService.getInstallmentsInfo(id, req.user.id);

      if (!info) {
        res.status(404).json({ error: 'Transação não encontrada' });
        return;
      }

      res.status(200).json(info);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/transactions/month/:month/:year
   * Buscar transações de um mês específico (visão mensal unificada)
   */
  async getMonth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { month, year } = req.params;
      const monthNum = parseInt(month);
      const yearNum = parseInt(year);

      if (isNaN(monthNum) || isNaN(yearNum) || monthNum < 1 || monthNum > 12) {
        res.status(400).json({ error: 'Mês ou ano inválido' });
        return;
      }

      const result = await TransactionService.getMonthTransactions(req.user.id, monthNum, yearNum);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * POST /api/transactions/:id/advance
   * Adiantar parcelas para fatura atual
   */
  async advanceInstallments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { installments, discount } = req.body as { installments: number[]; discount?: number };

      if (!installments || !Array.isArray(installments) || installments.length === 0) {
        res.status(400).json({ error: 'Informe as parcelas a adiantar' });
        return;
      }

      const result = await TransactionService.advanceInstallments(id, req.user.id, installments, discount);

      let message = `${result.advanced} parcela(s) adiantada(s) para ${new Date(result.targetDate).toLocaleDateString('pt-BR')}`;
      if (result.discount && result.discount > 0) {
        message += `\nDesconto de R$ ${result.discount.toFixed(2)} aplicado!`;
      }

      res.status(200).json({
        success: true,
        message
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'Transação não encontrada') {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  }
};
