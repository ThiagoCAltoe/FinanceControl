import { Request, Response, NextFunction } from 'express';
import { InvoiceService } from '../services/invoice.service';
import type { PayInvoiceRequest } from '../models/types';

export const InvoiceController = {
  /**
   * GET /api/invoices
   * Listar faturas do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const creditCardId = req.query.credit_card_id as string;
      const status = req.query.status as any;

      // Garantir que as faturas existam
      if (creditCardId) {
        await InvoiceService.ensureInvoicesExist(req.user.id, creditCardId);
      }

      const invoices = await InvoiceService.listInvoicesWithCurrentAmount(req.user.id, creditCardId, status);
      res.status(200).json(invoices);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/invoices/:id
   * Buscar fatura por ID
   */
  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const invoice = await InvoiceService.getInvoice(id, req.user.id);

      if (!invoice) {
        res.status(404).json({ error: 'Fatura não encontrada' });
        return;
      }

      // Se a fatura está aberta, calcular o valor atual das transações
      if (invoice.status === 'open') {
        const currentAmount = await InvoiceService.calculateCurrentAmount(
          req.user.id,
          invoice.credit_card_id,
          invoice.reference_month,
          invoice.reference_year
        );
        res.status(200).json({ ...invoice, current_amount: currentAmount });
        return;
      }

      res.status(200).json(invoice);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/invoices/card/:cardId/current
   * Obter ou criar fatura atual do cartão
   */
  async getCurrentByCard(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { cardId } = req.params;

      const now = new Date();
      const month = now.getMonth() + 1; // 1-12
      const year = now.getFullYear();

      let invoice = await InvoiceService.getOrCreateInvoice(req.user.id, cardId, month, year);

      // Se a fatura está aberta, calcular o valor atual das transações
      if (invoice.status === 'open') {
        const currentAmount = await InvoiceService.calculateCurrentAmount(
          req.user.id,
          cardId,
          month,
          year
        );
        invoice = { ...invoice, current_amount: currentAmount };
      }

      res.status(200).json(invoice);
    } catch (error) {
      if (error instanceof Error && error.message === 'Cartão não encontrado') {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  },

  /**
   * POST /api/invoices/:id/close
   * Fechar fatura (calcular total)
   */
  async close(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const invoice = await InvoiceService.closeInvoice(id, req.user.id);
      res.status(200).json(invoice);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada') || error.message.includes('já foi fechada')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * POST /api/invoices/:id/reopen
   * Reabrir fatura fechada
   */
  async reopen(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const invoice = await InvoiceService.reopenInvoice(id, req.user.id);
      res.status(200).json(invoice);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada') || error.message.includes('já está aberta')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * POST /api/invoices/:id/recalculate
   * Recalcular fatura (total e paid)
   */
  async recalculate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const invoice = await InvoiceService.recalculateInvoice(id, req.user.id);
      res.status(200).json(invoice);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * POST /api/invoices/:id/pay
   * Pagar fatura (total ou parcial)
   */
  async pay(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { amount, payment_date, payment_method, notes } = req.body as PayInvoiceRequest;

      const invoice = await InvoiceService.payInvoice(
        id,
        req.user.id,
        amount,
        payment_date ? new Date(payment_date) : undefined,
        payment_method,
        notes
      );

      res.status(200).json(invoice);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada') || error.message.includes('Feche a fatura')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * POST /api/invoices/:fromId/transfer-credit/:toId
   * Transferir crédito de uma fatura para outra
   */
  async transferCredit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { fromId } = req.params;
      const { toId } = req.params;

      const result = await InvoiceService.transferCredit(fromId, toId, req.user.id);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada') || error.message.includes('não tem')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * GET /api/invoices/:id/transactions
   * Listar transações de uma fatura
   */
  async getTransactions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const transactions = await InvoiceService.getInvoiceTransactions(id, req.user.id);
      res.status(200).json(transactions);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada')) {
          res.status(404).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * GET /api/invoices/:id/payments
   * Listar pagamentos de uma fatura
   */
  async getPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const payments = await InvoiceService.getInvoicePayments(id, req.user.id);
      res.status(200).json(payments);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrada')) {
          res.status(404).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * DELETE /api/invoices/payments/:paymentId
   * Deletar um pagamento de fatura
   */
  async deletePayment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { paymentId } = req.params;

      await InvoiceService.deletePayment(paymentId, req.user.id);
      res.status(200).json({ success: true });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('não encontrado') || error.message.includes('Não autorizado')) {
          res.status(400).json({ error: error.message });
          return;
        }
      }
      next(error);
    }
  },

  /**
   * GET /api/invoices/payments/all
   * Listar todos os pagamentos de fatura do usuário
   */
  async getAllPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const result = await InvoiceService.getAllPayments(req.user.id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/invoices/:id/review
   * Dados completos para revisão de fatura
   */
  async review(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const data = await InvoiceService.getInvoiceReview(id, req.user.id);
      res.status(200).json(data);
    } catch (error) {
      if (error instanceof Error && error.message.includes('não encontrada')) {
        res.status(404).json({ error: error.message });
        return;
      }
      next(error);
    }
  }
};
