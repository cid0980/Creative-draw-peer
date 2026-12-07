// Compact English + Math, Physics & Chemistry Teaching Vocabulary for Handwriting Disambiguation
// Used to score top-3 character candidate probabilities per letter cluster so visually similar
// characters (e.g. r/n, u/v, l/I/i, o/a, e/c, g/q, h/b) snap cleanly to valid words when confident!

const RAW_WORDS = [
  // Common everyday & classroom words
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was', 'one',
  'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two',
  'way', 'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use', 'yes', 'hi', 'hey',
  'hello', 'bye', 'good', 'great', 'nice', 'well', 'best', 'next', 'last', 'first', 'second', 'third',
  'step', 'note', 'example', 'answer', 'question', 'problem', 'solution', 'find', 'solve', 'prove',
  'given', 'show', 'that', 'this', 'with', 'from', 'they', 'will', 'would', 'there', 'their', 'what',
  'about', 'which', 'when', 'make', 'like', 'time', 'just', 'know', 'take', 'into', 'year', 'your',
  'some', 'could', 'them', 'other', 'than', 'then', 'look', 'only', 'come', 'over', 'think', 'also',
  'back', 'after', 'work', 'well', 'even', 'want', 'because', 'these', 'give', 'most', 'true', 'false',
  'left', 'right', 'up', 'down', 'top', 'bottom', 'high', 'low', 'fast', 'slow', 'start', 'end', 'stop',
  'open', 'close', 'input', 'output', 'data', 'code', 'loop', 'node', 'tree', 'list', 'graph', 'test',

  // Mathematics
  'math', 'sum', 'add', 'plus', 'minus', 'times', 'divide', 'equal', 'equals', 'root', 'square', 'cube',
  'power', 'log', 'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'angle', 'line', 'point', 'plane', 'area',
  'volume', 'radius', 'diameter', 'circle', 'triangle', 'rect', 'rectangle', 'sphere', 'cone', 'prism',
  'matrix', 'vector', 'scalar', 'limit', 'integral', 'derivative', 'slope', 'curve', 'axis', 'axes',
  'origin', 'set', 'union', 'null', 'zero', 'prime', 'even', 'odd', 'mean', 'mode', 'median', 'ratio',
  'rate', 'percent', 'proof', 'theorem', 'lemma', 'formula', 'linear', 'quad', 'degree', 'radian',

  // Physics
  'force', 'mass', 'weight', 'speed', 'velocity', 'accel', 'momentum', 'impulse', 'energy', 'work',
  'power', 'joule', 'watt', 'newton', 'pascal', 'volt', 'voltage', 'amp', 'ampere', 'current', 'ohm',
  'resist', 'resistor', 'charge', 'field', 'flux', 'magnet', 'coil', 'wave', 'freq', 'hertz', 'light',
  'lens', 'mirror', 'focus', 'focal', 'ray', 'optic', 'heat', 'temp', 'kelvin', 'pressure', 'density',
  'fluid', 'torque', 'spring', 'pulley', 'friction', 'gravity', 'orbit', 'atom', 'nuclear', 'proton',
  'neutron', 'electron', 'photon', 'quantum', 'spin', 'laser', 'circuit', 'diode', 'ground', 'battery',

  // Chemistry & Biology
  'chem', 'acid', 'base', 'salt', 'mole', 'molar', 'bond', 'ionic', 'covalent', 'gas', 'liquid', 'solid',
  'aqueous', 'phase', 'state', 'react', 'reaction', 'yield', 'catalyst', 'redox', 'oxidize', 'reduce',
  'anode', 'cathode', 'ion', 'cation', 'anion', 'metal', 'alkali', 'noble', 'halide', 'oxide', 'water',
  'carbon', 'oxygen', 'nitrogen', 'hydrogen', 'helium', 'lithium', 'boron', 'neon', 'sodium', 'chlorine',
  'argon', 'potassium', 'calcium', 'iron', 'copper', 'zinc', 'silver', 'gold', 'mercury', 'lead',
  'alkane', 'alkene', 'alkyne', 'alcohol', 'ether', 'ester', 'amine', 'amide', 'ketone', 'benzene',
  'ring', 'chain', 'polymer', 'cell', 'dna', 'rna', 'atp', 'gene', 'protein', 'enzyme', 'lipid',
];

