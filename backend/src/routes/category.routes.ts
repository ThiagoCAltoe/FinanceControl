import { Router } from 'express';
import { CategoryController } from '../controllers/category.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de categorias são protegidas
router.post('/', authenticate, CategoryController.create);
router.get('/', authenticate, CategoryController.list);
router.get('/:id', authenticate, CategoryController.getById);
router.put('/:id', authenticate, CategoryController.update);
router.delete('/:id', authenticate, CategoryController.delete);

export default router;
