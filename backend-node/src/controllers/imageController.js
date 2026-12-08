import { generateCloudinarySignature } from '../services/imageService.js';

export function createImageController(env) {
  return {
    async getSignature(req, res) {
      const folder = req.query.folder !== undefined ? String(req.query.folder) : 'ecorent_items';
      const data = generateCloudinarySignature(folder, req.user, env);
      return res.status(200).json(data);
    },
  };
}
