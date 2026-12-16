export const UNIQUE_VIOLATION = '23505';

/** The Postgres SQLSTATE of a failed query. Drizzle wraps driver errors, so the cause chain is searched. */
export function postgresCode(error: unknown): string | undefined {
  for (
    let e: unknown = error;
    typeof e === 'object' && e !== null;
    e = (e as { cause?: unknown }).cause
  ) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code;
  }
  return undefined;
}

/** The constraint a failed query broke, when the driver reports it. */
export function postgresConstraint(error: unknown): string | undefined {
  for (
    let e: unknown = error;
    typeof e === 'object' && e !== null;
    e = (e as { cause?: unknown }).cause
  ) {
    const name = (e as { constraint?: unknown }).constraint;
    if (typeof name === 'string') return name;
  }
  return undefined;
}
