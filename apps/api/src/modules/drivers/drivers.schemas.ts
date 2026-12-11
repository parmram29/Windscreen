import { z } from 'zod';
import type { StoredApplication } from './drivers.repository.ts';

/**
 * Request and response contracts for driver sign-up. Strict objects reject unknown fields, so a
 * client cannot set fields such as `status` or `userId` by adding them (OWASP API3:2023).
 */
const currentYear = new Date().getUTCFullYear();
const text = (max: number): z.ZodString => z.string().trim().min(1).max(max);
const plate = z
  .string()
  .trim()
  .min(2)
  .max(12)
  .regex(/^[A-Za-z0-9 -]+$/, 'Use letters, numbers, spaces or dashes');
const year = z
  .number()
  .int()
  .min(1990)
  .max(currentYear + 1);

export const DriverApplicationBody = z.strictObject({
  plateNumber: plate,
  vehicle: z.strictObject({
    make: text(40),
    model: text(40),
    year,
    passengerSeats: z.number().int().min(1).max(14),
    vehicleClass: z.enum(['standard', 'luxury']),
  }),
  registration: z.strictObject({ plateNumber: plate, make: text(40), model: text(40), year }),
  insurance: z.strictObject({ coversHire: z.boolean(), expiresOn: z.iso.date() }),
  ownership: z.enum(['owned', 'rented']),
  ownerPermissionProvided: z.boolean(),
});

export const ApplicationIdParams = z.strictObject({ id: z.uuid() });

export const ListApplicationsQuery = z.strictObject({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const DecisionBody = z.strictObject({
  status: z.enum(['approved', 'rejected']),
  reason: text(500),
});

const Problem = z.object({ code: z.string(), message: z.string() });

/** What the applicant sees about their own application. */
export const ApplicationView = z.object({
  id: z.uuid(),
  status: z.enum(['pending', 'approved', 'rejected']),
  eligible: z.boolean(),
  tier: z.enum(['standard', 'xl', 'deluxe']).nullable(),
  problems: z.array(Problem),
  decisionReason: z.string().nullable(),
  submittedAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
});

/** What a reviewer sees: the applicant's details as well. */
export const ReviewView = ApplicationView.extend({
  userId: z.string(),
  application: DriverApplicationBody,
});

export function toApplicationView(stored: StoredApplication): z.infer<typeof ApplicationView> {
  return {
    id: stored.id,
    status: stored.status,
    eligible: stored.assessment.eligible,
    tier: stored.assessment.tier,
    problems: [...stored.assessment.problems],
    decisionReason: stored.decisionReason,
    submittedAt: stored.createdAt.toISOString(),
    decidedAt: stored.decidedAt?.toISOString() ?? null,
  };
}

export function toReviewView(stored: StoredApplication): z.infer<typeof ReviewView> {
  return { ...toApplicationView(stored), userId: stored.userId, application: stored.application };
}
