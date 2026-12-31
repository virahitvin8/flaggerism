import assert from 'node:assert/strict';
import { importDocument } from '../src/documents.js';
import { profileStyle, rewriteDocument, similarityReport } from '../src/engine.js';

// Keep fixtures and expectations fixed between implementation experiments.
const suiteVersion = 1;
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--core')) {
  console.error('Usage: node scripts/evaluate.mjs [--core]');
  process.exit(2);
}
const coreOnly = args.includes('--core');
const results = [];

async function evaluate(category, name, expected, measure) {
  let actual;
  try {
    actual = await measure();
    assert.deepEqual(actual, expected);
    results.push({ category, name, expected, actual, pass: true });
  } catch (error) {
    results.push({ category, name, expected, actual: actual ?? null, pass: false, error: error.message });
  }
}

// PDF.js may emit diagnostic messages on stdout. Keep the JSON report parseable.
console.log = (...values) => console.error(...values);

const passage = 'The trial recorded 25 plants and 3.5 kg of soil [1].';
const markdown = '# Trial\n\n' + passage + '\n';
const compact = text => text.trim().replace(/\s+/g, ' ');

async function importedText(name, input) {
  const result = await importDocument(new File([input], name));
  return { name: result.name, text: compact(result.text), failed: result.warnings.some(warning => /^Could not|^No extractable/.test(warning)) };
}

await evaluate('imports', 'UTF-8 text', { name: 'trial.txt', text: passage, failed: false },
  () => importedText('trial.txt', passage));
await evaluate('imports', 'UTF-16LE BOM text', { name: 'unicode.txt', text: 'Café — 25 plants.', failed: false },
  () => importedText('unicode.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Café — 25 plants.', 'utf16le')])));
await evaluate('imports', 'Markdown structure', { text: markdown, warnings: [] }, async () => {
  const { text, warnings } = await importDocument(new File([markdown], 'trial.md'));
  return { text, warnings };
});
await evaluate('imports', 'unsupported format reports warning', { empty: true, warned: true }, async () => {
  const { text, warnings } = await importDocument(new File(['unknown'], 'trial.bin'));
  return { empty: text === '', warned: warnings.length > 0 };
});

if (!coreOnly) {
  await evaluate('imports', 'DOCX paragraph', { name: 'trial.docx', text: passage, failed: false }, async () => {
    const { Document, Paragraph, Packer } = await import('docx');
    const data = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph(passage)] }] }));
    return importedText('trial.docx', data);
  });
  await evaluate('imports', 'PDF text layer', { name: 'trial.pdf', text: passage, failed: false }, async () => {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF();
    pdf.text(passage, 20, 20);
    return importedText('trial.pdf', pdf.output('arraybuffer'));
  });
  await evaluate('imports', 'XLSX sheet and cell order', { name: 'trial.xlsx', text: 'Trial Plants Soil kg 25 3.5', failed: false }, async () => {
    const XLSX = await import('xlsx');
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Plants', 'Soil kg'], [25, 3.5]]), 'Trial');
    return importedText('trial.xlsx', XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }));
  });
  await evaluate('imports', 'invalid DOCX reports extraction failure', { empty: true, warned: true }, async () => {
    await import('mammoth/mammoth.browser.js');
    const { text, warnings } = await importDocument(new File(['not a zip'], 'invalid.docx'));
    return { empty: text === '', warned: warnings.some(warning => /^Could not import/.test(warning)) };
  });
}

const sample = 'I may revise this draft. I may revise this draft.';
let profile;
await evaluate('style', 'known descriptive profile', {
  words: 10, sentences: 2, average: 5, vocabulary: 0.5, firstPerson: 20, hedges: 20, confidence: 'limited', repeats: 3,
}, () => {
  profile = profileStyle(sample);
  return { words: profile.wordCount, sentences: profile.sentenceCount, average: profile.averageSentenceLength,
    vocabulary: profile.vocabularyRange, firstPerson: profile.firstPersonPer100Words, hedges: profile.hedgingPer100Words,
    confidence: profile.confidence, repeats: profile.recurringPhrases.length };
});
await evaluate('style', 'empty profile finite zero values', { words: 0, average: 0, vocabulary: 0, confidence: 'limited' }, () => {
  const empty = profileStyle('');
  return { words: empty.wordCount, average: empty.averageSentenceLength, vocabulary: empty.vocabularyRange, confidence: empty.confidence };
});

