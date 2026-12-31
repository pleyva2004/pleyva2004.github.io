import Link from 'next/link';

// Temporary comparison page for the explore-mode "memory" prototypes.
const prototypes = [
  { href: '/lab/memory-depth', title: 'A. Depth parallax', note: 'Your real photo, given depth with an AI depth map and rendered in 3D.' },
  { href: '/lab/memory-stylized', title: 'B. Stylized 3D scene', note: 'A hand-built three.js pier at golden hour, inspired by the photo.' },
  { href: '/lab/memory-generated', title: 'C. AI-generated 3D', note: 'A 3D model generated from the photo by a 3D-generation service.' },
];

export default function LabPage() {
  return (
    <main className="min-h-screen bg-black px-6 pt-28 pb-16 text-white">
      <h1 className="font-display text-3xl font-bold">Memory prototypes</h1>
      <p className="mt-2 text-white/60">Three ways to open the explore story. Compare them on your phone and laptop.</p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-3">
        {prototypes.map((p) => (
          <li key={p.href}>
            <Link href={p.href} className="block rounded-2xl border border-white/10 p-5 transition-colors hover:bg-white/5">
              <span className="font-display text-lg font-semibold">{p.title}</span>
              <span className="mt-2 block text-sm text-white/60">{p.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
