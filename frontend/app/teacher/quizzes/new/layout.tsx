import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'New quiz' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
