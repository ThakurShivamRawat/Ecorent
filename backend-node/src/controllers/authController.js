import { loginAdmin, loginUser, registerUser } from '../services/authService.js';
import {
  validateAdminLoginPayload,
  validateLoginPayload,
  validateRegisterPayload,
} from '../utils/validators.js';

export function createAuthController(env) {
  return {
    async register(req, res) {
      const validated = validateRegisterPayload(req.body, env);
      const createdUser = await registerUser(validated);
      return res.status(201).json(createdUser);
    },

    async login(req, res) {
      const validated = validateLoginPayload(req.body);
      const response = await loginUser(validated, env);
      return res.status(200).json(response);
    },

    async adminLogin(req, res) {
      const validated = validateAdminLoginPayload(req.body);
      const response = await loginAdmin(validated, env);
      return res.status(200).json(response);
    },
  };
}
