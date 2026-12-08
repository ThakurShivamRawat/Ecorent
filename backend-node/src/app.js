import cors from 'cors';
import express from 'express';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createCategoryRoutes } from './routes/categoryRoutes.js';
import { createImageRoutes } from './routes/imageRoutes.js';
import { createItemRoutes } from './routes/itemRoutes.js';
import { createReviewRoutes } from './routes/reviewRoutes.js';
import { createTransactionRoutes } from './routes/transactionRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { createWishlistRoutes } from './routes/wishlistRoutes.js';

export function createApp(env) {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser clients (Postman, curl, Supertest) with no Origin header.
        if (!origin || env.allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'ecorent-backend-node' });
  });

  app.use('/', createAuthRoutes(env));
  app.use('/', createUserRoutes(env));
  app.use('/admin/categories', createCategoryRoutes(env));
  app.use('/admin', createAdminRoutes(env));
  app.use('/items', createItemRoutes(env));
  app.use('/api/images', createImageRoutes(env));
  app.use('/api/transactions', createTransactionRoutes(env));
  app.use('/api/reviews', createReviewRoutes(env));
  app.use('/api/wishlist', createWishlistRoutes(env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
