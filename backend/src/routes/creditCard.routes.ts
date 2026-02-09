import { Router } from 'express';
import { CreditCardController } from '../controllers/creditCard.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de cartões são protegidas
router.post('/', authenticate, CreditCardController.create);
router.get('/', authenticate, CreditCardController.list);
router.get('/:id', authenticate, CreditCardController.getById);
router.put('/:id', authenticate, CreditCardController.update);
router.delete('/:id', authenticate, CreditCardController.delete);
router.patch('/:id/alias', authenticate, CreditCardController.updateAlias);

export default router;
