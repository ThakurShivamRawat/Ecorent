import { Router } from 'express';
import { createWishlistController } from '../controllers/wishlistController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createWishlistRoutes(env) {
  const router = Router();
  const controller = createWishlistController();
  const { authenticateJWT } = createAuthMiddleware(env);

  router.use(authenticateJWT);

  router.post('/toggle/:itemId', asyncHandler(controller.toggle));
  router.get('/', asyncHandler(controller.getWishlist));

  return router;
}
