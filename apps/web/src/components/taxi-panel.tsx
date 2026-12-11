/**
 * Taxi booking, shown honestly until fares are set: the API refuses to quote without configured
 * rates, so the app says so rather than showing an invented price.
 */
export function TaxiPanel() {
  return (
    <section
      aria-labelledby="taxi-heading"
      className="grid gap-2 rounded-field bg-white p-4 ring-1 ring-line"
    >
      <h2 id="taxi-heading" className="condensed text-2xl font-extrabold">
        Or take a taxi
      </h2>
      <p>
        Drivers keep the whole fare. Before you book, you see the base fare, the charge per
        kilometre and the charge per minute.
      </p>
      <p className="text-sm text-muted">Taxi booking opens once fares are set.</p>
    </section>
  );
}
