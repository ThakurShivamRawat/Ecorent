import { Router } from 'express';
import { createAdminController } from '../controllers/adminController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createAdminRoutes(env) {
  const router = Router();
  const controller = createAdminController();
  const { authenticateJWT, requireAdmin } = createAuthMiddleware(env);

  router.use(authenticateJWT, requireAdmin);
  router.get('/stats', asyncHandler(controller.getStats));
  router.get('/users', asyncHandler(controller.getAllUsers));
  router.delete('/users/:userId', asyncHandler(controller.deactivateUser));
  router.get('/items', asyncHandler(controller.getAllItems));
  router.delete('/items/:itemId', asyncHandler(controller.deleteItem));
  router.get('/transactions', asyncHandler(controller.getAllTransactions));
  router.get('/reviews', asyncHandler(controller.getAllReviews));
  router.delete('/reviews/:reviewId', asyncHandler(controller.deleteReview));

  return router;
}
