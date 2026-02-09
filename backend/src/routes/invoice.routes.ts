import { Router } from 'express';
import { InvoiceController } from '../controllers/invoice.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Todas as rotas de faturas são protegidas
router.get('/', authenticate, InvoiceController.list);
router.get('/card/:cardId/current', authenticate, InvoiceController.getCurrentByCard);
router.get('/payments/all', authenticate, InvoiceController.getAllPayments);
router.get('/:id/review', authenticate, InvoiceController.review);
router.get('/:id', authenticate, InvoiceController.getById);
router.get('/:id/transactions', authenticate, InvoiceController.getTransactions);
router.get('/:id/payments', authenticate, InvoiceController.getPayments);
router.post('/:id/close', authenticate, InvoiceController.close);
router.post('/:id/reopen', authenticate, InvoiceController.reopen);
router.post('/:id/recalculate', authenticate, InvoiceController.recalculate);
router.post('/:id/pay', authenticate, InvoiceController.pay);
router.post('/:fromId/transfer-credit/:toId', authenticate, InvoiceController.transferCredit);
router.delete('/payments/:paymentId', authenticate, InvoiceController.deletePayment);

export default router;
