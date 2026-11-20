export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(code: string, message: string, details?: unknown): AppError {
  return new AppError(400, code, message, details);
}

export function unauthorized(message = "Authentication required."): AppError {
  return new AppError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "Not allowed."): AppError {
  return new AppError(403, "FORBIDDEN", message);
}

export function notFound(message = "Not found."): AppError {
  return new AppError(404, "NOT_FOUND", message);
}

export function conflict(code: string, message: string): AppError {
  return new AppError(409, code, message);
}

export function tooMany(message = "Too many requests."): AppError {
  return new AppError(429, "RATE_LIMITED", message);
}

export function configRequired(message: string): AppError {
  return new AppError(503, "CONFIG_REQUIRED", message);
}
