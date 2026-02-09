-- ============================================
-- SCHEMA COMPLETO - SISTEMA FINANCEIRO PESSOAL
-- ============================================

-- Extensão para UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Extensão para criptografia (pgcrypto)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================
-- TABELA: users
-- ============================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- ============================================
-- TABELA: api_keys
-- Permite múltiplas API Keys por usuário para diferentes automações
-- ============================================
CREATE TABLE IF NOT EXISTS api_keys (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key_hash VARCHAR(255) NOT NULL,
    name VARCHAR(100) NOT NULL,
    last_used_at TIMESTAMP,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_key_hash ON api_keys(key_hash);

-- ============================================
-- TABELA: categories
-- Categorias de gastos/receitas
-- ============================================
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('expense', 'income')),
    color VARCHAR(7),
    icon VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
CREATE INDEX IF NOT EXISTS idx_categories_type ON categories(type);

-- ============================================
-- TABELA: bank_accounts
-- Contas bancárias do usuário
-- ============================================
CREATE TABLE IF NOT EXISTS bank_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    bank_name VARCHAR(100),
    account_type VARCHAR(20) CHECK (account_type IN ('checking', 'savings', 'investment')),
    initial_balance_encrypted TEXT,
    initial_balance_iv VARCHAR(32),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_user_id ON bank_accounts(user_id);

-- ============================================
-- TABELA: credit_cards
-- Cartões de crédito
-- ============================================
CREATE TABLE IF NOT EXISTS credit_cards (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    brand VARCHAR(50),
    credit_limit_encrypted TEXT,
    credit_limit_iv VARCHAR(32),
    closing_day INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
    due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_credit_cards_user_id ON credit_cards(user_id);

-- ============================================
-- TABELA: transactions
-- Tabela MESTRE para todas as transações
-- ============================================
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Tipo de transação
    type VARCHAR(50) NOT NULL CHECK (type IN (
        'card_expense',
        'recurring_bill',
        'recurring_bill_limited',
        'one_time_bill',
        'fixed_income',
        'variable_income'
    )),

    -- Descrição e categoria
    description VARCHAR(255) NOT NULL,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,

    -- Valor criptografado
    amount_encrypted TEXT NOT NULL,
    amount_iv VARCHAR(32) NOT NULL,

    -- Datas
    transaction_date DATE NOT NULL,
    due_date DATE,

    -- Parcelamento (para card_expense)
    installments INTEGER DEFAULT 1,
    current_installment INTEGER DEFAULT 1,
    parent_transaction_id UUID REFERENCES transactions(id) ON DELETE CASCADE,

    -- Recorrência (para recurring_bill*)
    is_recurring BOOLEAN DEFAULT false,
    recurrence_frequency VARCHAR(20) CHECK (recurrence_frequency IN ('monthly', 'yearly', 'weekly')),
    recurrence_end_date DATE,
    recurrence_total_months INTEGER,
    recurrence_current_month INTEGER,

    -- Relacionamentos
    credit_card_id UUID REFERENCES credit_cards(id) ON DELETE SET NULL,
    bank_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,

    -- Status
    is_paid BOOLEAN DEFAULT false,
    paid_at TIMESTAMP,

    -- Metadata
    notes TEXT,
    tags VARCHAR(255)[],

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type);
CREATE INDEX IF NOT EXISTS idx_transactions_transaction_date ON transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_credit_card_id ON transactions(credit_card_id);
CREATE INDEX IF NOT EXISTS idx_transactions_category_id ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_transactions_parent_id ON transactions(parent_transaction_id);
CREATE INDEX IF NOT EXISTS idx_transactions_is_recurring ON transactions(is_recurring);

