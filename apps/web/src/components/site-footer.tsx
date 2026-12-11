export function SiteFooter() {
  return (
    <footer className="mt-12 border-t border-line text-sm text-muted">
      <div className="mx-auto w-full max-w-3xl space-y-2 px-4 py-6">
        <p>
          Bus routes and fares follow the Grenada Transport Commission schedule effective 1 January
          2027, compiled in the open at <code>data/gtfs</code>. Windscreen has no live bus tracking,
          so it never shows arrival times.
        </p>
        <p>Taxi drivers pay a flat service fee and keep the whole fare. Commission is EC$0.00.</p>
      </div>
    </footer>
  );
}
