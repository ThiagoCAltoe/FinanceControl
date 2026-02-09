-- Migration 005: Criar tabelas de caixinhas (savings boxes)

-- Tabela de caixinhas
CREATE TABLE IF NOT EXISTS savings_boxes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (type IN ('available', 'goal')),
    target_amount_encrypted TEXT,
    target_amount_iv VARCHAR(32),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_savings_boxes_user_id ON savings_boxes(user_id);
CREATE INDEX IF NOT EXISTS idx_savings_boxes_is_active ON savings_boxes(is_active);

DROP TRIGGER IF EXISTS update_savings_boxes_updated_at ON savings_boxes;
CREATE TRIGGER update_savings_boxes_updated_at
    BEFORE UPDATE ON savings_boxes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Tabela de movimentos (ajustes manuais + depósitos/saques de caixinhas)
CREATE TABLE IF NOT EXISTS savings_movements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    savings_box_id UUID REFERENCES savings_boxes(id) ON DELETE CASCADE,
    amount_encrypted TEXT NOT NULL,
    amount_iv VARCHAR(32) NOT NULL,
    description VARCHAR(255) NOT NULL,
    reference_month INTEGER NOT NULL CHECK (reference_month BETWEEN 1 AND 12),
    reference_year INTEGER NOT NULL CHECK (reference_year BETWEEN 2020 AND 2100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_savings_movements_user_id ON savings_movements(user_id);
CREATE INDEX IF NOT EXISTS idx_savings_movements_box_id ON savings_movements(savings_box_id);
CREATE INDEX IF NOT EXISTS idx_savings_movements_month_year ON savings_movements(reference_month, reference_year);
