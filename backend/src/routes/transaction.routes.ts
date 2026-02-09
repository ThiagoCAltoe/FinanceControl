import { Router } from 'express';
import { TransactionController } from '../controllers/transaction.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de transações são protegidas
router.post('/', authenticate, TransactionController.create);
router.post('/quick', authenticate, TransactionController.quick);
router.get('/', authenticate, TransactionController.list);
router.get('/month/:month/:year', authenticate, TransactionController.getMonth);
router.get('/:id', authenticate, TransactionController.getById);
router.get('/:id/installments', authenticate, TransactionController.getInstallments);
router.post('/:id/advance', authenticate, TransactionController.advanceInstallments);
router.put('/:id', authenticate, TransactionController.update);
router.delete('/:id', authenticate, TransactionController.delete);

export default router;
