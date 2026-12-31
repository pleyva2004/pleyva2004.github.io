'use client';

import dynamic from 'next/dynamic';

// WebGL only exists in the browser; keep three.js out of the static export's prerender.
const MemoryScene = dynamic(() => import('./MemoryScene'), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-50 bg-black" />,
});

export default function MemoryGeneratedPage() {
  return <MemoryScene />;
}
