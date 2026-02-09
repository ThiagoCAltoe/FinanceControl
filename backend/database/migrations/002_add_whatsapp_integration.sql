-- ============================================
-- Migration: Adicionar integração WhatsApp
-- ============================================

-- Adicionar campo whatsapp_number na tabela users
-- Formato: 5527995803773 (sem @s.whatsapp.net)
ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp_number VARCHAR(20);

-- Criar índice para busca rápida por número
CREATE INDEX IF NOT EXISTS idx_users_whatsapp_number ON users(whatsapp_number);

-- Adicionar campo whatsapp_alias na tabela credit_cards
-- Exemplo: "nubank", "inter", "c99"
ALTER TABLE credit_cards ADD COLUMN IF NOT EXISTS whatsapp_alias VARCHAR(50);

-- Criar índice composto para busca rápida de cartão por usuário e alias
CREATE INDEX IF NOT EXISTS idx_credit_cards_user_alias ON credit_cards(user_id, whatsapp_alias);

-- Comentários
COMMENT ON COLUMN users.whatsapp_number IS 'Número WhatsApp vinculado para receber comandos (sem @s.whatsapp.net)';
COMMENT ON COLUMN credit_cards.whatsapp_alias IS 'Apelido do cartão usado nos comandos WhatsApp (ex: nubank, inter)';
