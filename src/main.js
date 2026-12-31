import './styles.css';
import { importDocument } from './documents.js';
import { profileStyle, similarityReport, rewriteDocument } from './engine.js';
import { interviewQuestion, startDictation } from './interview.js';
import { createExport, shareNativeExport } from './exports.js';
import { reviewReferences } from './reference-review.js';
import { lookupDoi } from './citation-lookup.js';

const storageKey = 'flaggerism.workspace.v1';
const modes = [
  ['My Style', 'Match your writing profile'],
  ['Academic Clarity', 'Formal, readable, and well structured'],
  ['Alternative Rephrase', 'Explore a different way to express your ideas'],
];
const questionCount = 3;
const accepted = '.docx,.pdf,.txt,.md,.pptx,.xlsx';
const defaults = {
  name: '', original: '', output: '', resultMode: '', resultModel: '', resultWarnings: [],
  mode: 'My Style', sample: '', profile: null, answers: [], answerDraft: '', draft: '', exportFormat: 'txt', refs: [], warnings: [],
};
let storageAvailable = true;

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && typeof saved === 'object') {
      const restored = { ...defaults };
      for (const key of ['name', 'original', 'output', 'resultMode', 'resultModel', 'sample', 'answerDraft', 'draft']) {
        if (typeof saved[key] === 'string') restored[key] = saved[key];
      }
      if (typeof saved.draft !== 'string') restored.draft = restored.original;
      if (['txt', 'docx', 'pdf'].includes(saved.exportFormat)) restored.exportFormat = saved.exportFormat;
      if (modes.some(([mode]) => mode === saved.mode)) restored.mode = saved.mode;
      if (saved.profile && typeof saved.profile === 'object' && saved.profile.wordCount > 0) restored.profile = saved.profile;
      if (Array.isArray(saved.answers)) restored.answers = saved.answers.filter(answer => typeof answer === 'string' && answer.trim()).slice(0, restored.profile ? questionCount : questionCount - 1);
      if (Array.isArray(saved.refs)) restored.refs = saved.refs.filter(ref =>
        ref && typeof ref.name === 'string' && typeof ref.text === 'string');
      if (Array.isArray(saved.resultWarnings)) restored.resultWarnings = saved.resultWarnings.map(String);
      if (Array.isArray(saved.warnings)) restored.warnings = saved.warnings.map(String);
      return restored;
    }
  } catch {
    storageAvailable = false;
  }
  return { ...defaults };
}

