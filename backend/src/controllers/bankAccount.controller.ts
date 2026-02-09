import { Request, Response, NextFunction } from 'express';
import { BankAccountModel } from '../models/bankAccount.model';
import type { CreateBankAccountRequest } from '../models/types';

export const BankAccountController = {
  /**
   * POST /api/accounts
   * Criar nova conta bancária
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { name, bank_name, account_type, initial_balance } = req.body as CreateBankAccountRequest;

      // Validação
      if (!name) {
        res.status(400).json({ error: 'Nome da conta é obrigatório' });
        return;
      }

      if (account_type && !['checking', 'savings', 'investment'].includes(account_type)) {
        res.status(400).json({ error: 'Tipo de conta inválido' });
        return;
      }

      const account = await BankAccountModel.create(
        req.user.id,
        name,
        bank_name,
        account_type,
        initial_balance
      );

      res.status(201).json(account);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/accounts
   * Listar contas do usuário
   */
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const accounts = await BankAccountModel.findByUserId(req.user.id);
      res.status(200).json(accounts);
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/accounts/:id
   * Buscar conta por ID
   */
  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const account = await BankAccountModel.findById(id, req.user.id);

      if (!account) {
        res.status(404).json({ error: 'Conta não encontrada' });
        return;
      }

      res.status(200).json(account);
    } catch (error) {
      next(error);
    }
  },

  /**
   * PUT /api/accounts/:id
   * Atualizar conta
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;
      const { name, bank_name, account_type, initial_balance } = req.body;

      if (account_type && !['checking', 'savings', 'investment'].includes(account_type)) {
        res.status(400).json({ error: 'Tipo de conta inválido' });
        return;
      }

      const account = await BankAccountModel.update(id, req.user.id, {
        name,
        bank_name,
        account_type,
        initial_balance
      });

      if (!account) {
        res.status(404).json({ error: 'Conta não encontrada' });
        return;
      }

      res.status(200).json(account);
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/accounts/:id
   * Deletar conta
   */
  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Não autenticado' });
        return;
      }

      const { id } = req.params;

      const deleted = await BankAccountModel.delete(id, req.user.id);

      if (!deleted) {
        res.status(404).json({ error: 'Conta não encontrada' });
        return;
      }

      res.status(200).json({ success: true, message: 'Conta deletada com sucesso' });
    } catch (error) {
      next(error);
    }
  }
};
