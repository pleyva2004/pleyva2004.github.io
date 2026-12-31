/** grounded=false marks a placeholder still to be written. */
export type Beat = { text: string; grounded: boolean };

export type Chapter = {
  id: string;
  title: string;
  years: string;
  setting: string | null;
  beats: Beat[];
  equation: string | null; // TeX
  visual: string | null;
};

export type LifeStory = {
  intro: { title: string; subtitle: string };
  chapters: Chapter[]; // chronological; the last one closes the story
};

export type SceneStatus = 'loading' | 'ready' | 'failed';
