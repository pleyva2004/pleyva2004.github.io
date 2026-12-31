// Renders src/data/chalkboard-equations.json and chalkboard-centerpiece.json to inline-path SVG
// for the chalkboard.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { mathjax } = require('mathjax-full/js/mathjax.js');
const { TeX } = require('mathjax-full/js/input/tex.js');
const { SVG } = require('mathjax-full/js/output/svg.js');
const { liteAdaptor } = require('mathjax-full/js/adaptors/liteAdaptor.js');
const { RegisterHTMLHandler } = require('mathjax-full/js/handlers/html.js');
require('mathjax-full/js/input/tex/base/BaseConfiguration.js');
require('mathjax-full/js/input/tex/ams/AmsConfiguration.js');

const source = new URL('../src/data/chalkboard-equations.json', import.meta.url);
const centerpieceSource = new URL('../src/data/chalkboard-centerpiece.json', import.meta.url);
const target = new URL('../src/components/chalkboard/equations.generated.ts', import.meta.url);

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const document = mathjax.document('', {
  InputJax: new TeX({ packages: ['base', 'ams'] }),
  OutputJax: new SVG({ fontCache: 'none' }),
});

function render({ id, name, tex }) {
  const container = document.convert(tex, { display: true });
  const svg = adaptor.outerHTML(adaptor.firstChild(container));
  if (/data-mjx-error|data-mml-node="merror"/.test(svg)) {
    const message = svg.match(/data-mjx-error="([^"]*)"/)?.[1] ?? 'unknown error';
    throw new Error(`Equation "${id}": MathJax rejected the TeX (${message})`);
  }
  // A character missing from the MathJax font becomes <text>, which the chalk cannot stroke.
  if (/<text[\s>]/.test(svg)) throw new Error(`Equation "${id}": a character has no glyph path`);
  const width = Number(svg.match(/\swidth="([\d.]+)ex"/)?.[1]);
  const height = Number(svg.match(/\sheight="([\d.]+)ex"/)?.[1]);
  if (!width || !height) throw new Error(`Equation "${id}": no size in MathJax output`);
  return { id, name, tex, svg, width, height };
}

const equations = JSON.parse(readFileSync(source, 'utf8')).map(render);

// The centerpiece is plain text, one string per line.
const centerpiece = JSON.parse(readFileSync(centerpieceSource, 'utf8')).map((line, index) => {
  if (/[\\{}$&#^_%~]/.test(line)) {
    throw new Error(`Centerpiece line "${line}": TeX special characters are not supported`);
  }
  return render({ id: `centerpiece-${index + 1}`, name: line, tex: `\\text{${line}}` });
});

writeFileSync(
  target,
  `// GENERATED FILE, do not edit by hand.
// Source: src/data/chalkboard-{equations,centerpiece}.json. Regenerate with: npm run chalk:gen

export type ChalkEquation = {
  id: string;
  name: string;
  tex: string;
  svg: string;
  /** in ex */
  width: number;
  /** in ex */
  height: number;
};

export const equations: ChalkEquation[] = ${JSON.stringify(equations, null, 2)};

export const centerpiece: ChalkEquation[] = ${JSON.stringify(centerpiece, null, 2)};
`,
);

console.log(`Wrote ${equations.length} equations and ${centerpiece.length} centerpiece lines`);
