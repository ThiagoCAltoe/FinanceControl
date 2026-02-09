export const jwtConfig = {
  secret: process.env.JWT_SECRET || 'your_jwt_secret_here',
  expiresIn: process.env.JWT_EXPIRES_IN || '7d',
};

if (jwtConfig.secret === 'your_jwt_secret_here' && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET deve ser definido em produção!');
}

export default jwtConfig;
