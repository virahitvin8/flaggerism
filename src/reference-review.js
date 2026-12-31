const stopWords = new Set(`
  a an and are as at be been being but by can could did do does for from had has have
  he her here him his how i if in into is it its may me might my no nor not of on one
  or our ours out over per she should so some such than that the their them then there
  these they this those through to too under up us was we were what when where which
  who will with within would you your also using used very about between each more
  most other same only both all any further during before after however therefore
`.trim().split(/\s+/));

const wordPattern = /[\p{L}\p{M}\p{N}]+/gu;
const chunkSize = 100;
const chunkOverlap = 20;
const matchesPerPassage = 3;

function paragraphs(text) {
  const blocks = text.trim().split(/\r?\n[ \t]*(?:\r?\n[ \t]*)+|\r(?!\n)[ \t]*\r(?!\n)/);
  // Plain-text imports sometimes separate paragraphs with a single line break.
  const parts = blocks.length === 1 ? blocks[0].split(/\r\n|\r|\n/) : blocks;
  return parts.map(part => part.trim()).filter(Boolean);
}

function terms(text) {
  const normalized = text.normalize('NFKC').toLowerCase();
  return Array.from(normalized.matchAll(wordPattern), match => match[0])
    .filter(word => /\p{L}/u.test(word) && !stopWords.has(word));
}

function frequencies(words) {
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  return counts;
}

function excerpts(text) {
  const result = [];
  for (const paragraph of paragraphs(text)) {
    const words = Array.from(paragraph.matchAll(wordPattern));
    for (let start = 0; start < words.length; start += chunkSize - chunkOverlap) {
      const end = Math.min(start + chunkSize, words.length);
      const from = start === 0 ? 0 : words[start].index;
      const to = end === words.length ? paragraph.length : words[end].index;
      result.push(paragraph.slice(from, to).trim());
      if (end === words.length) break;
    }
  }
  return result;
}

function buildIndex(references) {
  const chunks = [];
  const postings = new Map();
  let totalLength = 0;
  for (const [referenceId, { name, text }] of references.entries()) {
    for (const excerpt of excerpts(text)) {
      const words = terms(excerpt);
      if (!words.length) continue;
      const id = chunks.length;
      chunks.push({ referenceId, source: name, excerpt, length: words.length });
      totalLength += words.length;
      for (const [term, count] of frequencies(words)) {
        if (!postings.has(term)) postings.set(term, []);
        postings.get(term).push({ id, count });
      }
    }
  }
  return { chunks, postings, averageLength: chunks.length ? totalLength / chunks.length : 0 };
}

function rankPassage(passage, index) {
  const query = new Set(terms(passage));
  const { chunks, postings, averageLength } = index;
  const candidates = new Map();
  const k1 = 1.2;
  const b = 0.75;

  for (const term of query) {
    const entries = postings.get(term);
    if (!entries) continue;
    const idf = Math.log(1 + (chunks.length - entries.length + 0.5) / (entries.length + 0.5));
    for (const { id, count } of entries) {
      const lengthPenalty = k1 * (1 - b + b * chunks[id].length / averageLength);
      const weight = idf * count * (k1 + 1) / (count + lengthPenalty);
      const candidate = candidates.get(id) || { id, score: 0, shared: 0 };
      candidate.score += weight;
      candidate.shared++;
      candidates.set(id, candidate);
    }
  }

  // Require two distinct shared terms for a multi-term query. Single-word
  // passages can only supply one term and have correspondingly weak evidence.
  const minimumOverlap = Math.min(2, query.size);
  const ranked = [...candidates.values()]
    .filter(candidate => candidate.shared >= minimumOverlap)
    .sort((a, b) => b.score - a.score || b.shared - a.shared || a.id - b.id);
  const selected = [];
  const seenSources = new Set();
  for (const { id, score } of ranked) {
    const { referenceId, source, excerpt } = chunks[id];
    // Show the strongest excerpt per source to avoid repeating overlapping chunks.
    if (seenSources.has(referenceId)) continue;
    seenSources.add(referenceId);
    selected.push({ passage, source, excerpt, score: Number(score.toFixed(4)) });
    if (selected.length === matchesPerPassage) break;
  }
  return selected;
}

function cleanIdentifier(value) {
  let cleaned = value.replace(/[.,;:!?]+$/u, '');
  // Keep balanced parentheses (for example, inside a DOI or a Wikipedia URL).
  for (const [open, close] of [['(', ')'], ['[', ']'], ['{', '}']]) {
    const balance = () => cleaned.split(close).length - cleaned.split(open).length;
    while (cleaned.endsWith(close) && balance() > 0) {
      cleaned = cleaned.slice(0, -1).replace(/[.,;:!?]+$/u, '');
    }
  }
  return cleaned;
}

function citationKey(type, value) {
  if (type === 'doi') return value.toLowerCase();
  if (type === 'numeric') return value.replace(/\s+/g, '').replace(/[–—]/g, '-');
  try {
    const url = new URL(/^www\./i.test(value) ? `https://${value}` : value);
    return url.href;
  } catch {
    return value;
  }
}

