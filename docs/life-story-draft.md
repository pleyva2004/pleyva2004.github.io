# Life story: draft outline for "Explore"

**How to read this**

- **[G]** = the fact is in the repo (or in your brief, where marked). The "why it mattered" wording is my suggestion, so correct it freely.
- **[P]** = placeholder. Nothing is known, and only you can fill it.
- Visuals and equations are suggestions. None of the photos or objects are confirmed to exist.

## 1. How it should feel (suggested, in your voice)

> You got curious, so come walk with me. This isn't a résumé. It's how a kid born in 2004 kept finding the same thing in different places: math. Some chapters are about school, some about building things that broke, and some about questions I still haven't answered. Take your time. Follow the chalk.

## 2. Chapters

### Chapter 1: "Before the first equation" (2004)

**Setting:** TBD

- **[G, your brief]** The story starts in 2004: you're 22 now.
- **[P]** Where were you born, and where did you grow up?
- **[P]** Who was around you, and what did home sound like?

**Visual:** baby or family photo. Equation: `t = 0`.
**Source:** birth year inferred from your brief (age 22), not from the repo. Everything else: PLACEHOLDER: needs Pablo.

### Chapter 2: "Taking things apart" (about 2005–2014, years assumed)

**Setting:** TBD

- **[P]** What did you play with, build or break?
- **[P]** What questions did you keep asking adults?

**Visual:** a childhood object you still have. Equation: `1 + 1 = 2`.
**Source:** PLACEHOLDER: needs Pablo.

### Chapter 3: "The first time math clicked" (year TBD)

**Setting:** TBD

- **[P]** A first memory of math that felt like yours.
- **[P]** A teacher, book, game or problem that did it, and why it stuck.

**Visual:** an old notebook page. Equation: `a² + b² = c²` (swap for your actual first).
**Source:** PLACEHOLDER: needs Pablo.

### Chapter 4: "Figuring out what I was good at" (about 2018–2022, years assumed)

**Setting:** TBD (high school)

- **[P]** Which school, and what did you care about then?
- **[P]** The first thing you programmed.
- **[P]** A setback or turning point, and what it changed.

**Visual:** school photo, first computer. Equation: the quadratic formula.
**Source:** PLACEHOLDER: needs Pablo.

### Chapter 5: "Statistics meets code" (start year TBD – present)

**Setting:** NJIT

- **[G]** You study Applied Statistics and Computer Science as an undergraduate, graduating May 2027.
- **[G]** You did data analysis and FinTech research as a research assistant (undated).
- **[P]** Why NJIT, and why statistics together with CS?

**Visual:** first day on campus. Equation: `P(A|B) = P(B|A)·P(A) / P(B)`.
**Source:** `src/lib/realtime/session-config.ts` (education); `src/app/api/ask/route.ts` (research assistant).

### Chapter 6: "Half a million records a day" (May–Aug 2024)

**Setting:** Caterpillar, Software Engineering Intern (location TBD)

- **[G]** You built a data pipeline ingesting 500K+ daily records from Slack, Jira and Confluence.
- **[G]** You fine-tuned BERT and GPT-3.5 to classify collaboration patterns at 89% accuracy.
- **[P]** What was it like to have your first internship? What surprised you?

**Visual:** badge or desk photo. Equation: `accuracy = correct / total = 0.89`.
**Source:** `src/data/timeline.ts`, `src/lib/realtime/session-config.ts`.

### Chapter 7: "Helping someone else with calculus" (Aug–Oct 2024)

**Setting:** Radical AI; NJIT coursework

- **[G]** You built Rex, a web app that helped students improve Calculus and Pre-Calculus grades to upwards of 93%.
- **[G]** You finished a statistical study of insurance charges (R² = 0.769) and presented it on October 3, 2024. Smoking status was the strongest predictor.
- **[P]** Did a particular student or moment make this feel worth it?

**Visual:** Rex screenshot, a residual plot. Equation: `d/dx xⁿ = n·xⁿ⁻¹`, or `y = Xβ + ε`.
**Source:** `src/data/timeline.ts`; `src/constants/research/research-papers.ts`.

### Chapter 8: "Down the quantum rabbit hole" (about late 2024 – early 2025)

**Setting:** reading papers; hackathons at NYU and Princeton

