import { Router } from 'express';
import { createReviewController } from '../controllers/reviewController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createReviewRoutes(env) {
  const router = Router();
  const controller = createReviewController();
  const { authenticateJWT } = createAuthMiddleware(env);

  router.get('/item/:itemId', asyncHandler(controller.getItemReviews));
  router.post('/add', authenticateJWT, asyncHandler(controller.submitReview));
  router.delete('/delete/:reviewId', authenticateJWT, asyncHandler(controller.deleteReview));

  return router;
}