const state = restore();
let job = null;
let importing = false;
let pendingSave;
let originalRevision = 0;
let recording = null;
let dictationSession = null;
let exporting = false;

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="app-shell">
    <header class="site-header">
      <div class="header-inner">
        <a class="brand" href="#workspace"><img src="./icon.svg" alt="" width="36" height="36"><span>flaggerism</span></a>
        <div class="header-status"><span class="local-pill">Local workspace</span><small id="save-status" role="status"></small></div>
      </div>
    </header>
    <main class="main" id="workspace">
      <header class="topbar">
        <div><p class="eyebrow">YOUR WORKSPACE</p><h1>Make your ideas sound like you.</h1></div>
        <button class="help" id="help" type="button" aria-expanded="false" aria-controls="guide">? <span>Quick guide</span></button>
      </header>
      <section class="guide card" id="guide" hidden>
        <h2>Quick guide</h2><p>Import a document or paste your draft. Choose a direction. For My Style, answer the guided questions in your own words to build a profile, then process and review the result. Add references to compare text overlap before and after editing. Export the revised text when ready.</p>
      </section>
      <div class="hero-grid">
        <section class="upload-card card" aria-labelledby="document-heading">
          <div class="card-heading"><div><p class="eyebrow">STEP 1</p><h2 id="document-heading">Bring in a document</h2></div></div>
          <label class="dropzone" id="dropzone">
            <input id="file-input" type="file" accept="${accepted}" />
            <span class="upload-icon" aria-hidden="true">↑</span><strong id="file-name">Drop a file here</strong>
            <small>Choose a document to extract its text</small><span class="browse">Browse files</span>
          </label>
          <ul id="import-warnings" class="warnings" hidden></ul>
          <div class="or"><span></span>or paste text<span></span></div>
          <label class="field-label" for="paste-text">Your draft</label>
          <textarea id="paste-text" rows="6" placeholder="Paste or type your draft here…"></textarea>
          <div class="section-actions paste-actions"><span id="paste-count" class="hint"></span><button class="primary" id="paste" type="button">Use pasted text</button></div>
          <p class="hint" id="draft-hint"></p><p class="status" id="import-status" role="status"></p>
        </section>
        <section class="style-card card" aria-labelledby="direction-heading">
          <div class="card-heading"><div><p class="eyebrow">STEP 2</p><h2 id="direction-heading">Choose a direction</h2></div></div>
          <fieldset class="mode-list"><legend class="sr-only">Rewrite mode</legend>
            ${modes.map(([name, description], index) => `<label class="mode"><input type="radio" name="mode" value="${name}" id="mode-${index}"><span><strong>${name}</strong><small>${description}</small></span></label>`).join('')}
          </fieldset>
          <section class="inline-profile" id="style-profile" aria-labelledby="profile-heading">
            <div class="profile-heading"><h3 id="profile-heading">My Style profile</h3><span id="profile-status" class="local-pill"></span></div>
            <p id="mode-hint" class="hint"></p>
            <div id="interview">
              <div class="progress-row"><span id="interview-progress-label"></span><progress id="interview-progress" max="${questionCount}" value="0" aria-label="Style interview progress"></progress></div>
              <label id="question" class="question" for="answer"></label>
              <textarea id="answer" rows="4" placeholder="Answer naturally, in your own words…"></textarea>
              <p class="hint dictation-hint">English dictation runs on this device. First use may download the speech model. Review the transcript before continuing.</p>
              <div class="section-actions interview-actions">
                <button class="ghost" id="mic" type="button" aria-pressed="false"><span class="mic-icon" aria-hidden="true"></span><span id="mic-label">Dictate</span></button>
                <button class="ghost" id="cancel-mic" type="button" hidden>Cancel mic</button>
                <button class="primary" id="next-answer" type="button">Next question →</button>
              </div>
            </div>
            <div id="profile-ready" hidden>
              <p class="hint">Your writing profile is ready to use.</p>
              <details><summary>View profile</summary><div id="profile-details"></div></details>
              <button class="ghost" id="clear-profile" type="button">Start a new interview</button>
            </div>
            <p id="mic-status" class="status" role="status"></p>
            <p id="profile-message" class="status" role="status"></p>
          </section>
        </section>
      </div>
      <section class="workspace card" aria-labelledby="compare-heading">
        <div class="workspace-head"><div><p class="eyebrow">STEP 3 · WORKSPACE</p><h2 id="compare-heading">Compare your result</h2></div>
          <div class="head-actions"><a href="#exports" class="ghost">Export ↓</a></div>
        </div>
        <p class="hint compare-note">Compare the extracted or pasted source with the revised text. This view displays plain text without the original document layout.</p>
        <div class="compare">
          <div class="pane"><div class="pane-head"><label for="original"><strong>Original text</strong></label><span id="original-count"></span></div>
            <textarea id="original" readonly placeholder="The imported or pasted draft will appear here."></textarea>
          </div><div class="divider"></div>
          <div class="pane result"><div class="pane-head"><label for="output"><strong id="result-heading">Revised text</strong></label><span id="output-count"></span></div>
            <textarea id="output" readonly placeholder="Your revised text will appear here after processing."></textarea>
          </div>
        </div>
        <div class="workspace-foot">
          <div class="engine-info"><span class="engine-dot" aria-hidden="true"></span><div><strong>Local AI · Automatic</strong><small>First use downloads model files. No separate app or API key required.</small></div></div>
          <div class="head-actions"><button class="ghost" id="cancel" type="button" hidden>Cancel</button><button class="primary" id="process" type="button">Process document →</button></div>
        </div>
        <p id="status" class="status" role="status" aria-live="polite"></p><ul id="result-warnings" class="warnings" hidden></ul>
      </section>
      <section class="card detail-card" id="similarity" aria-labelledby="similarity-heading">
        <div class="card-heading"><div><p class="eyebrow">REFERENCE COMPARISON</p><h2 id="similarity-heading">Similarity report</h2></div></div>
        <p class="hint">Compare text overlap against the references you supply. Estimates measure overlap with supplied references only. They cannot predict plagiarism or AI-detector scores, determine authorship, or guarantee detector outcomes.</p>
        <label class="reference-upload ghost">＋ Add reference files<input type="file" id="reference-input" multiple accept="${accepted}"></label>
        <p class="status" id="reference-status" role="status"></p><ul class="reference-list" id="reference-list"></ul>
        <div class="report-grid">
          <div class="report"><h3>Before · Original</h3><div id="before-report"></div></div>
          <div class="report"><h3>After · Revised</h3><div id="after-report"></div></div>
        </div>
        <button class="ghost" id="refresh-report" type="button">Refresh reports</button>
        <details class="reference-review"><summary>Source evidence and citation review</summary><p class="hint">Explore related passages in your uploaded sources and check citation markers. Review each match before drawing conclusions.</p><div id="reference-review"></div></details>
      </section>
      <section class="card detail-card" id="exports" aria-labelledby="exports-heading">
        <div class="card-heading"><div><p class="eyebrow">DOWNLOAD</p><h2 id="exports-heading">Clean document export</h2></div></div>
        <p class="hint">Download the extracted or revised text as a clean document in your preferred format. Exports use new document formatting.</p>
        <div class="export-controls">
          <div class="export-format"><label class="field-label" for="export-format">File format</label>
            <select id="export-format"><option value="txt">TXT · Plain text</option><option value="docx">DOCX · Word document</option><option value="pdf">PDF · Portable document</option></select>
          </div>
          <div class="section-actions"><button class="ghost" id="export-original" type="button">Download original</button><button class="primary" id="export-output" type="button">Download revised</button></div>
        </div>
        <p class="status" id="export-status" role="status"></p>
      </section>
      <p class="fineprint">Review all changes for accuracy, meaning, and proper citation. Flaggerism provides writing assistance and reference-based similarity estimates.</p>
    </main>
  </div>`;

const $ = id => document.getElementById(id);
const controls = {
  original: $('original'), output: $('output'), paste: $('paste-text'), answer: $('answer'),
  process: $('process'), cancel: $('cancel'), file: $('file-input'), refs: $('reference-input'),
};

function save() {
  clearTimeout(pendingSave);
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
  $('save-status').textContent = storageAvailable ? 'Saved in browser' : 'Browser storage unavailable';
}

function scheduleSave() {
  clearTimeout(pendingSave);
  $('save-status').textContent = 'Saving…';
  pendingSave = setTimeout(save, 300);
}
window.addEventListener('pagehide', save);

function words(text) {
  const count = text.trim() ? text.trim().split(/\s+/u).length : 0;
  return `${count} ${count === 1 ? 'word' : 'words'}`;
}

function status(id, message, error = false) {
  const node = $(id);
  node.textContent = message;
  node.classList.toggle('error', error);
}

function sync() {
  $('file-name').textContent = state.name || 'Drop a file here';
  $('original-count').textContent = words(state.original);
  $('output-count').textContent = words(state.output);
  $('result-heading').textContent = state.resultMode ? `Revised · ${state.resultMode}` : 'Revised text';
  const warningList = $('result-warnings');
  warningList.replaceChildren();
  for (const warning of state.resultWarnings) {
    const item = document.createElement('li');
    item.textContent = warning;
    warningList.append(item);
  }
  warningList.hidden = !warningList.children.length;
  controls.process.disabled = Boolean(job || importing || state.draft !== state.original || !state.original.trim() || (state.mode === 'My Style' && !state.profile));
  controls.process.textContent = job ? 'Processing…' : 'Process document →';
  controls.cancel.hidden = !job;
  controls.cancel.disabled = Boolean(job?.signal.aborted);
  controls.file.disabled = importing || Boolean(job);
  controls.paste.disabled = Boolean(job || importing);
  $('paste').disabled = Boolean(job || importing || !state.draft.trim() || state.draft === state.original);
  $('paste-count').textContent = words(state.draft);
  $('draft-hint').textContent = state.draft !== state.original ? 'Use pasted text to apply your edits to the comparison.' : '';
  syncExports();
  syncInterview();
  document.querySelectorAll('input[name="mode"]').forEach(input => {
    input.checked = input.value === state.mode;
    input.disabled = Boolean(job);
    input.closest('.mode').classList.toggle('selected', input.checked);
  });
}

function showWarnings() {
  const list = $('import-warnings');
  list.replaceChildren();
  for (const warning of state.warnings) {
    const li = document.createElement('li');
    li.textContent = warning;
    list.append(li);
  }
  list.hidden = !list.children.length;
}

function invalidateOutput() {
  state.output = '';
  state.resultMode = '';
  state.resultModel = '';
  state.resultWarnings = [];
  controls.output.value = '';
  status('export-status', '');
  status('status', 'Original updated. Process the document to create a revised version.');
}

function setOriginal(text, name, warnings = []) {
  originalRevision++;
  cancelDictation();
  if (!state.profile && text !== state.original) {
    state.answers = [];
    state.answerDraft = '';
    controls.answer.value = '';
    status('profile-message', '');
  }
  state.original = text;
  state.draft = text;
  controls.paste.value = text;
  state.name = name;
  state.warnings = warnings;
  controls.original.value = text;
  invalidateOutput();
  showWarnings();
  renderProfile();
  sync();
  save();
  refreshReports();
}

async function importOriginal(file) {
  if (!file || importing || job) return;
  importing = true;
  cancelDictation();
  sync();
  status('import-status', `Importing ${file.name}…`);
  try {
    const result = await importDocument(file);
    if (typeof result.text !== 'string' || !result.text.trim()) throw new Error((result.warnings || []).join(' ') || 'No readable text was extracted.');
    setOriginal(result.text, result.name || file.name, (result.warnings || []).map(String));
    status('import-status', `Imported ${state.name}. Review the extracted text in the comparison below.`);
  } catch (error) {
    status('import-status', `Import failed: ${error.message || error}`, true);
  } finally {
    importing = false;
    controls.file.value = '';
    sync();
  }
}

controls.file.addEventListener('change', () => importOriginal(controls.file.files[0]));
const dropzone = $('dropzone');
dropzone.addEventListener('dragover', event => {
  event.preventDefault();
  if (!job && !importing) dropzone.classList.add('dragging');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
dropzone.addEventListener('drop', event => {
  event.preventDefault();
  dropzone.classList.remove('dragging');
  importOriginal(event.dataTransfer.files[0]);
});
$('paste').addEventListener('click', () => {
  if (job || importing || !state.draft.trim() || state.draft === state.original) return;
  setOriginal(state.draft, 'Pasted draft');
  status('import-status', 'Pasted draft loaded.');
});
controls.paste.addEventListener('input', () => {
  state.draft = controls.paste.value;
  if (dictationSession) cancelDictation();
  sync();
  scheduleSave();
});
controls.answer.addEventListener('input', () => {
  state.answerDraft = controls.answer.value;
  syncInterview();
  scheduleSave();
});
document.querySelectorAll('input[name="mode"]').forEach(input => input.addEventListener('change', () => {
  if (job) return;
  state.mode = input.value;
  cancelDictation();
  sync();
  save();
}));

// Report values come from the engine. Keep its field names and units visible.
function showData(container, data) {
  container.replaceChildren();
  if (data == null) {
    container.textContent = 'No data available.';
    return;
  }
  if (typeof data !== 'object') {
    container.textContent = String(data);
    return;
  }
  const list = document.createElement('dl');
  list.className = 'metrics';
  for (const [key, value] of Object.entries(data)) {
    const label = document.createElement('dt');
    label.textContent = Array.isArray(data) ? `Item ${Number(key) + 1}` : key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
    const detail = document.createElement('dd');
    if (value && typeof value === 'object') showData(detail, value);
    else detail.textContent = value == null ? '—' : String(value);
    list.append(label, detail);
  }
  if (!list.children.length) container.textContent = 'No entries.';
  else container.append(list);
}

function syncInterview() {
  const active = state.mode === 'My Style';
  const ready = Boolean(state.profile);
  const hasDraft = Boolean(state.original.trim());
  const busy = Boolean(job || importing || state.draft !== state.original);
  $('style-profile').hidden = !active;
  $('profile-status').textContent = ready ? 'Ready' : 'Required';
  $('mode-hint').textContent = ready ? 'Your saved profile will guide this revision.'
    : state.draft !== state.original ? 'Apply your draft edits before answering the style questions.'
    : hasDraft ? 'Answer three questions about your draft to unlock My Style.'
    : 'Import or paste a draft to start your style interview.';
  $('interview').hidden = ready || !hasDraft;
  $('profile-ready').hidden = !ready;
  $('clear-profile').disabled = busy;
  $('next-answer').disabled = busy || Boolean(dictationSession) || !controls.answer.value.trim();
  $('mic').disabled = busy || (Boolean(dictationSession) && !recording);
  $('mic').setAttribute('aria-pressed', String(Boolean(recording)));
  $('mic').classList.toggle('is-recording', Boolean(recording));
  $('mic-label').textContent = recording ? 'Stop & transcribe' : 'Dictate';
  $('cancel-mic').hidden = !dictationSession;
  controls.answer.disabled = busy || Boolean(dictationSession);
}

function renderProfile() {
  const index = Math.min(state.answers.length, questionCount - 1);
  $('interview-progress').value = state.profile ? questionCount : state.answers.length;
  $('interview-progress-label').textContent = `Question ${index + 1} of ${questionCount} · ${state.answers.length} answered`;
  $('question').textContent = state.original.trim() && !state.profile ? interviewQuestion(state.original, index) : '';
  $('next-answer').textContent = index === questionCount - 1 ? 'Build profile' : 'Next question →';
  const node = $('profile-details');
  if (state.profile) showData(node, state.profile);
  else node.replaceChildren();
}

$('next-answer').addEventListener('click', () => {
  if (job || importing || state.draft !== state.original || dictationSession || state.profile || state.mode !== 'My Style' || !state.original.trim()) return;
  const answer = controls.answer.value.trim();
  if (!answer) return;
  const answers = [...state.answers, answer];
  try {
    if (answers.length >= questionCount) {
      const sample = answers.join('\n\n');
      const profile = profileStyle(sample);
      if (!profile?.wordCount) throw new Error('Please provide answers in your own words.');
      state.sample = sample;
      state.profile = profile;
      status('profile-message', 'Style profile built from your answers.');
    }
    state.answers = answers;
    state.answerDraft = '';
    controls.answer.value = '';
    status('mic-status', '');
    renderProfile();
    sync();
    save();
    if (!state.profile) controls.answer.focus();
  } catch (error) {
    status('profile-message', `Profile failed: ${error.message || error}`, true);
  }
});

$('clear-profile').addEventListener('click', () => {
  if (job || importing) return;
  cancelDictation();
  state.profile = null;
  state.sample = '';
  state.answers = [];
  state.answerDraft = '';
  controls.answer.value = '';
  renderProfile();
  sync();
  save();
  status('profile-message', 'Previous profile cleared.');
});

function cancelDictation() {
  const session = dictationSession;
  recording = null;
  dictationSession = null;
  session?.abort();
  status('mic-status', '');
}

$('cancel-mic').addEventListener('click', () => {
  cancelDictation();
  syncInterview();
});

$('mic').addEventListener('click', async () => {
  if (recording) {
    const active = recording;
    const token = dictationSession;
    recording = null;
    status('mic-status', 'Transcribing…');
    syncInterview();
    try {
      const transcript = (await active.stop()).trim();
      if (dictationSession !== token) return;
      if (transcript) {
        state.answerDraft = [controls.answer.value.trim(), transcript].filter(Boolean).join(' ');
        controls.answer.value = state.answerDraft;
        save();
      }
      status('mic-status', transcript ? 'Transcript added. Edit it before continuing.' : 'No speech was transcribed.');
    } catch (error) {
      if (dictationSession === token) status('mic-status', `Dictation failed: ${error.message || error}`, true);
    } finally {
      if (dictationSession === token) {
        dictationSession = null;
        syncInterview();
      }
    }
    return;
  }
  if (dictationSession || job || importing || state.draft !== state.original || state.profile || state.mode !== 'My Style' || !state.original.trim()) return;
  const token = new AbortController();
  dictationSession = token;
  status('mic-status', 'Starting microphone…');
  syncInterview();
  try {
    const active = await startDictation({ signal: token.signal, onStatus(message) {
      if (dictationSession === token) status('mic-status', String(message));
    } });
    if (dictationSession !== token) {
      active.cancel();
      return;
    }
    recording = active;
    status('mic-status', 'Recording. Stop when you finish speaking.');
  } catch (error) {
    if (dictationSession === token) {
      dictationSession = null;
      status('mic-status', `Microphone unavailable: ${error.message || error}`, true);
    }
  } finally {
    syncInterview();
  }
});
window.addEventListener('pagehide', cancelDictation);

function showReferences() {
  const list = $('reference-list');
  list.replaceChildren();
  for (const [index, ref] of state.refs.entries()) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = `${ref.name} · ${words(ref.text)}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ghost';
    button.textContent = 'Remove';
    button.setAttribute('aria-label', `Remove reference ${ref.name}`);
    button.addEventListener('click', () => {
      state.refs.splice(index, 1);
      showReferences();
      save();
      refreshReports();
    });
    li.append(name, button);
    list.append(li);
  }
}

