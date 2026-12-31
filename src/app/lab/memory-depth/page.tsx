'use client';

import dynamic from 'next/dynamic';

const MemoryDepth = dynamic(() => import('./MemoryDepth'), {
  ssr: false,
  loading: () => <div className="fixed inset-0 bg-black" />,
});

export default function MemoryDepthPage() {
  return <MemoryDepth />;
}
