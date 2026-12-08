import { Router } from 'express';
import { createCategoryController } from '../controllers/categoryController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createCategoryRoutes(env) {
  const router = Router();
  const controller = createCategoryController();
  const { authenticateJWT, requireAdmin } = createAuthMiddleware(env);

  router.get('/list', asyncHandler(controller.listAllCategories));
  router.post('/add', authenticateJWT, requireAdmin, asyncHandler(controller.addCategory));
  router.put('/update/:id', authenticateJWT, requireAdmin, asyncHandler(controller.updateCategory));
  router.delete(
    '/delete/:id',
    authenticateJWT,
    requireAdmin,
    asyncHandler(controller.deleteCategory)
  );

  return router;
}
