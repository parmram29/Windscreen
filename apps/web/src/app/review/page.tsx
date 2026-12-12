import type { Metadata } from 'next';
import { ReviewDesk } from '@/components/review-desk';

export const metadata: Metadata = {
  title: 'Review drivers',
  robots: { index: false },
};

export default function ReviewPage() {
  return (
    <section className="mx-auto w-full max-w-4xl px-5 pt-6 pb-16">
      <ReviewDesk />
    </section>
  );
}
