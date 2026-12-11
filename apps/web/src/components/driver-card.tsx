interface DriverCardProps {
  readonly firstName: string;
  readonly vehicle: { readonly make: string; readonly model: string; readonly colour: string };
  readonly plate: string;
  readonly status: string;
}

/** Who is coming. The plate is the largest thing on the card because it is what the rider checks. */
export function DriverCard({ firstName, vehicle, plate, status }: DriverCardProps) {
  return (
    <section aria-labelledby="driver-heading" className="grid gap-3 border-t-[3px] border-ink py-4">
      <p className="text-sm font-semibold font-bold">{status}</p>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 id="driver-heading" className="text-lg font-semibold">
            {firstName}
          </h2>
          <p className="text-muted">
            {vehicle.colour} {vehicle.make} {vehicle.model}
          </p>
        </div>
        <p
          aria-label={`Plate ${plate}`}
          className="display-narrow tabular border-[3px] border-ink px-3 py-1 text-2xl font-black tracking-wide"
        >
          {plate}
        </p>
      </div>
    </section>
  );
}
