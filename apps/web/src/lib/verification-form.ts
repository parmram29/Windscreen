import {
  blankDocument,
  DOCUMENT_RULES,
  requiredDocuments,
  type CaseInput,
  type DocumentKind,
  type DocumentRecord,
  type Evidence,
} from '@windscreen/domain';

/** The details copied from one document. Everything is text until it is checked. */
export interface DocForm {
  readonly holderName: string;
  readonly plateNumber: string;
  readonly issuedOn: string;
  readonly expiresOn: string;
  /** null until the driver answers. */
  readonly coversHire: boolean | null;
  readonly make: string;
  readonly model: string;
  readonly year: string;
}

export interface VerifyForm {
  readonly driverName: string;
  readonly plateNumber: string;
  readonly make: string;
  readonly model: string;
  readonly year: string;
  readonly seats: string;
  readonly luxury: boolean;
  readonly rented: boolean;
  readonly docs: Readonly<Partial<Record<DocumentKind, DocForm>>>;
}

export const EMPTY_DOC: DocForm = {
  holderName: '',
  plateNumber: '',
  issuedOn: '',
  expiresOn: '',
  coversHire: null,
  make: '',
  model: '',
  year: '',
};

export const EMPTY_VERIFY: VerifyForm = {
  driverName: '',
  plateNumber: '',
  make: '',
  model: '',
  year: '',
  seats: '',
  luxury: false,
  rented: false,
  docs: {},
};

/** Files chosen this visit. Kept out of storage: a photo of a licence should not sit in the browser. */
export type Photos = Readonly<Partial<Record<DocumentKind, Evidence>>>;

const whole = (text: string): number => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : 0);
const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/** Turns what was typed and chosen into the domain's input. */
export function toCaseInput(form: VerifyForm, photos: Photos): CaseInput {
  const documents = requiredDocuments(form.rented ? 'rented' : 'owned').map(
    (kind): DocumentRecord => {
      const doc = form.docs[kind] ?? EMPTY_DOC;
      const rule = DOCUMENT_RULES[kind];
      const reads = (detail: (typeof rule.details)[number]): boolean =>
        rule.details.includes(detail);
      const vehicleFilled =
        orNull(doc.make) !== null && orNull(doc.model) !== null && whole(doc.year) > 0;
      return {
        ...blankDocument(kind),
        evidence: photos[kind] ?? null,
        holderName: reads('holderName') ? orNull(doc.holderName) : null,
        plateNumber: reads('plateNumber') ? orNull(doc.plateNumber) : null,
        issuedOn: reads('issuedOn') ? orNull(doc.issuedOn) : null,
        expiresOn: reads('expiresOn') ? orNull(doc.expiresOn) : null,
        coversHire: reads('coversHire') ? doc.coversHire : null,
        vehicle:
          reads('vehicle') && vehicleFilled
            ? { make: doc.make.trim(), model: doc.model.trim(), year: whole(doc.year) }
            : null,
      };
    },
  );
  return {
    driverName: form.driverName,
    plateNumber: form.plateNumber,
    vehicle: {
      make: form.make,
      model: form.model,
      year: whole(form.year),
      passengerSeats: whole(form.seats),
      vehicleClass: form.luxury ? 'luxury' : 'standard',
    },
    ownership: form.rented ? 'rented' : 'owned',
    documents,
  };
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const bool = (v: unknown): boolean => v === true;

function parseDoc(value: unknown): DocForm {
  const d = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    holderName: str(d['holderName']),
    plateNumber: str(d['plateNumber']),
    issuedOn: str(d['issuedOn']),
    expiresOn: str(d['expiresOn']),
    coversHire: typeof d['coversHire'] === 'boolean' ? d['coversHire'] : null,
    make: str(d['make']),
    model: str(d['model']),
    year: str(d['year']),
  };
}

/** Reads a saved draft, keeping only fields of the right type, so old or edited data cannot break the page. */
export function parseVerifyForm(raw: string | null): VerifyForm | null {
  if (raw === null) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
    const d = data as Record<string, unknown>;
    const rawDocs = typeof d['docs'] === 'object' && d['docs'] !== null ? d['docs'] : {};
    const docs: Partial<Record<DocumentKind, DocForm>> = {};
    for (const kind of Object.keys(DOCUMENT_RULES) as DocumentKind[]) {
      const entry = (rawDocs as Record<string, unknown>)[kind];
      if (entry !== undefined) docs[kind] = parseDoc(entry);
    }
    return {
      driverName: str(d['driverName']),
      plateNumber: str(d['plateNumber']),
      make: str(d['make']),
      model: str(d['model']),
      year: str(d['year']),
      seats: str(d['seats']),
      luxury: bool(d['luxury']),
      rented: bool(d['rented']),
      docs,
    };
  } catch {
    return null;
  }
}
