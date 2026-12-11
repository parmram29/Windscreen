import { DOCUMENT_KINDS, DOCUMENT_STATUSES, DOCUMENT_UPLOAD_POLICY } from '@windscreen/domain';
import { z } from 'zod';
import type { SignedLink } from './document-store.ts';
import type { StoredDocument } from './documents.repository.ts';

export const UploadRequestBody = z.strictObject({
  kind: z.enum(DOCUMENT_KINDS),
  contentType: z.enum(DOCUMENT_UPLOAD_POLICY.contentTypes),
  sizeBytes: z.number().int().min(1).max(DOCUMENT_UPLOAD_POLICY.maxBytes),
  /** SHA-256 of the file in lower-case hex; the storage link is signed for exactly this file. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'Lower-case hex SHA-256'),
});

export const DocumentIdParams = z.strictObject({ id: z.uuid() });
export const DriverIdParams = z.strictObject({
  userId: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9|_.:@-]+$/),
});

export const ReviewQueueQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const DocumentReviewBody = z.strictObject({
  status: z.enum(['accepted', 'rejected']),
  /** The expiry printed on the document, as read by the reviewer. */
  expiresOn: z.iso.date().optional(),
  note: z.string().trim().min(1).max(500),
});

export const LinkView = z.object({
  url: z.url(),
  method: z.enum(['GET', 'PUT']),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.iso.datetime(),
});

/** What a driver sees about their own documents: no storage key or checksum. */
export const DocumentView = z.object({
  id: z.uuid(),
  kind: z.enum(DOCUMENT_KINDS),
  status: z.enum(DOCUMENT_STATUSES),
  expiresOn: z.iso.date().nullable(),
  reviewNote: z.string().nullable(),
  uploadedAt: z.iso.datetime(),
  reviewedAt: z.iso.datetime().nullable(),
});

export const ReviewDocumentView = DocumentView.extend({
  userId: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int(),
  sha256: z.string(),
});

export const UploadView = z.object({ document: DocumentView, upload: LinkView });

export function toDocumentView(document: StoredDocument): z.infer<typeof DocumentView> {
  return {
    id: document.id,
    kind: document.kind,
    status: document.status,
    expiresOn: document.expiresOn,
    reviewNote: document.reviewNote,
    uploadedAt: document.createdAt.toISOString(),
    reviewedAt: document.reviewedAt?.toISOString() ?? null,
  };
}

export function toReviewDocumentView(document: StoredDocument): z.infer<typeof ReviewDocumentView> {
  return {
    ...toDocumentView(document),
    userId: document.userId,
    contentType: document.contentType,
    sizeBytes: document.sizeBytes,
    sha256: document.sha256,
  };
}

export function toLinkView(link: SignedLink): z.infer<typeof LinkView> {
  return { ...link, headers: { ...link.headers }, expiresAt: link.expiresAt.toISOString() };
}

/** Why staff suspended a driver. The driver sees it, so write it for them. */
export const SuspendBody = z.strictObject({ reason: z.string().trim().min(1).max(500) });

export const DriverProfileView = z.object({
  userId: z.string(),
  tier: z.enum(['standard', 'xl', 'deluxe']),
  status: z.enum(['active', 'suspended']),
  suspendedBy: z.enum(['compliance', 'staff']).nullable(),
  suspensionReasons: z.array(
    z.object({ code: z.string(), kind: z.string().nullable(), message: z.string() }),
  ),
  verifiedOn: z.iso.date(),
});
