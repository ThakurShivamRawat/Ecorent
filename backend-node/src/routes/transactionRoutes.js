import { Router } from 'express';
import { createTransactionController } from '../controllers/transactionController.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createTransactionRoutes(env) {
  const router = Router();
  const controller = createTransactionController(env);
  const { authenticateJWT } = createAuthMiddleware(env);

  router.use(authenticateJWT);

  router.post('/rent', asyncHandler(controller.rent));
  router.get('/history', asyncHandler(controller.history));
  router.get('/owner-requests', asyncHandler(controller.ownerRequests));

  router.patch('/:id/approve', asyncHandler(controller.approve));
  router.patch('/:id/reject', asyncHandler(controller.reject));
  router.patch('/:id/pay', asyncHandler(controller.pay));
  router.patch('/:id/activate', asyncHandler(controller.activate));
  router.patch('/:id/cancel', asyncHandler(controller.cancelUnpaid));
  router.patch('/:id/cancel-borrower', asyncHandler(controller.cancelBorrower));
  router.patch('/:id/return', asyncHandler(controller.returnItem));
  router.patch('/:id/finalize', asyncHandler(controller.finalize));

  return router;
}
