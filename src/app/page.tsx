'use client';

import React from 'react';
import Link from 'next/link';
import { researchPapers } from '@/constants/research/research-papers';
import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import Header from '../components/Header';
import Hero from '../components/Hero';
import Timeline from '../components/Timeline';
import Contact from '../components/Contact';
import Sidebar from '../components/Sidebar';
import WorkInProgress from '../components/WorkInProgress';
import ChatInterface from '../components/ChatInterface';

export default function Home() {
  const [isNetworkVisible, setIsNetworkVisible] = useState(false);
  const [isChatVisible, setIsChatVisible] = useState(false);

  const featuredPaper = researchPapers.find((paper) => paper.id === 'subagent-routing-bench');

  return (
    <div className="min-h-screen text-foreground">
      <Sidebar
        onNetworkToggle={() => setIsNetworkVisible(true)}
        onChatToggle={() => setIsChatVisible(true)}
      />
      <Header />
      <main>
        <Hero />
        {featuredPaper && (
          <section aria-labelledby="featured-research-title" className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
            <h2 id="featured-research-title" className="text-2xl md:text-3xl font-bold font-display text-white mb-5">Featured research</h2>
            <div className="bg-dark-card border border-white/10 rounded-2xl p-6 md:p-8">
              <Link href={`/research/${featuredPaper.id}`} className="text-xl md:text-2xl font-bold font-display text-white hover:text-blue-400 transition-colors">
                {featuredPaper.title}
              </Link>
              <p className="mt-3 text-gray-300 leading-relaxed">
                499 sub-agent runs evaluating Claude Code model routing, reasoning effort, and cost.
                On the harder coding benchmark, Haiku low cost around 80% less per success than Sonnet low at API-equivalent prices.
              </p>
              <p className="mt-2 text-sm text-gray-400">Case study on one repository; coding pass rates were near the benchmark ceiling.</p>
              <div className="flex flex-wrap items-center gap-4 mt-5 text-sm font-semibold">
                <Link href={`/research/${featuredPaper.id}`} className="text-blue-400 hover:text-white transition-colors">View research</Link>
                <a href={featuredPaper.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-white transition-colors">Read paper (PDF)</a>
                <a href={featuredPaper.repositoryUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-white transition-colors">Code &amp; data</a>
                <a href={featuredPaper.posterUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-white transition-colors">Poster</a>
              </div>
            </div>
          </section>
        )}
        <Timeline />
        <Contact />
      </main>
      <WorkInProgress
        isVisible={isNetworkVisible}
        onClose={() => setIsNetworkVisible(false)}
      />
      <AnimatePresence>
        {isChatVisible && (
          <ChatInterface
            onClose={() => setIsChatVisible(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
