/**
 * Rotas de Despesas Recorrentes
 */

import { Router } from 'express';
import { RecurringExpenseController } from '../controllers/recurring-expense.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Listar despesas recorrentes
router.get('/', authenticate, RecurringExpenseController.listRecurringExpenses);

// Criar assinatura de cartão
router.post('/card-subscription', authenticate, RecurringExpenseController.createCardSubscription);

// Atualizar despesa recorrente
router.put('/:id', authenticate, RecurringExpenseController.updateRecurringExpense);

// Desativar despesa recorrente
router.patch('/:id/deactivate', authenticate, RecurringExpenseController.deactivateRecurringExpense);

// Deletar despesa recorrente
router.delete('/:id', authenticate, RecurringExpenseController.deleteRecurringExpense);

export default router;