controls.refs.addEventListener('change', async () => {
  const files = Array.from(controls.refs.files);
  controls.refs.disabled = true;
  const messages = [];
  let failures = false;
  for (const file of files) {
    status('reference-status', `Importing reference ${file.name}…`);
    try {
      const result = await importDocument(file);
      if (typeof result.text !== 'string' || !result.text.trim()) throw new Error((result.warnings || []).join(' ') || 'No readable text was extracted.');
      const ref = { name: result.name || file.name, text: result.text };
      state.refs.push(ref);
      messages.push(`Added ${ref.name}.`, ...(result.warnings || []).map(String));
    } catch (error) {
      failures = true;
      messages.push(`${file.name}: ${error.message || error}`);
    }
  }
  controls.refs.value = '';
  controls.refs.disabled = false;
  status('reference-status', messages.join(' '), failures);
  showReferences();
  save();
  refreshReports();
});

function renderReport(node, report) {
  if (!report || !Number.isFinite(report.coveragePercent) || !Array.isArray(report.references)) {
    showData(node, report);
    return;
  }
  node.replaceChildren();
  const score = document.createElement('strong');
  score.className = 'score';
  score.textContent = `${report.coveragePercent}%`;
  const label = document.createElement('p');
  label.className = 'hint';
  label.textContent = 'Draft words covered by matching sequences';
  node.append(score, label);
  for (const reference of report.references) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `${reference.name} · ${reference.coveragePercent}% coverage`;
    details.append(summary);
    const stats = document.createElement('p');
    stats.className = 'hint';
    stats.textContent = `Shared unique sequences: ${reference.sharedShingleCount} · Jaccard overlap: ${reference.jaccardPercent}%`;
    details.append(stats);
    for (const match of reference.matches || []) {
      const passage = document.createElement('blockquote');
      passage.textContent = match.text;
      const source = document.createElement('p');
      source.className = 'hint';
      source.textContent = `Reference passage: ${match.referenceText}`;
      details.append(passage, source);
    }
    node.append(details);
  }
  for (const text of [report.method, report.limitations]) {
    if (!text) continue;
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = text;
    node.append(note);
  }
}

