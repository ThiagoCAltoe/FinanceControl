// ============================================
// TIPOS TYPESCRIPT - SISTEMA FINANCEIRO
// ============================================

export interface User {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  whatsapp_number: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface UserPublic {
  id: string;
  name: string;
  email: string;
  whatsapp_number: string | null;
  created_at: Date;
}

export interface ApiKey {
  id: string;
  user_id: string;
  key_hash: string;
  name: string;
  last_used_at: Date | null;
  is_active: boolean;
  created_at: Date;
  expires_at: Date | null;
}

export interface ApiKeyPublic {
  id: string;
  name: string;
  last_used_at: Date | null;
  is_active: boolean;
  created_at: Date;
  expires_at: Date | null;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  type: 'expense' | 'income';
  color: string | null;
  icon: string | null;
  keywords: string[];
  created_at: Date;
}

export interface BankAccount {
  id: string;
  user_id: string;
  name: string;
  bank_name: string | null;
  account_type: 'checking' | 'savings' | 'investment' | null;
  initial_balance_encrypted: string | null;
  initial_balance_iv: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface BankAccountWithBalance extends BankAccount {
  initial_balance: number | null;
}

export interface CreditCard {
  id: string;
  user_id: string;
  name: string;
  brand: string | null;
  credit_limit_encrypted: string | null;
  credit_limit_iv: string | null;
  closing_day: number;
  due_day: number;
  is_active: boolean;
  whatsapp_alias: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CreditCardWithLimit extends CreditCard {
  credit_limit: number | null;
}

export type TransactionType =
  | 'card_expense'
  | 'recurring_bill'
  | 'recurring_bill_limited'
  | 'one_time_bill'
  | 'fixed_income'
  | 'variable_income';

export type RecurrenceFrequency = 'monthly' | 'yearly' | 'weekly';

export interface Transaction {
  id: string;
  user_id: string;
  type: TransactionType;
  description: string;
  category_id: string | null;
  amount_encrypted: string;
  amount_iv: string;
  transaction_date: Date;
  due_date: Date | null;
  installments: number;
  current_installment: number;
  parent_transaction_id: string | null;
  is_recurring: boolean;
  recurrence_frequency: RecurrenceFrequency | null;
  recurrence_end_date: Date | null;
  recurrence_total_months: number | null;
  recurrence_current_month: number | null;
  credit_card_id: string | null;
  bank_account_id: string | null;
  is_paid: boolean;
  paid_at: Date | null;
  notes: string | null;
  tags: string[] | null;
  created_at: Date;
  updated_at: Date;
}

export interface TransactionWithAmount extends Transaction {
  amount: number;
}

export interface TransactionWithDetails extends TransactionWithAmount {
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  credit_card_name: string | null;
  bank_account_name: string | null;
}

export type InvoiceStatus = 'open' | 'closed' | 'paid' | 'overdue';

export interface CardInvoice {
  id: string;
  user_id: string;
  credit_card_id: string;
  reference_month: number;
  reference_year: number;
  closing_date: Date;
  due_date: Date;
  total_amount_encrypted: string | null;
  total_amount_iv: string | null;
  paid_amount_encrypted: string | null;
  paid_amount_iv: string | null;
  status: InvoiceStatus;
  closed_at: Date | null;
  paid_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface CardInvoiceWithAmounts extends CardInvoice {
  total_amount: number | null;
  paid_amount: number | null;
  current_amount?: number;  // Para faturas abertas, valor atual calculado das transações
}

export interface InvoicePayment {
  id: string;
  invoice_id: string;
  amount_encrypted: string;
  amount_iv: string;
  payment_date: Date;
  payment_method: string | null;
  notes: string | null;
  created_at: Date;
}

export interface InvoicePaymentWithAmount extends InvoicePayment {
  amount: number;
}

// ============================================
// REQUEST/RESPONSE TYPES
// ============================================

export interface AuthRegisterRequest {
  name: string;
  email: string;
  password: string;
}

export interface AuthLoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: UserPublic;
  token: string;
}

export interface CreateApiKeyRequest {
  name: string;
  expires_at?: Date;
}

export interface CreateApiKeyResponse {
  apiKey: string;
  id: string;
  name: string;
  expires_at: Date | null;
}

export interface CreateCategoryRequest {
  name: string;
  type: 'expense' | 'income';
  color?: string;
  icon?: string;
  keywords?: string[];
}

export interface CreateBankAccountRequest {
  name: string;
  bank_name?: string;
  account_type?: 'checking' | 'savings' | 'investment';
  initial_balance?: number;
}

export interface CreateCreditCardRequest {
  name: string;
  brand?: string;
  credit_limit?: number;
  closing_day: number;
  due_day: number;
}

export interface CreateTransactionRequest {
  type: TransactionType;
  description: string;
  amount: number;
  category_id?: string;
  transaction_date: string | Date;
  due_date?: string | Date;
  credit_card_id?: string;
  bank_account_id?: string;
  installments?: number;
  is_recurring?: boolean;
  recurrence_frequency?: RecurrenceFrequency;
  recurrence_end_date?: string | Date;
  recurrence_total_months?: number;
  notes?: string;
  tags?: string[];
}

export interface QuickTransactionRequest {
  description: string;
  amount: number;
  credit_card_id: string;
}

export interface PayInvoiceRequest {
  amount?: number;
  payment_date: string | Date;
  payment_method?: string;
  notes?: string;
}

// ============================================
// PROJECTION TYPES
// ============================================

export interface MonthlyIncomes {
  fixed: number;
  variable: number;
  total: number;
}

export interface MonthlyExpenses {
  recurring: number;
  installments: number;
  oneTime: number;
  total: number;
}

export interface MonthProjection {
  month: string;
  monthName: string;
  incomes: MonthlyIncomes;
  expenses: MonthlyExpenses;
  balance: number;
  availableToSpend: number;
}

export interface ProjectionSummary {
  totalIncome: number;
  totalExpenses: number;
  finalBalance: number;
}

export interface ProjectionResponse {
  projections: MonthProjection[];
  summary: ProjectionSummary;
}

// ============================================
// DASHBOARD TYPES
// ============================================

export interface CategorySummary {
  categoryName: string;
  categoryColor: string | null;
  amount: number;
  percentage: number;
}

export interface UpcomingExpense {
  id: string;
  description: string;
  amount: number;
  dueDate: Date;
  type: TransactionType;
  creditCardName?: string;
}

export interface CardInvoiceSummary {
  id: string | null;
  month: number;
  year: number;
  monthName: string;
  amount: number;
  dueDate: Date;
  closingDate: Date;
  status: 'open' | 'closed' | 'paid';
}

export interface CreditCardSummary {
  id: string;
  name: string;
  creditLimit: number | null;
  usagePercentage: number | null;
  invoices: CardInvoiceSummary[];
}

export interface DashboardResponse {
  currentMonth: {
    month: number;
    year: number;
    expectedIncome: number;
    receivedIncome: number;
    totalIncome: number;
    totalExpenses: number;
    balance: number;
    topCategories: CategorySummary[];
  };
  upcomingExpenses: UpcomingExpense[];
  recentTransactions: TransactionWithDetails[];
  creditCards: CreditCardSummary[];
}

// ============================================
// UTILITY TYPES
// ============================================

export interface ErrorResponse {
  error: string;
  details?: any;
  code?: string;
}

export interface SuccessResponse {
  success: boolean;
  message?: string;
  data?: any;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// ============================================
// JWT PAYLOAD
// ============================================

export interface JWTPayload {
  userId: string;
  iat?: number;
  exp?: number;
}

// ============================================
// EXPRESS REQUEST EXTENSION
// ============================================

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}
