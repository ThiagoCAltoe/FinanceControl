/**
 * Rotas do WhatsApp
 */

import { Router } from 'express';
import { WhatsAppController } from '../controllers/whatsapp.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Webhook da Evolution API (sem autenticação - será validado por IP se necessário)
router.post('/webhook', WhatsAppController.webhook);

// Status da conexão (protegido por autenticação)
router.get('/status', authenticate, WhatsAppController.status);

// Verificação de número WhatsApp
router.post('/send-code', authenticate, WhatsAppController.sendCode);
router.post('/verify-code', authenticate, WhatsAppController.verifyCode);
router.delete('/unlink', authenticate, WhatsAppController.unlink);

export default router;
