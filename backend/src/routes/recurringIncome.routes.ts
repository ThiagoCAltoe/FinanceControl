import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { RecurringIncomeController } from '../controllers/recurring-income.controller';

const router = Router();

// Aplicar autenticação em todas as rotas
router.use(authenticate);

// Listar rendas recorrentes
router.get('/', RecurringIncomeController.list);

// Criar renda recorrente
router.post('/', RecurringIncomeController.create);

// Atualizar renda recorrente
router.put('/:id', RecurringIncomeController.update);

// Desativar renda recorrente
router.delete('/:id', RecurringIncomeController.deactivate);

// Gerar transações para um mês específico
router.post('/generate/:month/:year', RecurringIncomeController.generateForMonth);

export default router;
