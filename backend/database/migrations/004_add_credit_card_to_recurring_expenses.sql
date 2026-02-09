-- Adicionar campo credit_card_id na tabela recurring_expenses
-- Permite criar assinaturas de cartão de crédito (Netflix, Spotify, etc)

ALTER TABLE recurring_expenses
ADD COLUMN credit_card_id UUID REFERENCES credit_cards(id) ON DELETE SET NULL;

-- Criar índice para melhorar performance
CREATE INDEX idx_recurring_expenses_credit_card_id ON recurring_expenses(credit_card_id);
