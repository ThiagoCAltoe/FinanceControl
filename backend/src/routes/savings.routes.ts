import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { SavingsController } from '../controllers/savings.controller';

const router = Router();

router.use(authenticate);

// Caixinhas
router.get('/', SavingsController.listBoxes);
router.post('/', SavingsController.createBox);
router.put('/:id', SavingsController.updateBox);
router.delete('/:id', SavingsController.deleteBox);

// Movimentos
router.get('/movements', SavingsController.listMovements);
router.post('/movements', SavingsController.addMovement);
router.delete('/movements/:id', SavingsController.deleteMovement);

// Transferir sobra para caixinha
router.post('/transfer', SavingsController.transfer);

// Resumo do mês
router.get('/month/:month/:year', SavingsController.monthSummary);

export default router;