const WORD_SET = new Set(RAW_WORDS.map((w) => w.toLowerCase()));

/**
 * Given top-K character probabilities for each letter position in a single word,
 * searches top combinations and applies a gentle lexical prior boost if a high-probability
 * candidate forms a known English / STEM word!
 * If the user wrote an arbitrary custom word or name (not in dictionary), the raw top-1 neural
 * choice is preserved untouched unless a dictionary word is very close in probability.
 */
export function refineWordWithLexicon(
  letterCandidates: Array<Array<{ ch: string; score: number }>>
): { primary: string; alt: string | null } {
  if (letterCandidates.length === 0) {
    return { primary: '', alt: null };
  }

  // Raw greedy top-1
  const rawTop1 = letterCandidates.map((c) => c[0]?.ch ?? '').join('');

  // Keep punctuation suffix ('.', '!', '?') separate during dictionary lookup
  const lastList = letterCandidates[letterCandidates.length - 1];
  const hasPunctSuffix =
    lastList &&
    lastList[0] &&
    (lastList[0].ch === '.' || lastList[0].ch === '!' || lastList[0].ch === '?');

  const coreCols = hasPunctSuffix
    ? letterCandidates.slice(0, -1)
    : letterCandidates;
  const punct = hasPunctSuffix ? lastList[0].ch : '';

  if (coreCols.length < 2 || coreCols.length > 12) {
    // Build simple 2nd-best alt by swapping most uncertain character
    let altWord: string | null = null;
    let smallestGap = Infinity;
    let swapIdx = -1;
    for (let i = 0; i < letterCandidates.length; i++) {
      const cands = letterCandidates[i];
      if (cands.length >= 2) {
        const gap = cands[0].score - cands[1].score;
        if (gap < smallestGap) {
          smallestGap = gap;
          swapIdx = i;
        }
      }
    }
    if (swapIdx !== -1 && smallestGap < 0.45) {
      altWord = letterCandidates
        .map((c, idx) => (idx === swapIdx ? c[1].ch : c[0].ch))
        .join('');
    }
    return { primary: rawTop1, alt: altWord !== rawTop1 ? altWord : null };
  }

  // Beam search (width 24) over top-3 per position
  let beam: Array<{ str: string; logScore: number }> = [{ str: '', logScore: 0 }];
  for (const col of coreCols) {
    const nextBeam: Array<{ str: string; logScore: number }> = [];
    const topChoices = col.slice(0, 3);
    for (const prefix of beam) {
      for (const choice of topChoices) {
        if (choice.score < 0.04) continue;
        nextBeam.push({
          str: prefix.str + choice.ch,
          logScore: prefix.logScore + Math.log(Math.max(0.02, choice.score)),
        });
      }
    }
    nextBeam.sort((a, b) => b.logScore - a.logScore);
    beam = nextBeam.slice(0, 24);
  }

  if (beam.length === 0) {
    return { primary: rawTop1, alt: null };
  }

  // Apply lexicon boost (+0.65 per-char normalized log bonus if exact match in STEM/English dictionary)
  const scored = beam.map((item) => {
    const inDict = WORD_SET.has(item.str.toLowerCase());
    const bonus = inDict ? 0.55 * Math.min(3, coreCols.length * 0.45) : 0;
    return {
      word: item.str + punct,
      finalScore: item.logScore + bonus,
    };
  });

  scored.sort((a, b) => b.finalScore - a.finalScore);

  const best = scored[0].word;
  const second = scored.find((s) => s.word.toLowerCase() !== best.toLowerCase())?.word ?? null;

  return {
    primary: best,
    alt: second,
  };
}
