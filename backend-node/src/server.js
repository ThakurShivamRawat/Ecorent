import dotenv from 'dotenv';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase, ensureAndVerifyIndexes } from './config/db.js';
import { loadAndValidateEnv } from './config/env.js';

dotenv.config();

async function startServer() {
  const env = loadAndValidateEnv(process.env);
  await connectDatabase(env.mongoUri);
  await ensureAndVerifyIndexes();

  const app = createApp(env);
  const server = app.listen(env.port, () => {
    console.log(`EcoRent Node backend listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start EcoRent Node backend:', err);
  process.exit(1);
});
