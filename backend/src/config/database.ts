import { Pool, PoolClient, QueryResult } from 'pg';

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER || 'fincontrol_user',
  password: process.env.DB_PASSWORD || 'fincontrol_password',
  database: process.env.DB_NAME || 'fincontrol',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

/**
 * Executa uma query no banco de dados
 */
export const query = async <T = any>(
  text: string,
  params?: any[]
): Promise<QueryResult<T>> => {
  try {
    const res = await pool.query<T>(text, params);
    return res;
  } catch (error) {
    throw error;
  }
};

/**
 * Obtém um client do pool para transações
 */
export const getClient = async (): Promise<PoolClient> => {
  return await pool.connect();
};

/**
 * Testa a conexão com o banco de dados
 */
export const testConnection = async (): Promise<boolean> => {
  try {
    await query('SELECT NOW() as now');
    return true;
  } catch (error) {
    return false;
  }
};

/**
 * Fecha o pool de conexões
 */
export const closePool = async (): Promise<void> => {
  await pool.end();
};

export default {
  query,
  getClient,
  testConnection,
  closePool,
};
