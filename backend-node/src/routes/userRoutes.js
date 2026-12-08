import { Router } from 'express';
import { createUserController } from '../controllers/userController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createUserRoutes(env) {
  const router = Router();
  const controller = createUserController(env);
  const { authenticateJWT } = createAuthMiddleware(env);

  router.get('/profile', authenticateJWT, asyncHandler(controller.getProfile));
  router.put('/profile/update', authenticateJWT, asyncHandler(controller.updateProfile));
  router.post('/profile/verify-aadhaar', authenticateJWT, asyncHandler(controller.verifyAadhaar));
  router.delete('/profile/deactivate', authenticateJWT, asyncHandler(controller.deactivateAccount));

  return router;
}
