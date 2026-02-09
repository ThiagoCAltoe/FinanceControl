-- Tabela de rendas recorrentes (rendas fixas configuradas)
CREATE TABLE IF NOT EXISTS recurring_incomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  description VARCHAR(255) NOT NULL,
  amount_encrypted BYTEA NOT NULL,
  amount_iv BYTEA NOT NULL,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  day_of_month INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  is_active BOOLEAN DEFAULT true,
  start_date DATE NOT NULL,
  end_date DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Index para buscar rendas recorrentes do usuário
CREATE INDEX idx_recurring_incomes_user_id ON recurring_incomes(user_id);
CREATE INDEX idx_recurring_incomes_active ON recurring_incomes(user_id, is_active);

-- Comentários
COMMENT ON TABLE recurring_incomes IS 'Rendas recorrentes configuradas pelo usuário';
COMMENT ON COLUMN recurring_incomes.day_of_month IS 'Dia do mês em que a renda deve ser gerada (1-31)';
COMMENT ON COLUMN recurring_incomes.start_date IS 'Data de início da renda recorrente';
COMMENT ON COLUMN recurring_incomes.end_date IS 'Data final opcional, após esta data a renda não é mais gerada';
