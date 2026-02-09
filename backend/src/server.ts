import dotenv from 'dotenv';

// Carregar variáveis de ambiente ANTES de qualquer import
dotenv.config();

import app from './app';
import { testConnection } from './config/database';
import { EncryptionService } from './services/encryption.service';

const PORT = process.env.PORT || 5000;

/**
 * Inicializa o servidor
 */
async function startServer() {
  try {
    // Validar variáveis de ambiente críticas
    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET não está definido');
      process.exit(1);
    }

    if (!process.env.ENCRYPTION_KEY) {
      console.error('ENCRYPTION_KEY não está definido');
      process.exit(1);
    }

    // Validar chave de criptografia
    if (!EncryptionService.validateEncryptionKey()) {
      console.error('ENCRYPTION_KEY inválida');
      process.exit(1);
    }

    // Testar conexão com o banco
    const dbConnected = await testConnection();
    if (!dbConnected) {
      console.error('Erro ao conectar com o PostgreSQL');
      process.exit(1);
    }

    // Iniciar servidor
    app.listen(PORT, () => {
      console.log(`FinControl API rodando na porta ${PORT}`);
    });

    // Tratamento de sinais de encerramento
    process.on('SIGTERM', gracefulShutdown);
    process.on('SIGINT', gracefulShutdown);

  } catch (error) {
    console.error('Erro ao iniciar servidor:', error);
    process.exit(1);
  }
}

/**
 * Encerra o servidor gracefully
 */
function gracefulShutdown() {
  console.log('Encerrando servidor...');
  process.exit(0);
}

// Tratamento de erros não capturados
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});

// Iniciar servidor
startServer();
