-- Migração: Adicionar tabela recurring_incomes
-- Data: 2026-01-13

-- Tabela para rendas recorrentes (salário, aluguel, etc)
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

DROP TRIGGER IF EXISTS update_recurring_incomes_updated_at ON recurring_incomes;
CREATE TRIGGER update_recurring_incomes_updated_at BEFORE UPDATE ON recurring_incomes FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
