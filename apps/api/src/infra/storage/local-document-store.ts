/* eslint-disable security/detect-non-literal-fs-filename -- every path is a SHA-256 hex name inside one fixed directory, so no caller input reaches the file system as a path */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DomainError, type DocumentContentType } from '@windscreen/domain';
import type {
  DocumentStore,
  SignedLink,
  StoredObject,
} from '../../modules/drivers/document-store.ts';

export interface LocalDocumentStoreOptions {
  /** Where files are written. Development only: use a private bucket in production (ADR 0006). */
  readonly dir: string;
  /** The URL prefix a browser uses to reach the routes in local-storage.routes.ts. */
  readonly publicUrl: string;
  /** Signs every link, so a link works for one file, one method and a short time only. */
  readonly secret: string;
  readonly now?: () => Date;
}

interface Claims {
  readonly key: string;
  readonly method: 'GET' | 'PUT';
  readonly expires: number;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/**
 * A DocumentStore that keeps files on local disk behind signed links, so uploads and review work
 * on a laptop with no cloud account. It mirrors the private bucket's contract: the upload link is
 * signed for one declared file, and a mismatch is refused. It is for development and tests only.
 */
export class LocalDocumentStore implements DocumentStore {
  readonly #options: LocalDocumentStoreOptions;

  public constructor(options: LocalDocumentStoreOptions) {
    this.#options = options;
  }

  #now(): Date {
    return this.#options.now?.() ?? new Date();
  }

  public createUploadUrl(input: {
    readonly key: string;
    readonly contentType: DocumentContentType;
    readonly sizeBytes: number;
    readonly sha256: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedLink> {
    const expiresAt = new Date(this.#now().getTime() + input.expiresInSeconds * 1000);
    const url = this.#sign({
      key: input.key,
      method: 'PUT',
      expires: Math.floor(expiresAt.getTime() / 1000),
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
    });
    return Promise.resolve({
      url,
      method: 'PUT',
      headers: { 'content-type': input.contentType },
      expiresAt,
    });
  }

  public async inspect(key: string): Promise<StoredObject | null> {
    try {
      const meta = JSON.parse(await readFile(this.#path(key, '.json'), 'utf8')) as StoredObject;
      return meta;
    } catch {
      return null;
    }
  }

  public async createViewUrl(key: string, expiresInSeconds: number): Promise<SignedLink> {
    const object = await this.inspect(key);
    if (object === null) throw new DomainError('NOT_FOUND', 'That file is not in storage');
    const expiresAt = new Date(this.#now().getTime() + expiresInSeconds * 1000);
    return {
      url: this.#sign({
        key,
        method: 'GET',
        expires: Math.floor(expiresAt.getTime() / 1000),
        contentType: object.contentType,
        sizeBytes: object.sizeBytes,
        sha256: object.sha256,
      }),
      method: 'GET',
      headers: {},
      expiresAt,
    };
  }

  /** Called by the PUT route after it has checked the signature and the bytes. */
  public async write(key: string, bytes: Buffer, contentType: string): Promise<void> {
    await mkdir(this.#options.dir, { recursive: true });
    await writeFile(this.#path(key, '.bin'), bytes);
    const meta: StoredObject = {
      contentType,
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    await writeFile(this.#path(key, '.json'), JSON.stringify(meta));
  }

  public async read(key: string): Promise<{ bytes: Buffer; contentType: string } | null> {
    const meta = await this.inspect(key);
    if (meta === null) return null;
    try {
      await stat(this.#path(key, '.bin'));
      return { bytes: await readFile(this.#path(key, '.bin')), contentType: meta.contentType };
    } catch {
      return null;
    }
  }

  /** Checks a link's signature and lifetime. Returns what it was signed for, or null. */
  public verify(token: string, query: Readonly<Record<string, string | undefined>>): Claims | null {
    const key = decodeKey(token);
    const claims: Claims | null =
      key === null || query['m'] === undefined
        ? null
        : {
            key,
            method: query['m'] === 'PUT' ? 'PUT' : 'GET',
            expires: Number(query['exp']),
            contentType: query['ct'] ?? '',
            sizeBytes: Number(query['size']),
            sha256: query['sha'] ?? '',
          };
    if (claims === null || !Number.isFinite(claims.expires)) return null;
    if (claims.expires * 1000 < this.#now().getTime()) return null;
    const expected = Buffer.from(this.#signature(claims), 'hex');
    const given = Buffer.from(query['sig'] ?? '', 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected) ? claims : null;
  }

  #sign(claims: Claims): string {
    const query = new URLSearchParams({
      m: claims.method,
      exp: String(claims.expires),
      ct: claims.contentType,
      size: String(claims.sizeBytes),
      sha: claims.sha256,
      sig: this.#signature(claims),
    });
    return `${this.#options.publicUrl}/${encodeKey(claims.key)}?${query.toString()}`;
  }

  #signature(c: Claims): string {
    return createHmac('sha256', this.#options.secret)
      .update(JSON.stringify([c.key, c.method, c.expires, c.contentType, c.sizeBytes, c.sha256]))
      .digest('hex');
  }

  /** Files are named by a hash of the key, so a key can never point outside the directory. */
  #path(key: string, extension: string): string {
    return join(this.#options.dir, createHash('sha256').update(key).digest('hex') + extension);
  }
}

const encodeKey = (key: string): string => Buffer.from(key, 'utf8').toString('base64url');
function decodeKey(token: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(token)) return null;
  return Buffer.from(token, 'base64url').toString('utf8');
}
