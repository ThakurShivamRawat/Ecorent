import {
  deactivateUserAccount,
  getUserProfile,
  updateUserProfile,
  verifyAadhaarManual,
} from '../services/userService.js';
import { validateAadhaarPayload, validateProfileUpdatePayload } from '../utils/validators.js';

export function createUserController(env) {
  return {
    async getProfile(req, res) {
      const profile = await getUserProfile(req.user._id);
      return res.status(200).json(profile);
    },

    async updateProfile(req, res) {
      const validated = validateProfileUpdatePayload(req.body, env);
      const updated = await updateUserProfile(req.user._id, validated);
      return res.status(200).json(updated);
    },

    async verifyAadhaar(req, res) {
      const validated = validateAadhaarPayload(req.body);
      const updated = await verifyAadhaarManual(req.user._id, validated);
      return res.status(200).json(updated);
    },

    async deactivateAccount(req, res) {
      await deactivateUserAccount(req.user._id);
      return res.status(204).send();
    },
  };
}
