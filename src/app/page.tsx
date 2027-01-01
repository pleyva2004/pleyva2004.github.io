'use client';

import React from 'react';
import Header from '../components/Header';
import Hero from '../components/Hero';
import Contact from '../components/Contact';

export default function Home() {
  return (
    <div className="min-h-screen bg-black text-foreground">
      <Header />
      <main>
        <Hero />
        <Contact />
      </main>
    </div>
  );
}
