import type { Database } from '../../infra/db/database.ts';
import { auditEvents } from '../../infra/db/schema.ts';

export interface AuditActor {
  readonly userId: string;
  readonly roles: ReadonlySet<string>;
}

export interface AuditEntry {
  readonly actor: AuditActor | null;
  /** Dotted verb such as "driver_application.submitted" or "access.denied". */
  readonly action: string;
  readonly target: { readonly type: string; readonly id: string | null };
  readonly outcome: 'success' | 'denied' | 'failure';
  readonly requestId: string;
  /** Non-sensitive context only: ids, codes and counts, never documents or contact details. */
  readonly metadata?: Readonly<Record<string, string | number | boolean | null>>;
}

/** Records security-relevant events in an append-only table (OWASP A09:2021, ASVS V16). */
export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}

export class DatabaseAuditLog implements AuditLog {
  readonly #db: Database;

  public constructor(db: Database) {
    this.#db = db;
  }

  public async record(entry: AuditEntry): Promise<void> {
    await this.#db.insert(auditEvents).values({
      actorId: entry.actor?.userId ?? null,
      actorRoles: entry.actor === null ? [] : [...entry.actor.roles].sort(),
      action: entry.action,
      targetType: entry.target.type,
      targetId: entry.target.id,
      outcome: entry.outcome,
      requestId: entry.requestId,
      metadata: { ...entry.metadata },
    });
  }
}
