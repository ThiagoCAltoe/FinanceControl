import rateLimit from 'express-rate-limit';

/**
 * Rate limiter geral para todas as rotas
 * 1000 requisições por hora por IP
 */
export const generalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '3600000'), // 1 hora
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '1000'),
  message: {
    error: 'Muitas requisições. Tente novamente mais tarde.',
    retryAfter: '1 hour',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Rate limiter para rotas de autenticação
 * 10 tentativas a cada 15 minutos
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 10,
  message: {
    error: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
    retryAfter: '15 minutes',
  },
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // Não contar requisições bem-sucedidas
});

/**
 * Rate limiter para API Keys (mais permissivo)
 * 5000 requisições por hora
 */
export const apiKeyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hora
  max: 5000,
  message: {
    error: 'Limite de requisições via API Key atingido. Tente novamente mais tarde.',
    retryAfter: '1 hour',
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Usar API Key como identificador ao invés do IP
  keyGenerator: (req) => {
    return req.headers['x-api-key'] as string || req.ip;
  },
});
