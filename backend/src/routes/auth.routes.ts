import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Verifica se registro público está habilitado
const allowRegistration = process.env.ALLOW_PUBLIC_REGISTRATION === 'true';

// Rotas públicas
if (allowRegistration) {
  router.post('/register', AuthController.register);
} else {
  // Retorna erro amigável tentando registrar
  router.post('/register', (req, res) => {
    res.status(403).json({
      error: 'Registro desabilitado',
      message: 'O registro público está desabilitado neste momento.'
    });
  });
}

router.post('/login', AuthController.login);

// Rotas protegidas
router.get('/me', authenticate, AuthController.me);

export default router;
