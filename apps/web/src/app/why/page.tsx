import type { Metadata } from 'next';
import { WhyView } from '@/components/why-view';

export const metadata: Metadata = { title: 'Why' };

export default function WhyPage() {
  return <WhyView />;
}
