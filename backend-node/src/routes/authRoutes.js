import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

export function createAuthRoutes(env) {
  const router = Router();
  const controller = createAuthController(env);

  router.post('/register', asyncHandler(controller.register));
  router.post('/login', asyncHandler(controller.login));
  router.post('/admin/login', asyncHandler(controller.adminLogin));

  return router;
}