function extractCitations(text) {
  const found = [];
  const patterns = [
    ['doi', /\b10\.\d{4,9}\/[^\s<>"'`“”‘’]+/giu],
    ['url', /\b(?:https?:\/\/|www\.)[^\s<>"'`“”‘’]+/giu],
    ['numeric', /\[\s*\d+(?:\s*[-–—]\s*\d+)?(?:\s*[,;]\s*\d+(?:\s*[-–—]\s*\d+)?)*\s*\]/gu],
  ];
  for (const [type, pattern] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const value = type === 'numeric' ? match[0] : cleanIdentifier(match[0]);
      found.push({ type, value, offset: match.index });
    }
  }
  found.sort((a, b) => a.offset - b.offset);
  const seen = new Set();
  return found.filter(({ type, value }) => {
    const key = `${type}:${citationKey(type, value)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(({ type, value }) => ({ type, value }));
}

function auditNumberedBibliography(text, notes) {
  const heading = /^(?:#{1,6}[ \t]+)?(?:references|bibliography|works cited)[ \t]*:?[ \t]*#*[ \t]*$/im.exec(text);
  if (!heading) return;
  const bibliography = text.slice(heading.index + heading[0].length);
  const labels = new Set(Array.from(bibliography.matchAll(/^[ \t]*(?:\[(\d+)\]|(\d+)[.)])(?=[ \t]|$)/gm),
    match => Number(match[1] || match[2])).filter(Number.isSafeInteger));
  if (!labels.size) return;

  const bodyCitations = extractCitations(text.slice(0, heading.index))
    .filter(citation => citation.type === 'numeric');
  for (const { value } of bodyCitations) {
    const ranges = value.slice(1, -1).split(/[,;]/).map(part => part.trim().split(/[-–—]/).map(Number));
    const incomplete = ranges.some(([start, end = start]) => {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return true;
      const present = [...labels].filter(label => label >= start && label <= end).length;
      return present !== end - start + 1;
    });
    if (incomplete) notes.push(`Review ${value}: one or more numbers do not correspond to explicit labels detected in the draft bibliography. Check the original numbering and layout.`);
  }
}

function auditCitations(text, references, notes) {
  const citations = extractCitations(text);
  const identifiers = new Set();
  for (const reference of references) {
    for (const { type, value } of extractCitations(reference.text)) {
      if (type !== 'numeric') identifiers.add(`${type}:${citationKey(type, value)}`);
    }
  }

  for (const { type, value } of citations) {
    if (type === 'numeric') continue;
    const key = `${type}:${citationKey(type, value)}`;
    if (identifiers.has(key)) continue;
    // A DOI resolver link and a bare DOI can identify the same work.
    const resolverDoi = type === 'url' && value.match(/^https?:\/\/(?:dx\.)?doi\.org\/(10\.\d{4,9}\/.+)$/i);
    if (resolverDoi && identifiers.has(`doi:${citationKey('doi', resolverDoi[1])}`)) continue;
    if (references.length) notes.push(`Review ${type.toUpperCase()} ${value}: identifier was not located in the supplied reference text.`);
  }

  if (citations.some(citation => citation.type === 'numeric')) {
    notes.push('Numeric bracket markers are possible citations. Check their numbering against the actual bibliography; uploaded file order does not establish citation numbering.');
    auditNumberedBibliography(text, notes);
  }
  if (!citations.length) notes.push('No DOI, web URL, or numeric bracket marker was recognized; other citation styles may be present.');
  notes.push('Identifier checks use supplied text only. Presence or absence cannot establish citation validity, link availability, or whether a source supports a claim.');
  return citations;
}

/** Retrieve lexical evidence and audit citation markers entirely on-device. */
export function reviewReferences(text, references = []) {
  if (typeof text !== 'string') throw new TypeError('Expected plain text.');
  if (!Array.isArray(references) || references.some(reference =>
    !reference || typeof reference.name !== 'string' || typeof reference.text !== 'string')) {
    throw new TypeError('Expected an array of references with name and text.');
  }

  const notes = [
    'Ranked by BM25 term overlap with common words and standalone numbers omitted (k1=1.2, b=0.75). Reference excerpts use up to 100 words with 20-word overlap. Multi-term queries require two shared terms. Up to three source excerpts per paragraph; higher scores indicate stronger lexical overlap within that query.',
    'Evidence excerpts come from supplied references only. Retrieval suggests material to inspect and cannot determine semantic support, factual accuracy, or citation completeness.',
  ];
  const index = buildIndex(references);
  const passages = paragraphs(text);
  const matches = [];
  let unmatched = 0;
  for (const passage of passages) {
    const ranked = rankPassage(passage, index);
    if (!ranked.length) unmatched++;
    matches.push(...ranked);
  }
  if (!references.length) notes.push('No reference texts were supplied; citation audit is limited to detecting markers.');
  else if (!index.chunks.length) notes.push('The supplied references contain no searchable terms.');
  if (unmatched && index.chunks.length) notes.push(`${unmatched} of ${passages.length} passages had no qualifying lexical match in the supplied references.`);
  const citations = auditCitations(text, references, notes);
  return { matches, citations, notes };
}