const first = 'Alpha beta gamma delta epsilon';
const second = 'zeta eta theta iota kappa';
const draft = `${first} ${second}`;
const reference = (name, text) => ({ name, text });
await evaluate('similarity', 'identical normalized text', { coverage: 100, jaccard: 100, matches: 1 }, () => {
  const report = similarityReport(draft, [reference('same', draft.toUpperCase() + '!')]);
  return { coverage: report.coveragePercent, jaccard: report.references[0].jaccardPercent, matches: report.references[0].matches.length };
});
await evaluate('similarity', 'disjoint reference', { coverage: 0, jaccard: 0, matches: 0 }, () => {
  const report = similarityReport(draft, [reference('different', 'Unrelated words describe clouds and rain today.')]);
  return { coverage: report.coveragePercent, jaccard: report.references[0].jaccardPercent, matches: report.references[0].matches.length };
});
await evaluate('similarity', 'partial overlap and match location', { coverage: 50, jaccard: 16.67, matched: first, start: 0, end: first.length }, () => {
  const report = similarityReport(draft, [reference('half', first)]);
  const match = report.references[0].matches[0];
  return { coverage: report.coveragePercent, jaccard: report.references[0].jaccardPercent,
    matched: match?.text, start: match?.start, end: match?.end };
});
await evaluate('similarity', 'combined coverage without double counting', 100, () =>
  similarityReport(draft, [reference('first', first), reference('duplicate', first), reference('second', second)]).coveragePercent);
await evaluate('similarity', 'short identical passage below shingle size', 0, () =>
  similarityReport('one two three four', [reference('short', 'one two three four')]).coveragePercent);

const source = '# Results\n\nThe team  recorded 25 plants [1] and 3.5 kg of soil (Lee, 2024).\n'
  + 'We recieve teh 25 samples and record -2.5 °C [1].\n\n| Sample | count |\n| A | 25 |\n\n'
  + '```js\nconst count = 25;\n```\n\n## References\n[1] Lee (2024). Trial methods.\n';
const expectedRevision = source.replace('team  recorded', 'team recorded').replace('recieve teh', 'receive the');
const modes = ['My Style', 'Academic Clarity', 'Alternative Rephrase'];
// These span lists are independent of the engine's protection regular expression.
const citations = ['[1]', '(Lee, 2024)', '[1]', '[1]', 'Lee (2024)'];
const numerics = ['25', '3.5', '25', '-2.5', '25', '25'];
const extractCitations = text => text.match(/\[1\]|\(Lee, 2024\)|Lee \(2024\)/g) ?? [];
const extractNumerics = text => text.replace(/\[1\]|\(Lee, 2024\)|Lee \(2024\)/g, '').match(/-?\d+(?:\.\d+)?/g) ?? [];

for (const mode of modes) {
  let revision;
  await evaluate('preservation', `${mode}: offline proofreading`, { text: expectedRevision, provider: 'Local proofreading' }, async () => {
    revision = await rewriteDocument(source, { mode, profile });
    return { text: revision.text, provider: revision.provider };
  });
  await evaluate('preservation', `${mode}: citations in original order`, citations,
    () => extractCitations(revision.text));
  await evaluate('preservation', `${mode}: numeric values in original order`, numerics,
    () => extractNumerics(revision.text));
  await evaluate('preservation', `${mode}: contiguous chunk provenance`, true, () => {
    let sourceOffset = 0;
    let outputOffset = 0;
    for (const chunk of revision.chunks) {
      if (chunk.sourceOffset !== sourceOffset || chunk.outputOffset !== outputOffset ||
          source.slice(sourceOffset, sourceOffset + chunk.source.length) !== chunk.source ||
          revision.text.slice(outputOffset, outputOffset + chunk.text.length) !== chunk.text) return false;
      sourceOffset += chunk.source.length;
      outputOffset += chunk.text.length;
    }
    return sourceOffset === source.length && outputOffset === revision.text.length;
  });
}

const metrics = Object.fromEntries([...new Set(results.map(result => result.category))].map(category => {
  const cases = results.filter(result => result.category === category);
  return [category, { passed: cases.filter(result => result.pass).length, total: cases.length }];
}));
const passed = results.filter(result => result.pass).length;
const report = { suiteVersion, scope: coreOnly ? 'core' : 'full-node', metrics, passed, total: results.length,
  allPassed: passed === results.length, skipped: coreOnly ? ['DOCX', 'PDF', 'XLSX', 'invalid DOCX', 'PPTX (browser DOM required)'] : ['PPTX (browser DOM required)'], results };
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
process.exitCode = report.allPassed ? 0 : 1;