- **[G]** You read about quantum learning and regression from November 2024 to February 2025.
- **[G]** You won 1st place at an NYU hackathon with QuSotch: Quantum Monte Carlo, about 75% less computational complexity than classical Monte Carlo (hackathon date not in repo).
- **[G]** You won 1st place at a Princeton hackathon with Illume, a learning and research assistant (date not in repo).
- **[P]** Who was on your team, and what was the night like?

**Visual:** hackathon team photo or prize. Equation: Monte Carlo error `O(1/√N)`.
**Source:** `src/constants/research/reading-list.ts`; `src/lib/realtime/session-config.ts`. Placing the hackathons here is my guess.

### Chapter 9: "Agents at Apple" (May–Aug 2025)

**Setting:** Apple, AI/ML Product Engineering Intern (location TBD)

- **[G]** You architected multi-agent orchestration joining the Apple Foundation Model with MCP, using GraphRAG.
- **[G]** You used Touch ID as a human check in an Apple Pay agentic payment flow.
- **[G]** You presented the Agentic Shopping prototype to higher leadership.
- **[P]** What did you feel walking into that presentation?

**Visual:** a photo you're allowed to share (check confidentiality). Equation: a graph, `G = (V, E)`.
**Source:** `src/data/timeline.ts`, `src/lib/realtime/session-config.ts`.

### Chapter 10: "Small models, big idea" (Sep 2025 – present)

**Setting:** Undergraduate Research and Innovation (URI) fellowship, NJIT

- **[G]** You're training a 3B-parameter small language model for one-step reasoning and tool selection.
- **[G]** You're building datasets of mathematical proofs and logic puzzles, so math is now the training data.
- **[G]** In October 2025 you dated a proposal for efficient on-device models for business workflows.
- **[P]** The moment you decided small models were your thing.

**Visual:** a proof from the dataset on the chalkboard. Equation: LoRA, `W' = W + BA`.
**Source:** `src/data/timeline.ts`; `src/constants/research/research-papers.ts`.

### Chapter 11: "Building what I wished existed" (2026)

**Setting:** Levrok Labs; NJIT

- **[G]** You founded Levrok Labs (founder per your brief; founding date unknown) to bring private, agentic, resource-efficient AI to small and medium business owners.
- **[G]** In November 2026 you completed a 499-run benchmark on routing sub-agents by model and effort.
- **[G]** You're taking an MS/PhD Deep Learning course and building custom optimization algorithms (term TBD).
- **[P]** Why small business owners? Is there a person behind that?

**Visual:** Levrok Labs mark, the research poster. Equation: `cost per success = total cost / successes`.
**Source:** `src/lib/realtime/session-config.ts`; `src/components/Contact.tsx`; `src/constants/research/research-papers.ts`.

**Undated, place where they belong:** NeuroCache (KV-cache compression), a multilingual voice agent for mechanic shop workers (Spanish, Portuguese, Arabic, English), an emotion-aware music recommender (`session-config.ts`), and a low-latency Live Speech Agent prototype (`ask/route.ts`).

## 3. Open questions

1. **Where does the story begin?** Birthplace, home, family: as much as you want public.
2. **What was your first real moment with math?** It's the thread, and the repo says nothing about it.
3. **Why do small business owners matter to you?** This would connect your past to Levrok Labs.
4. When did you start at NJIT, found Levrok Labs, and win the two hackathons?
5. The repo disagrees with itself. Which versions are right?
   - Apple: `timeline.ts` says "AI/ML Product Engineering Intern". `ask/route.ts` says "AI Product & Strategy Intern" who led a team of 3 interns.
   - Caterpillar: `timeline.ts` describes a Slack/Jira/Confluence pipeline. `ask/route.ts` describes Azure DevOps/GitHub data and PowerBI.
6. What's the story of the pier photo? Where, when, and who took it?
7. What happens outside school and work?

## 4. Closing chapter

### Chapter 12: "Golden hour" (now → May 2027)

**Setting:** the pier (location TBD)

- **[G, your brief]** Return to the opening photo. The visitor now knows who is standing there.
- **[G]** You graduate in May 2027.
- **[P]** What are you looking toward?

**Visual:** the pier photo, with the chalk equations from each chapter fading in across the sky, ending on:

> "AI is the great equalizer. Build what you wish existed."

Then offer a way to talk: GitHub, LinkedIn, email, Levrok Labs.

**Source:** photo and quote from your brief; graduation from `src/lib/realtime/session-config.ts`; links from `src/components/Contact.tsx`; the pier's story is PLACEHOLDER: needs Pablo.
