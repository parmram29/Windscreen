import {
  bigint,
  boolean,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { EligibilityProblem, TaxiTier, Vehicle } from '@windscreen/domain';

/**
 * Typed view of the tables created by the SQL files in ./migrations. The migrations are the
 * source of truth; this file must be kept in step with them, and the repository tests run
 * against a database built from the migrations to catch any drift.
 */
export const driverApplicationStatus = pgEnum('driver_application_status', [
  'pending',
  'approved',
  'rejected',
]);

export const driverApplications = pgTable('driver_applications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull(),
  status: driverApplicationStatus('status').notNull().default('pending'),
  plateNumber: text('plate_number').notNull(),
  vehicle: jsonb('vehicle').$type<Vehicle>().notNull(),
  registration: jsonb('registration')
    .$type<{ plateNumber: string; make: string; model: string; year: number }>()
    .notNull(),
  insurance: jsonb('insurance').$type<{ coversHire: boolean; expiresOn: string }>().notNull(),
  ownership: text('ownership').$type<'owned' | 'rented'>().notNull(),
  ownerPermissionProvided: boolean('owner_permission_provided').notNull(),
  assessedTier: text('assessed_tier').$type<TaxiTier>(),
  problems: jsonb('problems').$type<EligibilityProblem[]>().notNull().default([]),
  decidedBy: text('decided_by'),
  decisionReason: text('decision_reason'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditEvents = pgTable('audit_events', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  actorId: text('actor_id'),
  actorRoles: text('actor_roles').array().notNull().default([]),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  outcome: text('outcome').$type<'success' | 'denied' | 'failure'>().notNull(),
  requestId: text('request_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
});

export const schema = { driverApplicationStatus, driverApplications, auditEvents };
