import { Router } from 'express';
import { createItemController } from '../controllers/itemController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createItemRoutes(env) {
  const router = Router();
  const controller = createItemController();
  const { authenticateJWT, optionalAuth } = createAuthMiddleware(env);

  router.get('/search', asyncHandler(controller.search));
  // Mount authenticated owner list BEFORE /display/:itemId so /items/display is never exposed publicly.
  router.get('/display', authenticateJWT, asyncHandler(controller.displayMyItems));
  router.get('/display/:itemId', optionalAuth, asyncHandler(controller.displayItem));
  router.post('/add', authenticateJWT, asyncHandler(controller.addItem));
  router.put('/update/:itemId', authenticateJWT, asyncHandler(controller.updateItem));
  router.delete('/delete/:itemId', authenticateJWT, asyncHandler(controller.deleteItem));

  return router;
}
