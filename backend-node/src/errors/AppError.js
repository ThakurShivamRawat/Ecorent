export class AppError extends Error {
  constructor(message, statusCode, errorTitle) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.errorTitle = errorTitle;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad Request', errorTitle = 'Bad Request') {
    super(message, 400, errorTitle);
  }
}

export class ValidationError extends AppError {
  constructor(fieldErrors, message = 'Validation failed for one or more fields') {
    super(message, 400, 'Validation Error');
    this.fieldErrors = fieldErrors;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(message, 401, 'Unauthorized');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Access Denied: You do not have permission to perform this action.') {
    super(message, 403, 'Forbidden');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'Not Found');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', errorTitle = 'Conflict') {
    super(message, 409, errorTitle);
  }
}
