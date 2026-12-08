import jwt from 'jsonwebtoken';

/**
 * Creates an HS256 JWT matching Spring Boot JwtToken.createToken:
 * - sub: userId (MongoDB ObjectId string)
 * - iat & exp: issued now, expires in 24h (configurable via jwtExpiresIn)
 */
export function createJwtToken(user, { jwtSecret, jwtExpiresIn = '24h' }) {
  const userId = (user._id || user.userId).toString();
  return jwt.sign({ role: user.role }, jwtSecret, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: jwtExpiresIn,
  });
}

export function verifyJwtToken(token, jwtSecret) {
  return jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
}