-- ============================================
-- TABELA: recurring_incomes
-- Rendas recorrentes (salário, aluguel, etc)
-- ============================================
CREATE TABLE IF NOT EXISTS recurring_incomes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    description VARCHAR(255) NOT NULL,
    amount_encrypted TEXT NOT NULL,
    amount_iv VARCHAR(32) NOT NULL,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    day_of_month INTEGER CHECK (day_of_month BETWEEN 1 AND 31),
    day_type VARCHAR(20) DEFAULT 'fixed' CHECK (day_type IN ('fixed', 'business_day')),
    business_day_number INTEGER CHECK (business_day_number BETWEEN 1 AND 23),
    is_active BOOLEAN DEFAULT true,
    start_date DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_recurring_incomes_user_id ON recurring_incomes(user_id);
CREATE INDEX IF NOT EXISTS idx_recurring_incomes_is_active ON recurring_incomes(is_active);

-- ============================================
-- TABELA: card_invoices
-- Faturas de cartão de crédito (ciclos de fechamento)
-- ============================================
CREATE TABLE IF NOT EXISTS card_invoices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credit_card_id UUID NOT NULL REFERENCES credit_cards(id) ON DELETE CASCADE,

    -- Período da fatura
    reference_month INTEGER NOT NULL CHECK (reference_month BETWEEN 1 AND 12),
    reference_year INTEGER NOT NULL,
    closing_date DATE NOT NULL,
    due_date DATE NOT NULL,

    -- Valor total criptografado
    total_amount_encrypted TEXT,
    total_amount_iv VARCHAR(32),

    -- Pagamentos
    paid_amount_encrypted TEXT,
    paid_amount_iv VARCHAR(32),

    -- Status
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'paid', 'overdue')),
    closed_at TIMESTAMP,
    paid_at TIMESTAMP,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE(credit_card_id, reference_month, reference_year)
);

CREATE INDEX IF NOT EXISTS idx_card_invoices_user_id ON card_invoices(user_id);
CREATE INDEX IF NOT EXISTS idx_card_invoices_card_id ON card_invoices(credit_card_id);
CREATE INDEX IF NOT EXISTS idx_card_invoices_status ON card_invoices(status);
CREATE INDEX IF NOT EXISTS idx_card_invoices_reference ON card_invoices(reference_year, reference_month);

-- ============================================
-- TABELA: invoice_payments
-- Histórico de pagamentos de faturas (para adiantamentos)
-- ============================================
CREATE TABLE IF NOT EXISTS invoice_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id UUID NOT NULL REFERENCES card_invoices(id) ON DELETE CASCADE,

    amount_encrypted TEXT NOT NULL,
    amount_iv VARCHAR(32) NOT NULL,

    payment_date DATE NOT NULL,
    payment_method VARCHAR(50),
    notes TEXT,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice_id ON invoice_payments(invoice_id);

-- ============================================
-- FUNÇÃO: Atualizar updated_at automaticamente
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers
DROP TRIGGER IF EXISTS update_users_updated_at ON users;
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_bank_accounts_updated_at ON bank_accounts;
CREATE TRIGGER update_bank_accounts_updated_at BEFORE UPDATE ON bank_accounts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_credit_cards_updated_at ON credit_cards;
CREATE TRIGGER update_credit_cards_updated_at BEFORE UPDATE ON credit_cards FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_transactions_updated_at ON transactions;
CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_card_invoices_updated_at ON card_invoices;
CREATE TRIGGER update_card_invoices_updated_at BEFORE UPDATE ON card_invoices FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_recurring_incomes_updated_at ON recurring_incomes;
CREATE TRIGGER update_recurring_incomes_updated_at BEFORE UPDATE ON recurring_incomes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- VIEWS ÚTEIS
-- ============================================

-- View para transações com categoria
CREATE OR REPLACE VIEW transactions_with_category AS
SELECT
    t.*,
    c.name as category_name,
    c.color as category_color,
    c.icon as category_icon,
    cc.name as credit_card_name,
    ba.name as bank_account_name
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
LEFT JOIN credit_cards cc ON t.credit_card_id = cc.id
LEFT JOIN bank_accounts ba ON t.bank_account_id = ba.id;
