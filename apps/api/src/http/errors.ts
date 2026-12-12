/** HTTP-level failures raised by the web layer itself (authentication and authorisation). */
export class HttpError extends Error {
  public readonly statusCode: number;

  public constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
  }
}

export class UnauthorizedError extends HttpError {
  public constructor(message = 'Sign in to continue') {
    super(401, message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends HttpError {
  public constructor(message = 'You do not have access to this') {
    super(403, message);
    this.name = 'ForbiddenError';
  }
}
