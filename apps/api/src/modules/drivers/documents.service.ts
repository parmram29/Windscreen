import { randomUUID } from 'node:crypto';
import {
  DOCUMENT_UPLOAD_POLICY,
  DomainError,
  EXPIRING_DOCUMENTS,
  grenadaDate,
  type DocumentContentType,
  type DocumentKind,
} from '@windscreen/domain';
import type { Principal } from '../../http/plugins/auth.ts';
import type { AuditLog } from '../audit/audit.service.ts';
import type { ComplianceService } from './compliance.service.ts';
import type { DocumentStore, SignedLink } from './document-store.ts';
import type { DriverDocumentRepository, StoredDocument } from './documents.repository.ts';

export interface DocumentServiceDeps {
  readonly documents: DriverDocumentRepository;
  readonly store: DocumentStore;
  readonly compliance: ComplianceService;
  readonly audit: AuditLog;
  readonly now: () => Date;
}

/** Upload links live five minutes; a reviewer's viewing link one minute. */
const UPLOAD_LINK_SECONDS = 300;
const VIEW_LINK_SECONDS = 60;
/** Bounds how many upload slots one person can open in a day, so storage cannot be flooded. */
const MAX_UPLOADS_PER_DAY = 20;

export interface UploadRequest {
  readonly kind: DocumentKind;
  readonly contentType: DocumentContentType;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/**
 * Driver documents: the driver declares a file, uploads it straight to private storage, then a
 * staff member compares it with the original and records its expiry date.
 */
export class DocumentService {
  readonly #deps: DocumentServiceDeps;

  public constructor(deps: DocumentServiceDeps) {
    this.#deps = deps;
  }

