import type { Metadata } from 'next';
import { DriverApp } from '@/components/drive/driver-app';

export const metadata: Metadata = {
  title: 'Drive',
  description: 'Go online, take ride requests and keep the whole fare.',
};

export default function DrivePage() {
  return <DriverApp />;
}
