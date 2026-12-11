import type { DocumentContentType, DocumentKind, DocumentStatus } from '@windscreen/domain';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import type { Database } from '../../infra/db/database.ts';
import { driverDocuments } from '../../infra/db/schema.ts';

export interface StoredDocument {
  readonly id: string;
  readonly userId: string;
  readonly kind: DocumentKind;
  readonly status: DocumentStatus;
  readonly storageKey: string;
  readonly contentType: DocumentContentType;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly expiresOn: string | null;
  readonly reviewNote: string | null;
  readonly createdAt: Date;
  readonly reviewedAt: Date | null;
}

export interface NewDocument {
  readonly id: string;
  readonly userId: string;
  readonly kind: DocumentKind;
  readonly storageKey: string;
  readonly contentType: DocumentContentType;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface DocumentReview {
  readonly status: 'accepted' | 'rejected';
  readonly expiresOn: string | null;
  readonly reviewedBy: string;
  readonly note: string;
}

export interface DriverDocumentRepository {
  create(document: NewDocument): Promise<StoredDocument>;
  findById(id: string): Promise<StoredDocument | null>;
  listForUser(userId: string): Promise<StoredDocument[]>;
  countCreatedSince(userId: string, since: Date): Promise<number>;
  listPendingReview(limit: number): Promise<StoredDocument[]>;
  /** Marks an upload as arrived, only if it was still awaited. @returns null otherwise. */
  markUploaded(id: string): Promise<StoredDocument | null>;
  review(id: string, review: DocumentReview): Promise<StoredDocument | null>;
}

type Row = typeof driverDocuments.$inferSelect;

export class DrizzleDriverDocumentRepository implements DriverDocumentRepository {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async create(document: NewDocument): Promise<StoredDocument> {
    const [row] = await this.#db.insert(driverDocuments).values(document).returning();
    if (row === undefined) throw new Error('insert returned no row');
    return toStored(row);
  }

  public async findById(id: string): Promise<StoredDocument | null> {
    const [row] = await this.#db.select().from(driverDocuments).where(eq(driverDocuments.id, id));
    return row === undefined ? null : toStored(row);
  }

  public async listForUser(userId: string): Promise<StoredDocument[]> {
    const rows = await this.#db
      .select()
      .from(driverDocuments)
      .where(eq(driverDocuments.userId, userId))
      .orderBy(desc(driverDocuments.createdAt))
      .limit(100);
    return rows.map(toStored);
  }

  public async countCreatedSince(userId: string, since: Date): Promise<number> {
    const [row] = await this.#db
      .select({ count: sql<number>`count(*)::int` })
      .from(driverDocuments)
      .where(and(eq(driverDocuments.userId, userId), gte(driverDocuments.createdAt, since)));
    return row?.count ?? 0;
  }

  public async listPendingReview(limit: number): Promise<StoredDocument[]> {
    const rows = await this.#db
      .select()
      .from(driverDocuments)
      .where(eq(driverDocuments.status, 'pending_review'))
      .orderBy(asc(driverDocuments.createdAt))
      .limit(limit);
    return rows.map(toStored);
  }

  public async markUploaded(id: string): Promise<StoredDocument | null> {
    const [row] = await this.#db
      .update(driverDocuments)
      .set({ status: 'pending_review', updatedAt: new Date() })
      .where(and(eq(driverDocuments.id, id), eq(driverDocuments.status, 'awaiting_upload')))
      .returning();
    return row === undefined ? null : toStored(row);
  }

  public async review(id: string, review: DocumentReview): Promise<StoredDocument | null> {
    const now = new Date();
    const [row] = await this.#db
      .update(driverDocuments)
      .set({
        status: review.status,
        expiresOn: review.expiresOn,
        reviewedBy: review.reviewedBy,
        reviewNote: review.note,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(driverDocuments.id, id), eq(driverDocuments.status, 'pending_review')))
      .returning();
    return row === undefined ? null : toStored(row);
  }
}

function toStored(row: Row): StoredDocument {
  return {
    id: row.id,
    userId: row.userId,
    kind: row.kind,
    status: row.status,
    storageKey: row.storageKey,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    expiresOn: row.expiresOn,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
  };
}