let reportRevision = 0;
async function refreshReports() {
  const revision = ++reportRevision;
  const refs = [...state.refs];
  await Promise.all([
    ['before-report', state.original], ['after-report', state.output],
  ].map(async ([id, text]) => {
    const node = $(id);
    if (!text.trim() || !refs.length) {
      node.textContent = !refs.length ? 'Add reference files to see overlap estimates.' : 'No text to compare yet.';
      return;
    }
    node.textContent = 'Comparing…';
    try {
      const report = await similarityReport(text, refs);
      if (revision === reportRevision) renderReport(node, report);
    } catch (error) {
      if (revision === reportRevision) node.textContent = `Comparison failed: ${error.message || error}`;
    }
  }));
  if (revision !== reportRevision) return;
  renderReferenceReview();
}

function renderReferenceReview() {
  const node = $('reference-review');
  node.replaceChildren();
  const text = state.output || state.original;
  if (!text.trim()) { node.textContent = 'Import a document to review its citations.'; return; }
  try {
    const result = reviewReferences(text, state.refs);
    for (const note of result.notes || []) {
      const p = document.createElement('p'); p.className = 'hint'; p.textContent = note; node.append(p);
    }
    const citations = document.createElement('p');
    citations.textContent = `${result.citations.length} citation or link markers found in ${state.output ? 'the revision' : 'the draft'}.`;
    node.append(citations);
    const list = document.createElement('ul');
    for (const citation of result.citations.slice(0, 40)) {
      const item = document.createElement('li'); item.textContent = `${citation.type}: ${citation.value}`;
      if (String(citation.type).toLowerCase() === 'doi') {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'ghost';
        button.textContent = 'Check DOI'; button.title = 'Send only this public DOI to Crossref';
        const answer = document.createElement('p'); answer.className = 'hint'; answer.setAttribute('role', 'status');
        button.addEventListener('click', async () => {
          button.disabled = true; answer.textContent = 'Looking up public DOI metadata…';
          try {
            const meta = await lookupDoi(citation.value);
            answer.textContent = meta.found ? `${meta.title}${meta.year ? ` (${meta.year})` : ''}. Compare with your reference.` : 'No Crossref record found. Verify this citation with its publisher.';
          } catch (error) { answer.textContent = `Lookup unavailable: ${error.message || error}`; }
          finally { button.disabled = false; }
        });
        item.append(' ', button, answer);
      }
      list.append(item);
    }
    node.append(list);
    if (result.matches.length > 60) {
      const note = document.createElement('p'); note.className = 'hint';
      note.textContent = `Showing 60 of ${result.matches.length} related source excerpts.`; node.append(note);
    }
    for (const match of result.matches.slice(0, 60)) {
      const item = document.createElement('details');
      const summary = document.createElement('summary'); summary.textContent = `Related source: ${match.source}`;
      const passage = document.createElement('p'); passage.textContent = match.passage;
      const excerpt = document.createElement('blockquote'); excerpt.textContent = match.excerpt;
      item.append(summary, passage, excerpt); node.append(item);
    }
  } catch (error) { node.textContent = `Reference review unavailable: ${error.message || error}`; }
}
$('refresh-report').addEventListener('click', refreshReports);

