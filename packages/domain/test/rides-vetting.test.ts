import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyRideCommand,
  assessStanding,
  canSendLocation,
  counterpartOf,
  isFresh,
  canShareSeeDriver,
  isValidRidePin,
  requiredDocuments,
  roleInRide,
  shouldAskForIdentityCheck,
  type DocumentRecord,
  type RideActor,
  type RideState,
} from '../src/index.ts';

const rider: RideActor = { userId: 'rider-1', isActiveDriver: false };
const driver: RideActor = { userId: 'driver-1', isActiveDriver: true };
const otherDriver: RideActor = { userId: 'driver-2', isActiveDriver: true };

function ride(overrides: Partial<RideState> = {}): RideState {
  return { riderId: 'rider-1', driverId: null, status: 'requested', pinAttempts: 0, ...overrides };
}

describe('applyRideCommand', () => {
  it('walks the happy path from request to completion', () => {
    let state = ride();
    for (const [actor, command, expected] of [
      [driver, { type: 'accept' }, 'accepted'],
      [driver, { type: 'arrive' }, 'arrived'],
      [driver, { type: 'start', pinMatches: true }, 'in_progress'],
      [driver, { type: 'complete' }, 'completed'],
    ] as const) {
      const result = applyRideCommand(state, actor, command);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.status).toBe(expected);
      state = { ...state, ...result.value };
    }
    expect(state.driverId).toBe('driver-1');
  });

  it('lets only an active driver who is not the rider accept', () => {
    expect(applyRideCommand(ride(), rider, { type: 'accept' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_PARTICIPANT' },
    });
    const selfRide = ride({ riderId: 'driver-1' });
    expect(applyRideCommand(selfRide, driver, { type: 'accept' }).ok).toBe(false);
  });

  it('refuses a second driver once a ride is taken', () => {
    const taken = ride({ status: 'accepted', driverId: 'driver-1' });
    expect(applyRideCommand(taken, otherDriver, { type: 'accept' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION', from: 'accepted' },
    });
    expect(applyRideCommand(taken, otherDriver, { type: 'arrive' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_PARTICIPANT' },
    });
  });

  it('does not let steps be skipped', () => {
    const accepted = ride({ status: 'accepted', driverId: 'driver-1' });
    expect(applyRideCommand(accepted, driver, { type: 'start', pinMatches: true })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
    expect(applyRideCommand(accepted, driver, { type: 'complete' }).ok).toBe(false);
  });

  it('does not let the rider drive the ride forward', () => {
    const arrived = ride({ status: 'arrived', driverId: 'driver-1' });
    expect(applyRideCommand(arrived, rider, { type: 'start', pinMatches: true })).toMatchObject({
      ok: false,
      error: { code: 'NOT_PARTICIPANT' },
    });
  });

  it('lets the rider end a ride in progress, but not before pick-up', () => {
    const moving = ride({ status: 'in_progress', driverId: 'driver-1' });
    expect(applyRideCommand(moving, rider, { type: 'complete' })).toMatchObject({
      ok: true,
      value: { status: 'completed', by: 'rider' },
    });
    expect(applyRideCommand(moving, otherDriver, { type: 'complete' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_PARTICIPANT' },
    });
    const arrived = ride({ status: 'arrived', driverId: 'driver-1' });
    expect(applyRideCommand(arrived, rider, { type: 'complete' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
  });

  it('stops a driver suspended after accepting from picking up, but lets them finish', () => {
    const suspended: RideActor = { userId: 'driver-1', isActiveDriver: false };
    const accepted = ride({ status: 'accepted', driverId: 'driver-1' });
    expect(applyRideCommand(accepted, suspended, { type: 'arrive' })).toMatchObject({
      ok: false,
      error: { code: 'DRIVER_NOT_ACTIVE' },
    });
    const arrived = ride({ status: 'arrived', driverId: 'driver-1' });
    expect(applyRideCommand(arrived, suspended, { type: 'start', pinMatches: true })).toMatchObject(
      { ok: false, error: { code: 'DRIVER_NOT_ACTIVE' } },
    );
    expect(applyRideCommand(arrived, suspended, { type: 'cancel' })).toMatchObject({
      ok: true,
      value: { by: 'driver' },
    });
    const moving = ride({ status: 'in_progress', driverId: 'driver-1' });
    expect(applyRideCommand(moving, suspended, { type: 'complete' }).ok).toBe(true);
  });

  it('counts wrong PINs and locks the start after the limit', () => {
    let state = ride({ status: 'arrived', driverId: 'driver-1' });
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const result = applyRideCommand(state, driver, { type: 'start', pinMatches: false });
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'WRONG_PIN', pinAttempts: attempt, attemptsLeft: 5 - attempt },
      });
      state = { ...state, pinAttempts: attempt };
    }
    expect(applyRideCommand(state, driver, { type: 'start', pinMatches: true })).toMatchObject({
      ok: false,
      error: { code: 'PIN_LOCKED' },
    });
    // A locked ride can still be cancelled by either side.
    expect(applyRideCommand(state, rider, { type: 'cancel' })).toMatchObject({
      ok: true,
      value: { status: 'cancelled', by: 'rider' },
    });
  });

  it('allows cancelling before pick-up only, and only by a participant', () => {
    const accepted = ride({ status: 'accepted', driverId: 'driver-1' });
    expect(applyRideCommand(accepted, driver, { type: 'cancel' })).toMatchObject({
      ok: true,
      value: { by: 'driver' },
    });
    expect(applyRideCommand(accepted, otherDriver, { type: 'cancel' }).ok).toBe(false);
    const moving = ride({ status: 'in_progress', driverId: 'driver-1' });
    expect(applyRideCommand(moving, rider, { type: 'cancel' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_TRANSITION' },
    });
  });

  it('knows each caller role', () => {
    const accepted = ride({ status: 'accepted', driverId: 'driver-1' });
    expect(roleInRide(accepted, 'rider-1')).toBe('rider');
    expect(roleInRide(accepted, 'driver-1')).toBe('driver');
    expect(roleInRide(accepted, 'someone')).toBeNull();
    expect(roleInRide(ride(), 'driver-1')).toBeNull();
  });

  it('accepts only four-digit PINs', () => {
    expect(isValidRidePin('0042')).toBe(true);
    for (const bad of ['42', '12345', '12a4', ' 1234', '']) expect(isValidRidePin(bad)).toBe(false);
  });
});

describe('location sharing', () => {
  it('shares the driver until the ride ends and the rider only until pick-up', () => {
    expect(canSendLocation('driver', 'requested')).toBe(false);
    expect(canSendLocation('driver', 'accepted')).toBe(true);
    expect(canSendLocation('driver', 'in_progress')).toBe(true);
    expect(canSendLocation('driver', 'completed')).toBe(false);
    expect(canSendLocation('rider', 'arrived')).toBe(true);
    expect(canSendLocation('rider', 'in_progress')).toBe(false);
    expect(canSendLocation('rider', 'cancelled')).toBe(false);
  });

  it('shows each side the other person and hides stale positions', () => {
    expect(counterpartOf('rider')).toBe('driver');
    expect(counterpartOf('driver')).toBe('rider');
    const now = new Date('2027-01-05T14:00:00Z');
    expect(isFresh(new Date('2027-01-05T13:58:00Z'), now)).toBe(true);
    expect(isFresh(new Date('2027-01-05T13:57:59Z'), now)).toBe(false);
  });

  it('shows a shared contact the car only while a driver is on the way or driving', () => {
    expect(canShareSeeDriver('in_progress')).toBe(true);
    expect(canShareSeeDriver('requested')).toBe(false);
    expect(canShareSeeDriver('completed')).toBe(false);
  });
});

describe('assessStanding', () => {
  const today = '2027-01-10';
  const accepted = (
    kind: DocumentRecord['kind'],
    expiresOn: string | null = null,
  ): DocumentRecord => ({
    kind,
    status: 'accepted',
    expiresOn,
  });
  const complete: DocumentRecord[] = [
    accepted('driving_licence', '2029-01-01'),
    accepted('vehicle_registration', '2027-12-31'),
    accepted('hire_insurance', '2027-06-30'),
    accepted('driver_photo'),
  ];

  it('clears a driver with every document accepted and in date', () => {
    expect(
      assessStanding({ ownership: 'owned', documents: complete, verifiedOn: today }, today),
    ).toEqual({
      canDrive: true,
      issues: [],
      expiringSoon: [],
    });
  });

  it('needs the owner permission for a rented car', () => {
    expect(requiredDocuments('rented')).toContain('owner_permission');
    const standing = assessStanding(
      { ownership: 'rented', documents: complete, verifiedOn: null },
      today,
    );
    expect(standing.canDrive).toBe(false);
    expect(standing.issues.map((i) => [i.code, i.kind])).toEqual([
      ['DOCUMENT_MISSING', 'owner_permission'],
    ]);
  });

  it('ignores documents that are not accepted', () => {
    const documents = complete.map((doc) =>
      doc.kind === 'driver_photo' ? { ...doc, status: 'pending_review' as const } : doc,
    );
    const standing = assessStanding({ ownership: 'owned', documents, verifiedOn: null }, today);
    expect(standing.issues.map((i) => i.code)).toEqual(['DOCUMENT_MISSING']);
  });

  it('suspends on an expired document, and a renewal clears it', () => {
    const lapsed = complete.map((doc) =>
      doc.kind === 'hire_insurance' ? { ...doc, expiresOn: '2027-01-09' } : doc,
    );
    const standing = assessStanding(
      { ownership: 'owned', documents: lapsed, verifiedOn: null },
      today,
    );
    expect(standing.canDrive).toBe(false);
    expect(standing.issues[0]).toMatchObject({ code: 'DOCUMENT_EXPIRED', kind: 'hire_insurance' });

    const renewed = [...lapsed, accepted('hire_insurance', '2028-01-09')];
    expect(
      assessStanding({ ownership: 'owned', documents: renewed, verifiedOn: null }, today).canDrive,
    ).toBe(true);
  });

  it('treats the expiry day itself as still valid and warns ahead of it', () => {
    const soon = complete.map((doc) =>
      doc.kind === 'hire_insurance' ? { ...doc, expiresOn: today } : doc,
    );
    const standing = assessStanding(
      { ownership: 'owned', documents: soon, verifiedOn: null },
      today,
    );
    expect(standing.canDrive).toBe(true);
    expect(standing.expiringSoon).toEqual([{ kind: 'hire_insurance', expiresOn: today }]);
  });

  it('flags an expiring document accepted without a date', () => {
    const undated = complete.map((doc) =>
      doc.kind === 'driving_licence' ? { ...doc, expiresOn: null } : doc,
    );
    const standing = assessStanding(
      { ownership: 'owned', documents: undated, verifiedOn: null },
      today,
    );
    expect(standing.issues[0]).toMatchObject({ code: 'EXPIRY_MISSING', kind: 'driving_licence' });
  });

  it('asks for the yearly re-check', () => {
    const standing = assessStanding(
      { ownership: 'owned', documents: complete, verifiedOn: '2026-01-09' },
      today,
    );
    expect(standing.issues.map((i) => i.code)).toEqual(['REVERIFICATION_DUE']);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('shouldAskForIdentityCheck', () => {
  const now = new Date('2027-01-05T14:00:00Z');
  const hoursAgo = (h: number): Date => new Date(now.getTime() - h * 3_600_000);

  it('always asks a driver who has never been checked', () => {
    expect(shouldAskForIdentityCheck(null, now, () => 0.99)).toBe(true);
  });

  it('never asks twice within a day', () => {
    expect(shouldAskForIdentityCheck(hoursAgo(5), now, () => 0)).toBe(false);
  });

  it('asks at random in between, and always after two weeks', () => {
    expect(shouldAskForIdentityCheck(hoursAgo(48), now, () => 0.05)).toBe(true);
    expect(shouldAskForIdentityCheck(hoursAgo(48), now, () => 0.5)).toBe(false);
    expect(shouldAskForIdentityCheck(hoursAgo(14 * 24), now, () => 0.99)).toBe(true);
  });
});
