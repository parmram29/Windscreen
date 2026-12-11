# 0007. Run rides as a state machine with a start PIN and ride-only location sharing

- Status: proposed
- Date: 2026-12-11

## Context

A booked ride passes through clear steps, and each step may only be taken by the right person.
Two safety features matter most to riders: knowing the car is really theirs before getting in,
and letting someone they trust follow the trip. Uber's version of both is a ride PIN and
"share my trip" ([Uber safety](https://www.uber.com/us/en/ride/safety/)). Live location is also
the most sensitive data the app will hold.

## Decision

**State machine.** `requested → accepted → arrived → in_progress → completed`, with `cancelled`
reachable before pick-up only. The rules live in `packages/domain/src/rides/ride.ts`. Only an
active driver of the ride's tier can accept, only the assigned driver moves the ride on, and
either side can cancel before pick-up. The driver must still be in good standing to arrive and
start, so a driver suspended after accepting cannot collect the rider; they can cancel, or finish
a ride already under way. Either side can end a ride in progress, so a rider whose driver's
phone dies is never left in a ride that keeps sharing the trip and blocks the next booking. Every write checks a version number, so two requests
racing on one ride cannot both win, and database indexes allow one ride under way per rider and
per driver. Booking needs an `Idempotency-Key` header, so a retry on a bad connection returns the
ride already made instead of booking twice; the same key with a different request is refused.

**Start PIN.** Each ride gets four digits from the system's secure random generator. The rider
sees them in the app and tells the driver, who must enter them before the ride can start. Five
wrong tries lock the start and the ride must be cancelled. Each try is counted in the same
database statement that checks the limit, before the PIN is compared, so parallel guesses cannot
get past it. Tries by anyone but the assigned driver do not count, so nobody else can lock a
ride. The comparison is constant-time. The route also has its own rate limit.

The PIN is stored in plain text, not hashed: it must be shown to the rider again, it is valid
for one ride, and with 10,000 values a hash would not protect it. Instead it is cleared the moment
the ride starts, completes or is cancelled, never appears in a driver's view, and is redacted
from logs.

**Live location.**

- Shared only between the two people in the ride. The rider sees the driver from acceptance to
  drop-off; the driver sees the rider only until pick-up.
- Only the latest position of each side is kept, one row overwritten, never a trail.
- The server's clock dates each position, and anything older than two minutes is hidden.
- Positions are deleted in the same transaction that ends the ride. Saving a position reads the
  ride's status under a row lock first, so a position sent while the ride is ending cannot land
  after the clean-up.

**Sharing a trip.** The rider can make up to three links. Each is 32 random bytes; only a SHA-256
hash is stored and the token is shown once. A link shows the ride's status, the car and plate,
the driver's position while the car is on its way or driving, and the drop-off. It never shows
the rider's identity, the pick-up point or the PIN. Links stop working when the ride ends, when
the rider stops sharing, or after 12 hours. The public route has its own rate limit, answers an
unknown or expired link with the same 404, and writes no request log line, because the token is
in the path.

## Consequences

- Positions travel by polling for now; a push channel (WebSocket or server-sent events) is a later
  change behind the same rules.
- Finished ride records hold pick-up and drop-off points. How long to keep them is an open
  decision; a scheduled job should then delete or blur old ones.
- An emergency button, masked calling between rider and driver, and route-deviation alerts are
  not built yet.