  public async requestUpload(
    principal: Principal,
    request: UploadRequest,
    requestId: string,
  ): Promise<{ document: StoredDocument; upload: SignedLink }> {
    const dayAgo = new Date(this.#deps.now().getTime() - 86_400_000);
    if (
      (await this.#deps.documents.countCreatedSince(principal.userId, dayAgo)) >=
      MAX_UPLOADS_PER_DAY
    ) {
      throw new DomainError('CONFLICT', 'Too many uploads today; try again tomorrow');
    }

    // The storage key is random and holds nothing about the driver or the file they picked.
    const id = randomUUID();
    const storageKey = `driver-documents/${id}`;
    const upload = await this.#deps.store.createUploadUrl({
      key: storageKey,
      contentType: request.contentType,
      sizeBytes: request.sizeBytes,
      sha256: request.sha256,
      expiresInSeconds: UPLOAD_LINK_SECONDS,
    });
    const document = await this.#deps.documents.create({
      id,
      userId: principal.userId,
      storageKey,
      ...request,
    });
    await this.#deps.audit.record({
      actor: principal,
      action: 'driver_document.upload_requested',
      target: { type: 'driver_document', id },
      outcome: 'success',
      requestId,
      metadata: { kind: request.kind },
    });
    return { document, upload };
  }

  /** Called by the app once the upload finishes. The stored file must match what was declared. */
  public async confirmUpload(
    principal: Principal,
    documentId: string,
    requestId: string,
  ): Promise<StoredDocument> {
    const document = await this.#ownDocument(principal, documentId);
    if (document.status !== 'awaiting_upload') {
      throw new DomainError('INVALID_TRANSITION', 'This document has already been uploaded');
    }

    const stored = await this.#deps.store.inspect(document.storageKey);
    const matches =
      stored !== null &&
      stored.sizeBytes === document.sizeBytes &&
      stored.sha256 === document.sha256 &&
      stored.contentType === document.contentType &&
      stored.sizeBytes <= DOCUMENT_UPLOAD_POLICY.maxBytes;
    if (!matches) {
      await this.#deps.audit.record({
        actor: principal,
        action: 'driver_document.upload_mismatch',
        target: { type: 'driver_document', id: documentId },
        outcome: 'failure',
        requestId,
      });
      throw new DomainError(
        'UPLOAD_MISMATCH',
        stored === null
          ? 'The file has not arrived yet'
          : 'The file that arrived is not the one that was declared',
      );
    }

    const updated = await this.#deps.documents.markUploaded(documentId);
    if (updated === null) {
      throw new DomainError('INVALID_TRANSITION', 'This document has already been uploaded');
    }
    return updated;
  }

  public mine(principal: Principal): Promise<StoredDocument[]> {
    return this.#deps.documents.listForUser(principal.userId);
  }

  public reviewQueue(limit: number): Promise<StoredDocument[]> {
    return this.#deps.documents.listPendingReview(limit);
  }

  public forDriver(userId: string): Promise<StoredDocument[]> {
    return this.#deps.documents.listForUser(userId);
  }

  /** A one-minute link for a reviewer. Every view is recorded, so access to documents is traceable. */
  public async viewLink(
    reviewer: Principal,
    documentId: string,
    requestId: string,
  ): Promise<SignedLink> {
    const document = await this.#deps.documents.findById(documentId);
    if (document === null || document.status === 'awaiting_upload') {
      throw new DomainError('NOT_FOUND', 'No uploaded document has that id');
    }
    const link = await this.#deps.store.createViewUrl(document.storageKey, VIEW_LINK_SECONDS);
    await this.#deps.audit.record({
      actor: reviewer,
      action: 'driver_document.viewed',
      target: { type: 'driver_document', id: documentId },
      outcome: 'success',
      requestId,
    });
    return link;
  }

  public async review(
    reviewer: Principal,
    documentId: string,
    decision: { status: 'accepted' | 'rejected'; expiresOn?: string | undefined; note: string },
    requestId: string,
  ): Promise<StoredDocument> {
    const document = await this.#deps.documents.findById(documentId);
    if (document?.status !== 'pending_review') {
      throw new DomainError('NOT_FOUND', 'No document waiting for review has that id');
    }
    // Separation of duties: nobody vouches for their own licence or insurance.
    if (document.userId === reviewer.userId) {
      await this.#deps.audit.record({
        actor: reviewer,
        action: `driver_document.${decision.status}`,
        target: { type: 'driver_document', id: documentId },
        outcome: 'failure',
        requestId,
        metadata: { reason: 'own_document' },
      });
      throw new DomainError('FORBIDDEN', 'Another staff member must review your own documents');
    }

    let expiresOn: string | null = null;
    if (decision.status === 'accepted' && EXPIRING_DOCUMENTS.has(document.kind)) {
      if (decision.expiresOn === undefined) {
        throw new DomainError('INVALID_INPUT', 'Add the expiry date shown on the document', {
          violations: [{ path: 'expiresOn', message: 'Required for this kind of document' }],
        });
      }
      if (decision.expiresOn < grenadaDate(this.#deps.now())) {
        throw new DomainError('NOT_ELIGIBLE', 'This document has already expired', {
          violations: [{ path: 'expiresOn', message: 'Reject expired documents instead' }],
        });
      }
      expiresOn = decision.expiresOn;
    }

    const reviewed = await this.#deps.documents.review(documentId, {
      status: decision.status,
      expiresOn,
      reviewedBy: reviewer.userId,
      note: decision.note,
    });
    if (reviewed === null) {
      throw new DomainError('NOT_FOUND', 'No document waiting for review has that id');
    }
    await this.#deps.audit.record({
      actor: reviewer,
      action: `driver_document.${decision.status}`,
      target: { type: 'driver_document', id: documentId },
      outcome: 'success',
      requestId,
      metadata: { kind: document.kind },
    });

    // A renewed document can lift a suspension straight away rather than at the next daily run.
    await this.#deps.compliance.reassess(reviewed.userId, requestId);
    return reviewed;
  }

  async #ownDocument(principal: Principal, documentId: string): Promise<StoredDocument> {
    const document = await this.#deps.documents.findById(documentId);
    // Someone else's document looks exactly like a missing one (OWASP API1:2023).
    if (document?.userId !== principal.userId) {
      throw new DomainError('NOT_FOUND', 'You have no document with that id');
    }
    return document;
  }
}
