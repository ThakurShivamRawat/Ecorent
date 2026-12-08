import crypto from 'node:crypto';
import { AppError, BadRequestError, ForbiddenError } from '../errors/AppError.js';
import { USER_ROLES } from '../models/User.js';

export const ALLOWED_UPLOAD_FOLDERS = Object.freeze(['ecorent_items', 'ecorent_categories']);

/**
 * Generates a Cloudinary direct-upload signature using SHA-1 over sorted params + api_secret.
 * Restricts ecorent_categories exclusively to ROLE_ADMIN and never exposes api_secret.
 */
export function generateCloudinarySignature(folderName, user, env) {
  const folder = typeof folderName === 'string' ? folderName.trim() : '';

  if (!ALLOWED_UPLOAD_FOLDERS.includes(folder)) {
    throw new BadRequestError('Invalid target folder for image upload.');
  }

  if (folder === 'ecorent_categories' && user?.role !== USER_ROLES.ADMIN) {
    throw new ForbiddenError('Access Denied: Only administrators can upload category images.');
  }

  if (!env.cloudinaryCloudName || !env.cloudinaryApiKey || !env.cloudinaryApiSecret) {
    throw new AppError(
      'Cloudinary credentials are not configured on the server.',
      500,
      'Configuration Error'
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary signs parameters sorted alphabetically by key, followed by api_secret.
  const stringToSign = `folder=${folder}&timestamp=${timestamp}${env.cloudinaryApiSecret}`;
  const signature = crypto.createHash('sha1').update(stringToSign).digest('hex');

  return {
    signature,
    timestamp,
    api_key: env.cloudinaryApiKey,
    cloud_name: env.cloudinaryCloudName,
    folder,
  };
}
