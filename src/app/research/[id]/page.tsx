import { researchPapers } from '@/constants/research/research-papers';
import ResearchDetailClient from './ResearchDetailClient';

export function generateStaticParams() {
  return researchPapers.map(({ id }) => ({ id }));
}

export default function ResearchDetailPage() {
  return <ResearchDetailClient />;
}
