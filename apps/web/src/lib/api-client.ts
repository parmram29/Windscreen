/**
 * Calls to the Windscreen API from the browser. Every call goes to this site's own `/api/v1` path;
 * the web server adds the signed-in person's token, so no token is ever held by page code.
 */

/** An API error in the RFC 9457 shape, reduced to what a screen needs. */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  public constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function problem(response: Response): Promise<ApiError> {
  let detail = '';
  let code = '';
  try {
    const body = (await response.json()) as Record<string, unknown>;
    if (typeof body['detail'] === 'string') detail = body['detail'];
    if (typeof body['type'] === 'string') code = body['type'].replace('urn:windscreen:', '');
    // Name what is wrong, so a form can say which rule an application broke.
    const errors = Array.isArray(body['errors']) ? body['errors'] : [];
    const reasons = errors
      .map((item: unknown) =>
        typeof item === 'object' && item !== null && 'message' in item ? String(item.message) : '',
      )
      .filter((text) => text !== '');
    if (reasons.length > 0) detail = `${detail}: ${reasons.join('; ')}`;
  } catch {
    // The body was not JSON; the status below is all there is to go on.
  }
  if (detail === '') {
    detail =
      response.status === 401
        ? 'Sign in again to continue'
        : response.status === 403
          ? 'This account is not allowed to do that'
          : response.status >= 500
            ? 'The service is not answering. Try again in a minute'
            : 'The request was not accepted';
  }
  return new ApiError(response.status, code, detail);
}

export interface ApiInit {
  /** Cancels the call, for a search the person has typed past. */
  readonly signal?: AbortSignal;
  readonly headers?: Readonly<Record<string, string>>;
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  init: ApiInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? { accept: 'application/json' } : jsonHeaders),
        ...init.headers,
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: init.signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK', 'No connection. Check your signal and try again');
  }
  if (!response.ok) throw await problem(response);
  // A 204 has no body.
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const jsonHeaders = { accept: 'application/json', 'content-type': 'application/json' };

/** Lower-case hex SHA-256 of a file, which the API signs the upload link for. */
export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The upload link the API hands back: where to PUT the file, with the exact headers it was signed for. */
export interface UploadLink {
  readonly url: string;
  readonly method: 'PUT';
  readonly headers: Readonly<Record<string, string>>;
}

/** Sends the file's bytes to storage. The link is signed for this exact file; anything else is refused. */
export async function putFile(link: UploadLink, file: Blob): Promise<void> {
  let response: Response;
  try {
    response = await fetch(link.url, { method: link.method, headers: link.headers, body: file });
  } catch {
    throw new ApiError(0, 'NETWORK', 'The upload was interrupted. Check your signal and try again');
  }
  if (!response.ok) throw await problem(response);
}
