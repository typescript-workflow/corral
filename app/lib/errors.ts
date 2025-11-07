export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, options?: { cause?: unknown; details?: unknown }) {
    super(message, options);
    this.name = this.constructor.name;
    this.status = status;
    this.details = options?.details;
  }
}

export class BadRequestError extends HttpError {
  constructor(message = 'Bad request', options?: { cause?: unknown; details?: unknown }) {
    super(message, 400, options);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Unauthorized', options?: { cause?: unknown; details?: unknown }) {
    super(message, 401, options);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Forbidden', options?: { cause?: unknown; details?: unknown }) {
    super(message, 403, options);
  }
}

export class NotFoundError extends HttpError {
  constructor(message = 'Not found', options?: { cause?: unknown; details?: unknown }) {
    super(message, 404, options);
  }
}

export class ConflictError extends HttpError {
  constructor(message = 'Conflict', options?: { cause?: unknown; details?: unknown }) {
    super(message, 409, options);
  }
}

export class NotImplementedError extends HttpError {
  constructor(message = 'Not implemented', options?: { cause?: unknown; details?: unknown }) {
    super(message, 501, options);
  }
}

export class ServiceUnavailableError extends HttpError {
  constructor(message = 'Service unavailable', options?: { cause?: unknown; details?: unknown }) {
    super(message, 503, options);
  }
}
