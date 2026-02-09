import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { generalLimiter } from './middleware/rateLimiter';

const app: Application = express();

// Confia no proxy reverso (nginx)
app.set('trust proxy', true);

// ============================================
// MIDDLEWARES GLOBAIS
// ============================================

// Helmet para segurança
app.use(helmet());

// CORS
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'];
app.use(
  cors({
    origin: (origin, callback) => {
      // Permitir requisições sem origin (mobile apps, Postman, etc)
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rate limiting global
app.use(generalLimiter);

// ============================================
// HEALTH CHECK
// ============================================

app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ============================================
// ROTAS DA API
// ============================================

app.get('/api', (req, res) => {
  res.json({
    name: 'FinControl API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      apiKeys: '/api/api-keys',
      cards: '/api/cards',
      accounts: '/api/accounts',
      categories: '/api/categories',
      transactions: '/api/transactions',
      invoices: '/api/invoices',
      recurringIncomes: '/api/recurring-incomes',
      projection: '/api/projection',
      dashboard: '/api/dashboard',
      savings: '/api/savings',
    },
  });
});

// Importar rotas
import authRoutes from './routes/auth.routes';
import apiKeyRoutes from './routes/apiKey.routes';
import categoryRoutes from './routes/category.routes';
import bankAccountRoutes from './routes/bankAccount.routes';
import creditCardRoutes from './routes/creditCard.routes';
import transactionRoutes from './routes/transaction.routes';
import invoiceRoutes from './routes/invoice.routes';
import recurringIncomeRoutes from './routes/recurringIncome.routes';
import recurringExpenseRoutes from './routes/recurring-expense.routes';
import dashboardRoutes from './routes/dashboard.routes';
import savingsRoutes from './routes/savings.routes';
import whatsappRoutes from './routes/whatsapp.routes';

// Registrar rotas
app.use('/api/auth', authRoutes);
app.use('/api/api-keys', apiKeyRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/accounts', bankAccountRoutes);
app.use('/api/cards', creditCardRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/recurring-incomes', recurringIncomeRoutes);
app.use('/api/recurring-expenses', recurringExpenseRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/savings', savingsRoutes);
app.use('/api/whatsapp', whatsappRoutes);

// ============================================
// ERRO 404 E HANDLER GLOBAL DE ERROS
// ============================================

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
