import type { Metadata } from 'next';
import { DriverVerification } from '@/components/driver-verification';

export const metadata: Metadata = {
  title: 'Verify your documents',
  description:
    'Photograph your registration, insurance, driving licence and your face. Windscreen checks the dates, plates and names, then sends them to a person for review.',
};

export default function VerifyPage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-5 pt-6 pb-16">
      <div className="mb-10 grid max-w-[60ch] gap-3">
        <h1 className="display text-4xl sm:text-5xl">Verify your documents</h1>
        <p className="text-muted">
          Riders trust the plate on the car. So we check every document before a driver takes a
          ride: the dates, the plate on each paper, the names, and that your insurance covers
          carrying passengers. A person then looks at your photos and confirms the policy with your
          insurer.
        </p>
      </div>
      <DriverVerification />
    </section>
  );
}
