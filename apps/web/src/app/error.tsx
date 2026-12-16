'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="mx-auto w-full max-w-3xl px-5 pt-6 pb-16">
      <h1 className="display text-4xl">Something went wrong</h1>
      <p className="mt-3 mb-5 max-w-[52ch] text-muted">
        This page did not load. Your trip plan and documents are not lost.
      </p>
      <button
        type="button"
        onClick={reset}
        className="inline-flex min-h-12 items-center justify-center rounded-[4px] bg-ink px-6 font-semibold text-salt hover:bg-ink/90"
      >
        Try again
      </button>
    </section>
  );
}
