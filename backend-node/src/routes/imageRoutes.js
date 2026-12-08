import { Router } from 'express';
import { createImageController } from '../controllers/imageController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createImageRoutes(env) {
  const router = Router();
  const controller = createImageController(env);
  const { authenticateJWT } = createAuthMiddleware(env);

  router.get('/signature', authenticateJWT, asyncHandler(controller.getSignature));

  return router;
}
