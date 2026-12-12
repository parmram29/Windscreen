import { requiredPapers, type PaperKind } from '@windscreen/domain';
import { api, putFile, sha256Hex, type UploadLink } from './api-client.ts';
import type { VerifyForm } from './verification-form.ts';

export type ApplicationStatus = 'pending' | 'approved' | 'rejected';
export type DocumentStatus = 'awaiting_upload' | 'pending_review' | 'accepted' | 'rejected';

export interface MyApplication {
  readonly id: string;
  readonly status: ApplicationStatus;
  readonly eligible: boolean;
  readonly tier: 'standard' | 'xl' | 'deluxe' | null;
  readonly problems: readonly { code: string; message: string }[];
  readonly decisionReason: string | null;
  readonly submittedAt: string;
  readonly decidedAt: string | null;
}

export interface MyDocument {
  readonly id: string;
  readonly kind: PaperKind;
  readonly status: DocumentStatus;
  readonly expiresOn: string | null;
  readonly reviewNote: string | null;
  readonly uploadedAt: string;
  readonly reviewedAt: string | null;
}

/** What the API's application endpoint takes. Typed details are a pre-screen; staff read the originals. */
export interface ApplicationBody {
  readonly plateNumber: string;
  readonly vehicle: {
    readonly make: string;
    readonly model: string;
    readonly year: number;
    readonly passengerSeats: number;
    readonly vehicleClass: 'standard' | 'luxury';
  };
  readonly registration: {
    readonly plateNumber: string;
    readonly make: string;
    readonly model: string;
    readonly year: number;
  };
  readonly insurance: { readonly coversHire: boolean; readonly expiresOn: string };
  readonly ownership: 'owned' | 'rented';
  readonly ownerPermissionProvided: boolean;
}

const whole = (text: string): number => Number.parseInt(text.trim(), 10) || 0;

/** Maps the form onto the API's application. Only call it once the pre-screen has passed. */
export function toApplicationBody(form: VerifyForm, hasOwnerPermission: boolean): ApplicationBody {
  const registration = form.docs.vehicle_registration;
  const insurance = form.docs.hire_insurance;
  return {
    plateNumber: form.plateNumber.trim(),
    vehicle: {
      make: form.make.trim(),
      model: form.model.trim(),
      year: whole(form.year),
      passengerSeats: whole(form.seats),
      vehicleClass: form.luxury ? 'luxury' : 'standard',
    },
    registration: {
      plateNumber: (registration?.plateNumber ?? '').trim(),
      make: (registration?.make ?? '').trim(),
      model: (registration?.model ?? '').trim(),
      year: whole(registration?.year ?? ''),
    },
    insurance: {
      coversHire: insurance?.coversHire === true,
      expiresOn: (insurance?.expiresOn ?? '').trim(),
    },
    ownership: form.rented ? 'rented' : 'owned',
    ownerPermissionProvided: form.rented && hasOwnerPermission,
  };
}

export const getMyApplication = (): Promise<MyApplication | null> =>
  api<MyApplication>('GET', '/drivers/applications/me').catch((error: unknown) => {
    if (error instanceof Error && 'status' in error && error.status === 404) return null;
    throw error;
  });

export const getMyDocuments = (): Promise<MyDocument[]> =>
  api<{ items: MyDocument[] }>('GET', '/drivers/documents/me').then((r) => r.items);

export const submitApplication = (body: ApplicationBody): Promise<MyApplication> =>
  api<MyApplication>('POST', '/drivers/applications', body);

/** Where one file is in its journey, for the screen to show. */
export type UploadStage = 'preparing' | 'sending' | 'confirming' | 'done';

/** Uploads one paper: declare it, send the bytes to storage, then tell the API it arrived. */
export async function uploadPaper(
  kind: PaperKind,
  file: File,
  onStage: (stage: UploadStage) => void,
): Promise<MyDocument> {
  onStage('preparing');
  const sha256 = await sha256Hex(file);
  const { document, upload } = await api<{ document: MyDocument; upload: UploadLink }>(
    'POST',
    '/drivers/documents',
    { kind, contentType: file.type, sizeBytes: file.size, sha256 },
  );
  onStage('sending');
  await putFile(upload, file);
  onStage('confirming');
  const confirmed = await api<MyDocument>('POST', `/drivers/documents/${document.id}/uploaded`);
  onStage('done');
  return confirmed;
}

/** The papers a driver must send, in order. */
export const papersFor = (rented: boolean): readonly PaperKind[] =>
  requiredPapers(rented ? 'rented' : 'owned');

/** A document as staff see it: who sent it, and the file's description. */
export interface ReviewDocument extends MyDocument {
  readonly userId: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export interface ReviewApplication extends MyApplication {
  readonly userId: string;
  readonly application: ApplicationBody;
}

export const getReviewDocuments = (): Promise<ReviewDocument[]> =>
  api<{ items: ReviewDocument[] }>('GET', '/admin/drivers/documents').then((r) => r.items);

export const getReviewApplications = (): Promise<ReviewApplication[]> =>
  api<{ items: ReviewApplication[] }>('GET', '/admin/drivers/applications?status=pending').then(
    (r) => r.items,
  );

/** A link that opens the original for one minute. Open it at once. */
export const getViewLink = (documentId: string): Promise<{ url: string }> =>
  api<{ url: string }>('POST', `/admin/drivers/documents/${documentId}/view-link`);

export const reviewDocument = (
  documentId: string,
  decision: { status: 'accepted' | 'rejected'; expiresOn?: string; note: string },
): Promise<ReviewDocument> =>
  api<ReviewDocument>('POST', `/admin/drivers/documents/${documentId}/review`, decision);

export const decideApplication = (
  applicationId: string,
  decision: { status: 'approved' | 'rejected'; reason: string },
): Promise<ReviewApplication> =>
  api<ReviewApplication>('POST', `/admin/drivers/applications/${applicationId}/decision`, decision);
