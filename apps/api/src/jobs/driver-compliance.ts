/**
 * Daily driver compliance check: `npm run job:driver-compliance --workspace @windscreen/api`.
 * Suspends drivers whose licence, registration or insurance has lapsed or whose yearly check is
 * overdue, and reinstates those who have fixed it. Schedule it once a day, early morning.
 */
import { randomUUID } from 'node:crypto';
import { PROPOSED_COMPLIANCE_POLICY } from '@windscreen/domain';
import { connectPostgres } from '../infra/db/database.ts';
import { DatabaseAuditLog } from '../modules/audit/audit.service.ts';
import { ComplianceService } from '../modules/drivers/compliance.service.ts';
import { DrizzleDriverDocumentRepository } from '../modules/drivers/documents.repository.ts';
import { DrizzleDriverProfileRepository } from '../modules/drivers/driver-profiles.repository.ts';

const url = process.env['DATABASE_URL'];
if (url === undefined) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const handle = connectPostgres({ url, tls: process.env['DATABASE_TLS'] !== 'false' });
try {
  const report = await new ComplianceService({
    profiles: new DrizzleDriverProfileRepository(handle.db),
    documents: new DrizzleDriverDocumentRepository(handle.db),
    audit: new DatabaseAuditLog(handle.db),
    policy: PROPOSED_COMPLIANCE_POLICY,
    now: () => new Date(),
  }).sweep(`job-${randomUUID()}`);
  // Counts only: driver ids stay in the audit log, not in job output.
  console.log(
    `Checked ${String(report.checked)} drivers: ${String(report.suspended.length)} suspended, ` +
      `${String(report.reinstated.length)} reinstated, ${String(report.expiringSoon.length)} with documents expiring soon`,
  );
} finally {
  await handle.close();
}
