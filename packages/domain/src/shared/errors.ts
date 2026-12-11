export type DomainErrorCode =
  | 'INVALID_LOCATION'
  | 'OUT_OF_SERVICE_AREA'
  | 'INVALID_BOOKING_OPTIONS'
  | 'NOT_ELIGIBLE'
  | 'INVALID_GTFS'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'NOT_PRICED'
  | 'INVALID_TRANSITION'
  | 'WRONG_PIN'
  | 'PIN_LOCKED'
  | 'NOT_AVAILABLE'
  | 'UPLOAD_MISMATCH'
  | 'INVALID_INPUT'
  | 'FORBIDDEN';

/** One field-level reason a request was refused, safe to show to the caller. */
export interface Violation {
  readonly path: string;
  readonly message: string;
}

/**
 * Base class for expected business-rule failures.
 *
 * Domain code throws these when a request breaks a rule the caller can fix. The API layer maps
 * each `code` to an HTTP status and passes `violations` through. Anything that is not a
 * DomainError is treated as an unexpected fault, logged, and never shown to the caller.
 */
export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly violations: readonly Violation[];
  /** Internal context for logs and tests; never sent to callers. */
  public readonly details: Readonly<Record<string, unknown>> | undefined;

  public constructor(
    code: DomainErrorCode,
    message: string,
    options: {
      violations?: readonly Violation[];
      details?: Readonly<Record<string, unknown>>;
    } = {},
  ) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.violations = options.violations ?? [];
    this.details = options.details;
  }
}
