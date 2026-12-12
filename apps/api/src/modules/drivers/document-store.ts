import { DomainError, type DocumentContentType } from '@windscreen/domain';

/**
 * Port for the private bucket that holds driver documents. Files go straight from the phone to
 * storage through a short-lived signed link, so the API never handles the bytes, and staff see
 * them through another short-lived link. The bucket must be private, encrypted at rest and have
 * no public listing; the provider is an open decision (see README).
 */
export interface DocumentStore {
  /** A link the driver's app can PUT one file to, valid for a few minutes. */
  createUploadUrl(input: {
    readonly key: string;
    readonly contentType: DocumentContentType;
    readonly sizeBytes: number;
    readonly sha256: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedLink>;
  /** What actually arrived at `key`, or null when nothing has been uploaded yet. */
  inspect(key: string): Promise<StoredObject | null>;
  /** A link a reviewer can open once, valid for a minute or so. */
  createViewUrl(key: string, expiresInSeconds: number): Promise<SignedLink>;
}

export interface SignedLink {
  readonly url: string;
  readonly method: 'GET' | 'PUT';
  /** Headers the client must send, such as the content type and checksum the link was signed for. */
  readonly headers: Readonly<Record<string, string>>;
  readonly expiresAt: Date;
}

export interface StoredObject {
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/** Used until a storage provider is chosen: document uploads answer 503 rather than fail silently. */
export class UnconfiguredDocumentStore implements DocumentStore {
  public createUploadUrl(): Promise<SignedLink> {
    return Promise.reject(unavailable());
  }

  public inspect(): Promise<StoredObject | null> {
    return Promise.reject(unavailable());
  }

  public createViewUrl(): Promise<SignedLink> {
    return Promise.reject(unavailable());
  }
}

function unavailable(): DomainError {
  return new DomainError('NOT_AVAILABLE', 'Document uploads are not switched on yet');
}
