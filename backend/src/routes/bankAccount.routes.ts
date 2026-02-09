import { Router } from 'express';
import { BankAccountController } from '../controllers/bankAccount.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de contas são protegidas
router.post('/', authenticate, BankAccountController.create);
router.get('/', authenticate, BankAccountController.list);
router.get('/:id', authenticate, BankAccountController.getById);
router.put('/:id', authenticate, BankAccountController.update);
router.delete('/:id', authenticate, BankAccountController.delete);

export default router;
