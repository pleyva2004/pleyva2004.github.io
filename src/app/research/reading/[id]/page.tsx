import { readingList } from '@/constants/research/reading-list';
import ReadingViewClient from './ReadingViewClient';

export function generateStaticParams() {
  return readingList.map(({ id }) => ({ id }));
}

export default function ReadingViewPage() {
  return <ReadingViewClient />;
}
