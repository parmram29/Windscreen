import type { Metadata } from 'next';
import { RideApp } from '@/components/ride/ride-app';

export const metadata: Metadata = {
  title: 'Taxi',
  description: 'Request a taxi in Grenada. See drivers near you. Drivers keep the whole fare.',
};

export default function TaxiPage() {
  return <RideApp />;
}
