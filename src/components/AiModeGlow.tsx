'use client';

import { motion, useReducedMotion } from 'framer-motion';

// Only the 2px ring rotates; the inward glow is a static shadow so phones don't re-blur the screen each frame.
const CSS = `
@property --ai-glow-angle { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
@keyframes ai-glow-spin { to { --ai-glow-angle: 360deg; } }
.ai-glow-ring {
  padding: 2px;
  background: conic-gradient(from var(--ai-glow-angle),
    rgba(255,255,255,.9), rgba(160,160,160,.25), rgba(255,255,255,.55),
    rgba(120,120,120,.2), rgba(255,255,255,.9));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
  animation: ai-glow-spin 12s linear infinite;
}
@media (prefers-reduced-motion: reduce) { .ai-glow-ring { animation: none; } }
`;

export default function AiModeGlow() {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.4 }}
    >
      <style>{CSS}</style>
      <div className="absolute inset-0 shadow-[inset_0_0_28px_4px_rgba(255,255,255,0.14),inset_0_0_80px_8px_rgba(170,170,170,0.08)]" />
      <div className="ai-glow-ring absolute inset-0" />
    </motion.div>
  );
}
