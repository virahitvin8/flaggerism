import { generateRevision, MODEL_ID } from './local-model.js';

const PROMPT_VERSION = 2;
const PROFILE_VERSION = 1;
const SHINGLE_SIZE = 5;
const CHUNK_LIMIT = 1300;

const MODES = {
  'My Style': 'Improve clarity and flow while following the supplied writing preferences.',
  'Academic Clarity': 'Improve precision, organization within the passage, and formal academic readability.',
  'Alternative Rephrase': 'Offer an alternative phrasing with the same meaning, evidence, and level of certainty.',
};

// The older product documentation uses these names for the same revision modes.
const MODE_ALIASES = {
  'Default Humanized': 'Academic Clarity',
  'AI Rephrase': 'Alternative Rephrase',
};

function requireText(text) {
  if (typeof text !== 'string') throw new TypeError('Expected plain text.');
  return text;
}

function wordsWithOffsets(text) {
  return Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu), match => ({
    word: match[0].normalize('NFC').toLowerCase().replace(/’/g, "'"),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

/** Descriptive statistics for approved writing samples. No sample text is sent to a model. */
export function profileStyle(text) {
  requireText(text);
  const words = wordsWithOffsets(text).map(token => token.word);
  const sentences = text.split(/(?<=[.!?])\s+|\r?\n+/u)
    .map(sentence => wordsWithOffsets(sentence).length).filter(Boolean);
  const count = words.length;
  const rate = total => count ? round(total * 100 / count) : 0;
  const frequencies = new Map();
  for (let i = 0; i + 2 < count; i++) {
    const phrase = words.slice(i, i + 3).join(' ');
    frequencies.set(phrase, (frequencies.get(phrase) || 0) + 1);
  }
  const recurringPhrases = [...frequencies.entries()]
    .filter(([, frequency]) => frequency > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8).map(([phrase, occurrences]) => ({ phrase, occurrences }));
  const firstPerson = words.filter(word => /^(i|me|my|mine|myself|we|us|our|ours|ourselves)$/.test(word)).length;
  const hedges = words.filter(word => /^(may|might|could|perhaps|possibly|likely|seems|suggests|approximately)$/.test(word)).length;
  const contractions = words.filter(word => /'(?:m|re|ve|ll|d|t|s)$/.test(word)).length;
  return {
    version: PROFILE_VERSION,
    wordCount: count,
    sentenceCount: sentences.length,
    averageSentenceLength: sentences.length ? round(count / sentences.length) : 0,
    vocabularyRange: count ? round(new Set(words).size / count) : 0,
    punctuationPer100Words: Object.fromEntries(
      [',', ';', ':', '!', '?', '—', '(', ')'].map(mark => [mark, rate(text.split(mark).length - 1)]),
    ),
    firstPersonPer100Words: rate(firstPerson),
    hedgingPer100Words: rate(hedges),
    contractionsPer100Words: rate(contractions),
    recurringPhrases,
    confidence: count >= 500 ? 'higher' : count >= 100 ? 'moderate' : 'limited',
    method: 'Descriptive word and punctuation counts; sample-size confidence is heuristic. Contractions are a rough formality indicator.',
  };
}

function shingles(tokens) {
  return Array.from({ length: Math.max(0, tokens.length - SHINGLE_SIZE + 1) }, (_, index) =>
    tokens.slice(index, index + SHINGLE_SIZE).map(token => token.word).join(' '));
}

function coveragePercent(coverage) {
  return coverage.length ? round(100 * coverage.reduce((sum, value) => sum + value, 0) / coverage.length) : 0;
}

/** Compare only the supplied references using exact normalized five-word sequences. */
export function similarityReport(text, references) {
  requireText(text);
  if (!Array.isArray(references)) throw new TypeError('Expected an array of reference texts.');
  const draftTokens = wordsWithOffsets(text);
  const draftShingles = shingles(draftTokens);
  const uniqueDraft = new Set(draftShingles);
  const combinedCoverage = new Uint8Array(draftTokens.length);
  const results = references.map(reference => {
    if (!reference || typeof reference.name !== 'string') throw new TypeError('Each reference needs a name and text.');
    const referenceTokens = wordsWithOffsets(requireText(reference.text));
    const referenceShingles = shingles(referenceTokens);
    const positions = new Map();
    referenceShingles.forEach((shingle, index) => {
      if (!positions.has(shingle)) positions.set(shingle, index);
    });
    const coverage = new Uint8Array(draftTokens.length);
    const shared = new Set();
    const matches = [];
    // Each match is a literal sequence of shared words in both documents. Extend
    // adjacent matches when they also occur adjacently in the reference.
    for (let i = 0; i < draftShingles.length; i++) {
      const shingle = draftShingles[i];
      if (!positions.has(shingle)) continue;
      shared.add(shingle);
      coverage.fill(1, i, i + SHINGLE_SIZE);
      const previous = matches[matches.length - 1];
      if (previous && i === previous.draftEnd - SHINGLE_SIZE + 1 &&
          referenceShingles[previous.referenceEnd - SHINGLE_SIZE + 1] === shingle) {
        previous.draftEnd++;
        previous.referenceEnd++;
      } else {
        const position = positions.get(shingle);
        matches.push({ draftStart: i, draftEnd: i + SHINGLE_SIZE, referenceStart: position, referenceEnd: position + SHINGLE_SIZE });
      }
    }
    coverage.forEach((value, index) => { if (value) combinedCoverage[index] = 1; });
    const union = uniqueDraft.size + positions.size - shared.size;
    return {
      name: reference.name,
      wordCount: referenceTokens.length,
      coveragePercent: coveragePercent(coverage),
      jaccardPercent: union ? round(100 * shared.size / union) : 0,
      sharedShingleCount: shared.size,
      matches: matches.map(match => {
        const start = draftTokens[match.draftStart].start;
        const end = draftTokens[match.draftEnd - 1].end;
        const referenceStart = referenceTokens[match.referenceStart].start;
        const referenceEnd = referenceTokens[match.referenceEnd - 1].end;
        return { start, end, text: text.slice(start, end), referenceStart, referenceEnd,
          referenceText: reference.text.slice(referenceStart, referenceEnd) };
      }),
    };
  });
  return {
    method: 'Exact five-word shingles; case, punctuation and whitespace normalized. Coverage is the proportion of draft words in matching sequences. Jaccard is shared unique shingles divided by their union.',
    shingleSize: SHINGLE_SIZE,
    wordCount: draftTokens.length,
    coveragePercent: coveragePercent(combinedCoverage),
    references: results,
    limitations: 'Only supplied reference texts are compared. Passages shorter than five words, paraphrases, and meaning-level similarity are outside this method. Matches include legitimate quotations and common wording; human review is required.',
  };
}

// Match code, links, common citation forms and numeric expressions before the
// model sees the passage. Values are restored verbatim from the original text.
const PROTECTED = /`+[^`\r\n]+`+|!?\[[^\]\r\n]+\]\([^\r\n)]*\)|\[[^\]\r\n]+\]|\([^()\r\n]*\p{N}[^()\r\n]*\)|\b\p{Lu}[\p{L}\p{M}'’.-]*(?:\s+(?:and|&|et al\.|\p{Lu}[\p{L}\p{M}'’.-]*))*\s*\((?:\d{4}[a-z]?)(?:[^()\r\n]*)\)|https?:\/\/[^\s<>]+|\b(?:doi:\s*)?10\.\d{4,9}\/[^\s<>]+|[+−–-]?(?:[$€£¥₹]\s*)?\p{N}+(?:[.,:/–−-]\p{N}+)*(?:[eE][+−-]?\p{N}+)?(?:\s?[%‰]|\s?(?:°[CF]|kg|mg|g|km|cm|mm|mL|ml|L|ms|s|Hz|kHz|MHz|GB|MB|USD|EUR)\b)?/gu;

function splitLine(line) {
  const parts = [];
  let start = 0;
  // A cut can never occur inside a protected span.
  const protectedRanges = [...line.matchAll(PROTECTED)].map(match => [match.index, match.index + match[0].length]);
  while (line.length - start > CHUNK_LIMIT) {
    const end = start + CHUNK_LIMIT;
    const candidates = [...line.slice(start, end).matchAll(/\s+/g)].filter(match => {
      const from = start + match.index;
      const to = from + match[0].length;
      return from > start && !protectedRanges.some(([a, b]) => a < to && b > from);
    });
    const boundary = candidates.reverse().find(match => /[.!?]/.test(line[start + match.index - 1])) || candidates[0];
    if (!boundary) break;
    const cut = start + boundary.index;
    parts.push({ source: line.slice(start, cut), rewrite: true }, { source: boundary[0], rewrite: false });
    start = cut + boundary[0].length;
  }
  parts.push({ source: line.slice(start), rewrite: true });
  return parts;
}

function documentParts(text) {
  const parts = [];
  let fence = null;
  let bibliography = false;
  let previousLine = null;
  for (const line of text.split(/(\r\n|\r|\n)/)) {
    if (/^(?:\r\n|\r|\n)$/.test(line)) {
      parts.push({ source: line, rewrite: false });
      continue;
    }
    const trimmed = line.trim();
    const marker = trimmed.match(/^(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = marker[0];
      else if (marker[0][0] === fence[0] && marker[0].length >= fence.length && /^(`+|~+)$/.test(trimmed)) fence = null;
      parts.push({ source: line, rewrite: false });
      previousLine = null;
      continue;
    }
    if (/^(?:#{1,6}\s+)?(?:references|bibliography|works cited)\s*:?\s*#*$/i.test(trimmed)) bibliography = true;
    const underline = /^(?:=+|-{2,})$/.test(trimmed);
    if (underline && previousLine) previousLine.forEach(part => { part.rewrite = false; });
    const structural = !trimmed || fence || bibliography || underline ||
      /^(?:#{1,6}\s|\s*\||\s*>|\s*<|\s*\[.+\]:|\s*(?:[-*+]\s|\d+[.)]\s))/.test(line) ||
      /^(?: {4}|\t)/.test(line) || line.includes('\t') || /^\s*(?:\*\s*){3,}$/.test(line);
    const start = parts.length;
    if (structural) parts.push({ source: line, rewrite: false });
    else {
      const leading = line.match(/^\s*/)[0];
      const trailing = line.match(/\s*$/)[0];
      if (leading) parts.push({ source: leading, rewrite: false });
      parts.push(...splitLine(line.slice(leading.length, line.length - trailing.length)));
      if (trailing) parts.push({ source: trailing, rewrite: false });
    }
    previousLine = parts.slice(start);
  }
  return parts;
}

function maskProtected(source) {
  let prefix = '⟦PROTECTED_';
  while (source.includes(prefix)) prefix = `_${prefix}`;
  const spans = [];
  const masked = source.replace(PROTECTED, value => {
    const token = `${prefix}${spans.length}⟧`;
    spans.push({ token, value });
    return token;
  });
  return { masked, spans, prefix };
}

function restoreProtected(candidate, protection) {
  let lastEnd = 0;
  let unmasked = candidate;
  for (const { token } of protection.spans) {
    const index = candidate.indexOf(token, lastEnd);
    if (index < 0 || candidate.indexOf(token) !== index || candidate.indexOf(token, index + token.length) >= 0) return null;
    lastEnd = index + token.length;
    unmasked = unmasked.replace(token, '');
  }
  // Reject additions that look like new citations, links, or numeric values.
  if (unmasked.includes(protection.prefix) || [...unmasked.matchAll(PROTECTED)].length) return null;
  return protection.spans.reduce((result, { token, value }) => result.replace(token, () => value), candidate);
}

function styleInstructions(profile) {
  if (!profile || !profile.wordCount) return 'Use clear, natural prose appropriate to the draft.';
  const length = profile.averageSentenceLength < 15 ? 'Prefer concise sentences.'
    : profile.averageSentenceLength > 24 ? 'Use connected sentences when appropriate.' : 'Prefer moderate sentence length.';
  const contractions = profile.contractionsPer100Words < 2 ? 'Use formal, uncontracted wording.' : 'Keep phrasing natural and professional.';
  return `${length} ${contractions} Keep the original point of view and level of certainty.`;
}

function proofread(source) {
  const protection = maskProtected(source);
  const edited = protection.masked
    .replace(/ +([,;!?])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .replace(/\bteh\b/g, 'the')
    .replace(/\brecieve\b/g, 'receive')
    .replace(/\bseperate\b/g, 'separate')
    .replace(/\boccured\b/g, 'occurred');
  return restoreProtected(edited, protection) ?? source;
}

function faithfulCandidate(source, candidate) {
  const original = wordsWithOffsets(source).map(token => token.word);
  const edited = wordsWithOffsets(candidate).map(token => token.word);
  if (!original.length || !edited.length) return false;
  const ratio = edited.length / original.length;
  const originalSet = new Set(original);
  const editedSet = new Set(edited);
  const coverage = original.filter(word => editedSet.has(word)).length / original.length;
  const grounding = edited.filter(word => originalSet.has(word)).length / edited.length;
  return ratio >= 0.72 && ratio <= 1.28 && coverage >= 0.68 && grounding >= 0.68;
}

async function revisePassage(source, { mode, profile, signal, onProgress }) {
  const system = [
    `Rewrite this text in clear English. ${MODES[mode]}`,
    'Preserve its meaning, all citations and numerical values. Return only the edited text.',
    mode === 'My Style' ? styleInstructions(profile) : '',
  ].filter(Boolean).join('\n');
  const generated = await generateRevision(system, source, { signal, onProgress });
  // Some small instruction models introduce their answer with a short label.
  // Remove only an explicit revision marker and validate the remaining text.
  const marker = /(?:here(?:'s| is) (?:a |the )?(?:revised|edited|corrected) (?:version|passage|text)|(?:revised|edited|corrected) (?:version|passage|text)):\s*/i;
  const match = generated.match(marker);
  const candidate = (match && match.index < 220 ? generated.slice(match.index + match[0].length) : generated).trim();
  if (!candidate || /[\r\n]/.test(candidate)) return null;
  const protectedSpans = text => [...text.matchAll(PROTECTED)].map(match => match[0]);
  if (JSON.stringify(protectedSpans(source)) !== JSON.stringify(protectedSpans(candidate))) return null;
  return faithfulCandidate(source, candidate) ? candidate : null;
}

/** Returns plain-text output (result.text), block provenance, and protection warnings.
 * onProgress receives { completed, total, percent, status }. Abort rejects the job.
 */
export async function rewriteDocument(text, { mode = 'Academic Clarity', profile, onProgress, signal } = {}) {
  requireText(text);
  mode = Object.hasOwn(MODE_ALIASES, mode) ? MODE_ALIASES[mode] : mode;
  if (!Object.hasOwn(MODES, mode)) throw new RangeError(`Unknown revision mode: ${mode}`);
  signal?.throwIfAborted();
  const parts = documentParts(text);
  const total = parts.filter(part => part.rewrite).length;
  const chunks = [];
  const warnings = [];
  let completed = 0;
  let sourceOffset = 0;
  let outputOffset = 0;
  const report = status => onProgress?.({ completed, total, percent: total ? round(100 * completed / total) : 100, status });
  report('running');
  let modelAvailable = true;
  let usedModel = false;
  for (const part of parts) {
    signal?.throwIfAborted();
    let revised = part.source;
    let status = 'preserved';
    if (part.rewrite) {
      let candidate = null;
      if (modelAvailable) {
        try {
          candidate = await revisePassage(part.source, { mode, profile, signal, onProgress });
          if (candidate !== null) usedModel = true;
        } catch (error) {
          signal?.throwIfAborted();
          modelAvailable = false;
          warnings.push({ chunk: chunks.length, sourceOffset, message: `Local AI unavailable. Limited proofreading was used instead. ${error.message || error}` });
        }
      }
      signal?.throwIfAborted();
      if (candidate === null) {
        revised = proofread(part.source);
        status = revised === part.source ? 'preserved' : 'proofread';
        if (modelAvailable) warnings.push({ chunk: chunks.length, sourceOffset, message: 'AI revision was rejected by preservation checks. Only conservative proofreading was applied.' });
      } else {
        revised = candidate;
        status = 'revised';
      }
      completed++;
    }
    chunks.push({ source: part.source, text: revised, sourceOffset, outputOffset, status });
    sourceOffset += part.source.length;
    outputOffset += revised.length;
    if (part.rewrite) report('running');
  }
  signal?.throwIfAborted();
  report('complete');
  return {
    text: chunks.map(chunk => chunk.text).join(''),
    mode,
    model: usedModel ? MODEL_ID : 'Local proofreading',
    provider: usedModel ? 'Transformers.js (local)' : 'Local proofreading',
    promptVersion: PROMPT_VERSION,
    profileVersion: mode === 'My Style' ? profile?.version ?? null : null,
    timestamp: new Date().toISOString(),
    chunks,
    warnings,
  };
}
