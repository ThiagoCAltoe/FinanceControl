-- Tabela para códigos de verificação de WhatsApp
CREATE TABLE IF NOT EXISTS whatsapp_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  whatsapp_number VARCHAR(20) NOT NULL,
  code VARCHAR(6) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  is_used BOOLEAN DEFAULT FALSE
);

-- Criar índice para buscar por user_id e código
CREATE INDEX IF NOT EXISTS idx_whatsapp_verifications_user_code ON whatsapp_verifications(user_id, code) WHERE is_used = FALSE;

-- Criar índice para buscar por número (validação de número único)
CREATE INDEX IF NOT EXISTS idx_whatsapp_verifications_number ON whatsapp_verifications(whatsapp_number);

-- Adicionar constraint de número único na tabela users (um número só pode estar vinculado a uma conta)
ALTER TABLE users ADD CONSTRAINT unique_whatsapp_number UNIQUE (whatsapp_number);
