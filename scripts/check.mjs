import assert from 'node:assert/strict';
import { importDocument } from '../src/documents.js';
import { profileStyle, similarityReport, rewriteDocument } from '../src/engine.js';

const draft = 'A student writes a clear report for class.';
const imported = await importDocument(new File([draft], 'draft.txt'));
assert.equal(imported.text, draft);
assert.equal(imported.warnings.length, 0);
assert.equal(profileStyle(draft).wordCount, 8);
assert.equal(similarityReport(draft, [{ name: 'same', text: draft }]).coveragePercent, 100);
assert.equal(similarityReport(draft, [{ name: 'unrelated', text: 'The weather is warm this morning.' }]).coveragePercent, 0);
assert.equal((await rewriteDocument('# Heading\n', { mode: 'Academic Clarity' })).text, '# Heading\n');
const unsupported = await importDocument(new File(['data'], 'draft.bin'));
assert.equal(unsupported.text, '');
assert.ok(unsupported.warnings.length);
console.log('Document import, style, similarity and structure checks passed.');
