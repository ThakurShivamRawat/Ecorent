import { AppError } from '../errors/AppError.js';

function createErrorBody({ message, error, status, path, fieldErrors }) {
  const body = {
    timestamp: new Date().toISOString(),
    status,
    error,
    message,
    path,
  };
  if (fieldErrors) {
    body.fieldErrors = fieldErrors;
  }
  return body;
}

function getDuplicateKeyMessage(err) {
  const keyFields = Object.keys(err.keyPattern || err.keyValue || {});
  const rawMessage = err.message || '';

  if (keyFields.includes('phoneNumber') || rawMessage.includes('phoneNumber')) {
    return 'Phone number already exists';
  }
  if (keyFields.includes('userAadhaar') || rawMessage.includes('userAadhaar')) {
    return 'Aadhaar already exists';
  }
  if (keyFields.includes('categoryName') || rawMessage.includes('categoryName')) {
    return 'Category already exists';
  }
  if (
    (keyFields.includes('reviewer') && keyFields.includes('transaction')) ||
    rawMessage.includes('transaction_id')
  ) {
    return 'A review for this transaction already exists';
  }
  if (keyFields.includes('borrower') && keyFields.includes('item')) {
    return 'You already have an active or pending request for this item.';
  }
  if (keyFields.includes('user') && keyFields.includes('item')) {
    return 'Item is already in your wishlist';
  }
  return 'A duplicate entry has been detected';
}

export function notFoundHandler(req, res) {
  res.status(404).json(
    createErrorBody({
      message: 'The endpoint you are looking for does not exist.',
      error: 'Not Found',
      status: 404,
      path: req.originalUrl,
    })
  );
}

export function errorHandler(err, req, res, _next) {
  const path = req.originalUrl;

  // 1. Explicit domain errors
  if (err instanceof AppError) {
    return res.status(err.statusCode).json(
      createErrorBody({
        message: err.message,
        error: err.errorTitle,
        status: err.statusCode,
        path,
        fieldErrors: err.fieldErrors,
      })
    );
  }

  // 2. Malformed JSON request body
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json(
      createErrorBody({
        message: 'Malformed JSON request body',
        error: 'Bad Request',
        status: 400,
        path,
      })
    );
  }

  // 3. Mongoose schema validation errors
  if (err?.name === 'ValidationError' && err.errors) {
    const fieldErrors = {};
    for (const [field, detail] of Object.entries(err.errors)) {
      fieldErrors[field] = detail.message;
    }
    return res.status(400).json(
      createErrorBody({
        message: 'Validation failed for one or more fields',
        error: 'Validation Error',
        status: 400,
        path,
        fieldErrors,
      })
    );
  }

  // 4. Mongoose CastError (e.g., invalid ObjectId path or body parameter)
  if (err?.name === 'CastError') {
    const paramName = err.path === '_id' ? 'id' : err.path;
    return res.status(400).json(
      createErrorBody({
        message: `The parameter '${paramName}' should be of type ${err.kind || 'ObjectId'}`,
        error: 'Invalid Parameter Type',
        status: 400,
        path,
      })
    );
  }

  // 5. MongoDB duplicate-key violation (E11000)
  const dupError = err?.code === 11000 ? err : err?.cause?.code === 11000 ? err.cause : null;
  if (dupError) {
    return res.status(409).json(
      createErrorBody({
        message: getDuplicateKeyMessage(dupError),
        error: 'Data Integrity Violation',
        status: 409,
        path,
      })
    );
  }

  // 6. CORS rejection
  if (err?.message === 'Not allowed by CORS') {
    return res.status(403).json(
      createErrorBody({
        message: 'CORS origin not allowed',
        error: 'Forbidden',
        status: 403,
        path,
      })
    );
  }

  // 7. Safe fallback (do not leak internal errors or credentials)
  if (process.env.NODE_ENV !== 'test') {
    console.error('Unhandled server error:', err?.message || err);
  }

  return res.status(500).json(
    createErrorBody({
      message: 'An unexpected server error occurred. Please contact support if the issue persists.',
      error: 'Internal Server Error',
      status: 500,
      path,
    })
  );
}
