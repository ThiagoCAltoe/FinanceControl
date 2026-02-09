import { Request, Response, NextFunction } from 'express';
import { ErrorResponse } from '../models/types';

/**
 * Middleware global para tratamento de erros
 */
export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  console.error('❌ Erro capturado:', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
  });

  // Erro de validação do express-validator
  if (err.name === 'ValidationError') {
    const response: ErrorResponse = {
      error: 'Erro de validação',
      details: err.details,
    };
    res.status(400).json(response);
    return;
  }

  // Erro de banco de dados (PostgreSQL)
  if (err.code) {
    // Violação de constraint unique
    if (err.code === '23505') {
      const response: ErrorResponse = {
        error: 'Registro duplicado',
        details: err.detail,
      };
      res.status(409).json(response);
      return;
    }

    // Violação de foreign key
    if (err.code === '23503') {
      const response: ErrorResponse = {
        error: 'Referência inválida',
        details: err.detail,
      };
      res.status(400).json(response);
      return;
    }

    // Violação de constraint check
    if (err.code === '23514') {
      const response: ErrorResponse = {
        error: 'Valor inválido',
        details: err.detail,
      };
      res.status(400).json(response);
      return;
    }
  }

  // Erro genérico
  const response: ErrorResponse = {
    error: err.message || 'Erro interno do servidor',
    ...(process.env.NODE_ENV === 'development' && { details: err.stack }),
  };

  res.status(err.statusCode || 500).json(response);
};

/**
 * Middleware para rotas não encontradas
 */
export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    error: 'Rota não encontrada',
    path: req.path,
  });
};
