import mongoose from 'mongoose';
import { ForbiddenError, UnauthorizedError } from '../errors/AppError.js';
import { USER_ACCOUNT_STATUS, USER_ROLES, User } from '../models/User.js';
import { verifyJwtToken } from '../utils/jwt.js';

export function createAuthMiddleware({ jwtSecret }) {
  async function authenticateJWT(req, _res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Authentication required. Please provide a Bearer token.');
      }

      const token = authHeader.slice(7).trim();
      if (!token) {
        throw new UnauthorizedError('Authentication required. Please provide a Bearer token.');
      }

      let decoded;
      try {
        decoded = verifyJwtToken(token, jwtSecret);
      } catch {
        throw new UnauthorizedError('Invalid or expired JWT token.');
      }

      if (!decoded?.sub || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
        throw new UnauthorizedError('Invalid JWT token subject.');
      }

      const user = await User.findById(decoded.sub);
      if (!user) {
        throw new UnauthorizedError('Authenticated user not found.');
      }

      if (user.accountStatus === USER_ACCOUNT_STATUS.DELETED) {
        throw new ForbiddenError('Account is deactivated');
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  }

  async function optionalAuth(req, res, next) {
    if (!req.headers.authorization) {
      req.user = null;
      return next();
    }
    return authenticateJWT(req, res, next);
  }

  function requireAdmin(req, _res, next) {
    if (!req.user || req.user.role !== USER_ROLES.ADMIN) {
      return next(
        new ForbiddenError('Access Denied: You do not have permission to perform this action.')
      );
    }
    return next();
  }

  return {
    authenticateJWT,
    optionalAuth,
    requireAdmin,
  };
}