controls.process.addEventListener('click', async () => {
  if (job || importing || state.draft !== state.original || !state.original.trim() || (state.mode === 'My Style' && !state.profile)) return;
  const controller = new AbortController();
  const revision = originalRevision;
  const text = state.original;
  const mode = state.mode;
  job = controller;
  sync();
  status('status', 'Processing document…');
  try {
    const result = await rewriteDocument(text, {
      mode, profile: state.profile,
      signal: controller.signal,
      onProgress(progress) {
        if (job !== controller || controller.signal.aborted) return;
        const message = typeof progress === 'string' ? progress
          : typeof progress === 'number' ? `Processing · ${progress}`
          : Number.isFinite(progress?.percent) ? `Processing · ${progress.percent}% (${progress.completed}/${progress.total} passages)`
          : progress?.message || 'Processing document…';
        status('status', message);
      },
    });
    if (controller.signal.aborted || revision !== originalRevision) {
      status('status', 'Processing cancelled.');
      return;
    }
    const output = typeof result === 'string' ? result : result?.text;
    if (typeof output !== 'string' || !output.trim()) throw new Error('The rewrite engine returned no text.');
    state.output = output;
    state.resultMode = mode;
    state.resultModel = result?.model || '';
    state.resultWarnings = Array.isArray(result?.warnings) ? result.warnings.map(warning => warning?.message || String(warning)) : [];
    controls.output.value = output;
    save();
    refreshReports();
    status('status', output === text ? 'Processing complete. The text is unchanged. Review the result and any warnings.'
      : result?.provider === 'Local proofreading' ? 'Local proofreading complete. Review the result and any warnings.'
      : 'AI revision complete. Review the result before exporting.');
  } catch (error) {
    if (controller.signal.aborted) status('status', 'Processing cancelled.');
    else status('status', `Rewrite failed: ${error.message || error}${state.output ? ' The previous revised text remains available.' : ''}`, true);
  } finally {
    job = null;
    sync();
  }
});
controls.cancel.addEventListener('click', () => {
  job?.abort();
  status('status', 'Cancelling…');
  sync();
});

