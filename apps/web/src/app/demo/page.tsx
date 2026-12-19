import type { Metadata } from 'next';
import { DemoPanel } from '@/components/demo-panel';

export const metadata: Metadata = { title: 'Demo controls', robots: { index: false, follow: false } };

export default function DemoPage() {
  return <DemoPanel />;
}
