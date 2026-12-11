/**
 * Documents a driver uploads for vetting. Each one is checked by a person against the original
 * before it counts; the expiry date is the one staff read off the document, never the date the
 * driver typed in.
 */
export const DOCUMENT_KINDS = [
  'driving_licence',
  'vehicle_registration',
  'hire_insurance',
  'owner_permission',
  'driver_photo',
] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_STATUSES = [
  'awaiting_upload',
  'pending_review',
  'accepted',
  'rejected',
] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** Documents that lapse and must carry an expiry date once accepted. */
export const EXPIRING_DOCUMENTS: ReadonlySet<DocumentKind> = new Set([
  'driving_licence',
  'vehicle_registration',
  'hire_insurance',
]);

export const DOCUMENT_LABELS: Readonly<Record<DocumentKind, string>> = Object.freeze({
  driving_licence: 'Driving licence',
  vehicle_registration: 'Vehicle registration',
  hire_insurance: 'Insurance that covers hire',
  owner_permission: "Owner's written permission",
  driver_photo: 'Photo of the driver',
});

/** What an upload may be. Anything else is refused before a storage link is issued. */
export const DOCUMENT_UPLOAD_POLICY = Object.freeze({
  contentTypes: ['image/jpeg', 'image/png', 'application/pdf'] as const,
  maxBytes: 10 * 1024 * 1024,
});
export type DocumentContentType = (typeof DOCUMENT_UPLOAD_POLICY.contentTypes)[number];

export function requiredDocuments(ownership: 'owned' | 'rented'): readonly DocumentKind[] {
  const base: DocumentKind[] = [
    'driving_licence',
    'vehicle_registration',
    'hire_insurance',
    'driver_photo',
  ];
  return ownership === 'rented' ? [...base, 'owner_permission'] : base;
}

/** A document as far as the vetting rules care: what it is, its review state and expiry. */
export interface DocumentRecord {
  readonly kind: DocumentKind;
  readonly status: DocumentStatus;
  /** YYYY-MM-DD, set by staff when they accept an expiring document. */
  readonly expiresOn: string | null;
}