function syncExports() {
  $('export-format').disabled = exporting;
  $('export-original').disabled = exporting || !state.original.trim();
  $('export-output').disabled = exporting || !state.output.trim();
}

async function exportText(text, suffix) {
  if (exporting || !text.trim()) return;
  const format = state.exportFormat;
  const base = (state.name || 'document').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_');
  exporting = true;
  syncExports();
  status('export-status', `Preparing ${suffix} ${format.toUpperCase()}…`);
  let url;
  try {
    const { blob, extension } = await createExport(text, format);
    const filename = `${base || 'document'}-${suffix}.${extension.replace(/^\./, '')}`;
    if (await shareNativeExport(blob, filename)) {
      status('export-status', `${format.toUpperCase()} ready in the device share sheet.`);
      return;
    }
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
    status('export-status', `${format.toUpperCase()} download requested.`);
  } catch (error) {
    status('export-status', `Export failed: ${error.message || error}`, true);
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    exporting = false;
    syncExports();
  }
}

$('export-format').addEventListener('change', event => {
  state.exportFormat = event.target.value;
  save();
});
$('export-original').addEventListener('click', () => exportText(state.original, 'original'));
$('export-output').addEventListener('click', () => exportText(state.output, 'revised'));
$('help').addEventListener('click', () => {
  const guide = $('guide');
  guide.hidden = !guide.hidden;
  $('help').setAttribute('aria-expanded', String(!guide.hidden));
});
controls.original.value = state.original;
controls.output.value = state.output;
controls.paste.value = state.draft;
controls.answer.value = state.answerDraft;
$('export-format').value = state.exportFormat;
$('save-status').textContent = storageAvailable ? 'Browser storage' : 'Browser storage unavailable';
sync();
showWarnings();
renderProfile();
showReferences();
refreshReports();
