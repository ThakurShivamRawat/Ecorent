import { BadRequestError } from '../errors/AppError.js';
import {
  activateRental,
  approveRental,
  cancelMyRequest,
  cancelUnpaidRental,
  confirmPayment,
  finalizeReturn,
  getHistory,
  getOwnerRequests,
  initiateRental,
  rejectRental,
  returnRental,
} from '../services/transactionService.js';
import { validateRentPayload } from '../utils/validators.js';

function parseIsDamagedQuery(raw) {
  if (raw === undefined) {
    return false;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new BadRequestError(
    "The parameter 'isDamaged' should be of type boolean",
    'Invalid Parameter Type'
  );
}

export function createTransactionController(env) {
  return {
    async rent(req, res) {
      const validated = validateRentPayload(req.body, { appTimezone: env.appTimezone });
      const created = await initiateRental(req.user._id, validated, {
        appTimezone: env.appTimezone,
      });
      return res.status(201).json(created);
    },

    async history(req, res) {
      const list = await getHistory(req.user._id);
      return res.status(200).json(list);
    },

    async ownerRequests(req, res) {
      const list = await getOwnerRequests(req.user._id);
      return res.status(200).json(list);
    },

    async approve(req, res) {
      const updated = await approveRental(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async reject(req, res) {
      const updated = await rejectRental(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async pay(req, res) {
      const updated = await confirmPayment(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async activate(req, res) {
      const updated = await activateRental(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async cancelUnpaid(req, res) {
      const updated = await cancelUnpaidRental(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async cancelBorrower(req, res) {
      const updated = await cancelMyRequest(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async returnItem(req, res) {
      const updated = await returnRental(req.user._id, req.params.id);
      return res.status(200).json(updated);
    },

    async finalize(req, res) {
      const isDamaged = parseIsDamagedQuery(req.query.isDamaged);
      const updated = await finalizeReturn(req.user._id, req.params.id, isDamaged);
      return res.status(200).json(updated);
    },
  };
}
