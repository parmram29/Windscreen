interface RidePinProps {
  /** The four-digit PIN from the API, shown to the rider only. */
  readonly pin: string;
}

/**
 * The PIN the rider gives the driver on getting in. The driver can't start the ride without it,
 * which is how the rider knows they are in the car they booked.
 */
export function RidePin({ pin }: RidePinProps) {
  return (
    <section
      aria-labelledby="pin-heading"
      className="grid gap-3 rounded-field bg-white p-4 ring-1 ring-line"
    >
      <h2 id="pin-heading" className="text-base font-semibold">
        Your ride PIN
      </h2>
      <p className="sr-only">{pin.split('').join(' ')}</p>
      <div aria-hidden="true" className="flex gap-2">
        {pin.split('').map((digit, i) => (
          <span
            key={i}
            className="condensed tabular flex h-16 w-14 items-center justify-center rounded-sticker bg-glass text-4xl font-black ring-1 ring-line"
          >
            {digit}
          </span>
        ))}
      </div>
      <p className="text-sm text-muted">
        Give this PIN to your driver when you get in. They can’t start the ride without it. If the
        car or plate doesn’t match, don’t get in.
      </p>
    </section>
  );
}
