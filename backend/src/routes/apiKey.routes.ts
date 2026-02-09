import { Router } from 'express';
import { ApiKeyController } from '../controllers/apiKey.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de API Key são protegidas (requerem JWT)
router.post('/', authenticate, ApiKeyController.create);
router.get('/', authenticate, ApiKeyController.list);
router.delete('/:id', authenticate, ApiKeyController.delete);

export default router;
