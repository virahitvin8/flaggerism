import './styles.css';
import { importDocument } from './documents.js';
import { profileStyle, similarityReport, rewriteDocument } from './engine.js';

const storageKey = 'flaggerism.workspace.v1';
const modes = [
  ['My Style', 'Match your writing profile'],
  ['Academic Clarity', 'Formal, readable, and well structured'],
  ['Alternative Rephrase', 'Explore a different way to express your ideas'],
];
const accepted = '.docx,.pdf,.txt,.md,.pptx,.xlsx';
const defaults = {
  name: '', original: '', output: '', resultMode: '', resultModel: '', resultWarnings: [],
  mode: 'My Style', model: '', sample: '', profile: null, refs: [], warnings: [],
};
let storageAvailable = true;

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (saved && typeof saved === 'object') {
      const restored = { ...defaults };
      for (const key of ['name', 'original', 'output', 'resultMode', 'resultModel', 'model', 'sample']) {
        if (typeof saved[key] === 'string') restored[key] = saved[key];
      }
      if (modes.some(([mode]) => mode === saved.mode)) restored.mode = saved.mode;
      if (saved.profile && typeof saved.profile === 'object') restored.profile = saved.profile;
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

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark" aria-hidden="true">F</span><span>flaggerism</span></div>
      <p class="eyebrow">PRIVATE WRITING STUDIO</p>
      <nav aria-label="Workspace navigation">
        <a class="nav-item active" href="#workspace"><span aria-hidden="true">⌂</span>Workspace</a>
        <a class="nav-item" href="#style-profile"><span aria-hidden="true">✦</span>Style profile</a>
        <a class="nav-item" href="#similarity"><span aria-hidden="true">◌</span>Similarity report</a>
        <a class="nav-item" href="#exports"><span aria-hidden="true">⇩</span>Exports</a>
      </nav>
      <div class="privacy-card"><span class="shield" aria-hidden="true">✓</span><div><strong>Browser workspace</strong><p>Drafts and references are saved in this browser when storage is available.</p></div></div>
      <div class="profile"><div class="avatar" aria-hidden="true">F</div><div><strong>Writing workspace</strong><small id="save-status" role="status"></small></div></div>
    </aside>
    <main class="main" id="workspace">
      <header class="topbar">
        <div><p class="eyebrow">YOUR WORKSPACE</p><h1>Make your ideas sound like you.</h1></div>
        <button class="help" id="help" type="button" aria-expanded="false" aria-controls="guide">? <span>Quick guide</span></button>
      </header>
      <section class="guide card" id="guide" hidden>
        <h2>Quick guide</h2><p>Import a document or paste your draft. Build a writing profile from your own samples, choose a direction, then process and review the result. Add references to compare text overlap before and after editing. Export the revised text when ready.</p>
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
          <div class="or"><span></span>or<span></span></div><button class="paste" id="paste" type="button">＋ Paste text instead</button>
        </section>
        <section class="style-card card" aria-labelledby="direction-heading">
          <div class="card-heading"><div><p class="eyebrow">STEP 2</p><h2 id="direction-heading">Choose a direction</h2></div></div>
          <fieldset class="mode-list"><legend class="sr-only">Rewrite mode</legend>
            ${modes.map(([name, description], index) => `<label class="mode"><input type="radio" name="mode" value="${name}" id="mode-${index}"><span><strong>${name}</strong><small>${description}</small></span></label>`).join('')}
          </fieldset>
          <a class="profile-link" href="#style-profile">✦ Improve my style profile <span aria-hidden="true">→</span></a><p id="mode-hint" class="hint"></p>
        </section>
      </div>
      <section class="workspace card" aria-labelledby="compare-heading">
        <div class="workspace-head"><div><p class="eyebrow">STEP 3 · WORKSPACE</p><h2 id="compare-heading">Compare your result</h2></div>
          <div class="head-actions"><a href="#exports" class="ghost">Export ↓</a></div>
        </div>
        <div class="compare">
          <div class="pane"><div class="pane-head"><label for="original"><strong>Original</strong></label><span id="original-count"></span></div>
            <textarea id="original" placeholder="Import a document or paste your original text here." spellcheck="true"></textarea>
          </div><div class="divider"></div>
          <div class="pane result"><div class="pane-head"><label for="output"><strong id="result-heading">Revised text</strong></label><span id="output-count"></span></div>
            <textarea id="output" readonly placeholder="Your revised text will appear here after processing."></textarea>
          </div>
        </div>
        <div class="workspace-foot">
          <div class="model-field"><label for="model">Model</label><input id="model" type="text" placeholder="Auto-select installed model" autocomplete="off" /><small>Uses Ollama on 127.0.0.1:11434. Install and run the chosen model first.</small></div>
          <div class="head-actions"><button class="ghost" id="cancel" type="button" hidden>Cancel</button><button class="primary" id="process" type="button">Process document →</button></div>
        </div>
        <p id="status" class="status" role="status" aria-live="polite"></p><ul id="result-warnings" class="warnings" hidden></ul>
      </section>
      <section class="card detail-card" id="style-profile" aria-labelledby="profile-heading">
        <div class="card-heading"><div><p class="eyebrow">PERSONAL STYLE</p><h2 id="profile-heading">Style profile</h2></div><span id="profile-status" class="local-pill"></span></div>
        <label for="sample">Your writing samples</label>
        <p class="hint">Paste your own writing to create a profile for My Style.</p>
        <textarea id="sample" rows="5" placeholder="Paste one or more writing samples..."></textarea>
        <div class="section-actions"><button class="primary" id="build-profile" type="button">Build style profile</button><button class="ghost" id="clear-profile" type="button">Clear profile</button></div>
        <p id="profile-message" class="status" role="status"></p><div id="profile-details"></div>
      </section>
      <section class="card detail-card" id="similarity" aria-labelledby="similarity-heading">
        <div class="card-heading"><div><p class="eyebrow">REFERENCE COMPARISON</p><h2 id="similarity-heading">Similarity report</h2></div></div>
        <p class="hint">Compare text overlap against the references you supply. These estimates cover only those references and do not determine plagiarism or authorship.</p>
        <label class="reference-upload ghost">＋ Add reference files<input type="file" id="reference-input" multiple accept="${accepted}"></label>
        <p class="status" id="reference-status" role="status"></p><ul class="reference-list" id="reference-list"></ul>
        <div class="report-grid">
          <div class="report"><h3>Before · Original</h3><div id="before-report"></div></div>
          <div class="report"><h3>After · Revised</h3><div id="after-report"></div></div>
        </div>
        <button class="ghost" id="refresh-report" type="button">Refresh reports</button>
      </section>
      <section class="card detail-card" id="exports" aria-labelledby="exports-heading">
        <div class="card-heading"><div><p class="eyebrow">DOWNLOAD</p><h2 id="exports-heading">Exports</h2></div></div>
        <p class="hint">Download a plain-text copy of your draft or revised text.</p>
        <div class="section-actions"><button class="ghost" id="export-original" type="button">Download original (.txt)</button><button class="primary" id="export-output" type="button">Download revised (.txt)</button></div>
        <p class="status" id="export-status" role="status"></p>
      </section>
      <p class="fineprint">Review all changes for accuracy, meaning, and proper citation. Flaggerism provides writing assistance and reference-based similarity estimates.</p>
    </main>
  </div>`;

const $ = id => document.getElementById(id);
const controls = {
  original: $('original'), output: $('output'), model: $('model'), sample: $('sample'),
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
  if (state.output && state.resultModel) {
    const item = document.createElement('li');
    item.textContent = `Result model: ${state.resultModel}`;
    warningList.append(item);
  }
  for (const warning of state.resultWarnings) {
    const item = document.createElement('li');
    item.textContent = warning;
    warningList.append(item);
  }
  warningList.hidden = !warningList.children.length;
  controls.process.disabled = Boolean(job || importing || !state.original.trim());
  controls.process.textContent = job ? 'Processing…' : 'Process document →';
  controls.cancel.hidden = !job;
  controls.cancel.disabled = Boolean(job?.signal.aborted);
  controls.file.disabled = importing || Boolean(job);
  controls.original.readOnly = Boolean(job || importing);
  controls.model.disabled = Boolean(job);
  $('paste').disabled = Boolean(job || importing);
  $('export-original').disabled = !state.original.trim();
  $('export-output').disabled = !state.output.trim();
  $('build-profile').disabled = !state.sample.trim() || Boolean(job);
  $('clear-profile').disabled = !state.profile || Boolean(job);
  $('profile-status').textContent = state.profile ? 'Profile available' : 'No profile yet';
  $('mode-hint').textContent = state.mode === 'My Style' && !state.profile
    ? 'Without a profile, the engine uses general writing preferences.' : '';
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
  state.original = text;
  state.name = name;
  state.warnings = warnings;
  controls.original.value = text;
  invalidateOutput();
  showWarnings();
  sync();
  save();
  refreshReports();
}

async function importOriginal(file) {
  if (!file || importing || job) return;
  importing = true;
  sync();
  status('status', `Importing ${file.name}…`);
  try {
    const result = await importDocument(file);
    if (typeof result.text !== 'string' || !result.text.trim()) throw new Error((result.warnings || []).join(' ') || 'No readable text was extracted.');
    setOriginal(result.text, result.name || file.name, (result.warnings || []).map(String));
    status('status', `Imported ${state.name}. Review the extracted text before processing.`);
  } catch (error) {
    status('status', `Import failed: ${error.message || error}`, true);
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
$('paste').addEventListener('click', () => controls.original.focus());
controls.original.addEventListener('input', () => {
  originalRevision++;
  state.original = controls.original.value;
  invalidateOutput();
  sync();
  scheduleSave();
  scheduleReports();
});
controls.model.addEventListener('input', () => {
  state.model = controls.model.value;
  scheduleSave();
});
controls.sample.addEventListener('input', () => {
  state.sample = controls.sample.value;
  sync();
  scheduleSave();
  if (state.profile) status('profile-message', 'Samples changed. Build the profile again to apply them.');
});
document.querySelectorAll('input[name="mode"]').forEach(input => input.addEventListener('change', () => {
  state.mode = input.value;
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

function renderProfile() {
  const node = $('profile-details');
  if (state.profile) showData(node, state.profile);
  else node.replaceChildren();
}

$('build-profile').addEventListener('click', () => {
  const sample = state.sample;
  try {
    const profile = profileStyle(sample);
    if (!profile || typeof profile !== 'object') throw new Error('No profile was returned.');
    if (sample !== state.sample) return;
    state.profile = profile;
    renderProfile();
    sync();
    save();
    status('profile-message', 'Style profile built from your samples.');
  } catch (error) {
    status('profile-message', `Profile failed: ${error.message || error}`, true);
  }
});
$('clear-profile').addEventListener('click', () => {
  state.profile = null;
  renderProfile();
  sync();
  save();
  status('profile-message', 'Profile cleared.');
});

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

let reportTimer;
let reportRevision = 0;
function scheduleReports() {
  clearTimeout(reportTimer);
  reportRevision++;
  $('before-report').textContent = 'Updating…';
  $('after-report').textContent = 'Process a document to compare the revised text.';
  reportTimer = setTimeout(refreshReports, 350);
}

async function refreshReports() {
  clearTimeout(reportTimer);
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
}
$('refresh-report').addEventListener('click', refreshReports);

controls.process.addEventListener('click', async () => {
  if (job || importing || !state.original.trim()) return;
  const controller = new AbortController();
  const revision = originalRevision;
  const text = state.original;
  const mode = state.mode;
  const model = state.model.trim();
  job = controller;
  sync();
  status('status', 'Processing document…');
  try {
    const result = await rewriteDocument(text, {
      mode, profile: state.profile, model: model || undefined,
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
    state.resultModel = result?.model || model || '';
    state.resultWarnings = Array.isArray(result?.warnings) ? result.warnings.map(warning => warning?.message || String(warning)) : [];
    controls.output.value = output;
    save();
    refreshReports();
    status('status', output === text ? 'Processing complete. The text is unchanged. Review the result and any warnings.' : 'Rewrite complete. Review the result before exporting.');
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

function exportText(text, suffix) {
  if (!text.trim()) return;
  const base = (state.name || 'document').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${base}-${suffix}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('export-status', 'Text download requested.');
}
$('export-original').addEventListener('click', () => exportText(state.original, 'original'));
$('export-output').addEventListener('click', () => exportText(state.output, 'revised'));
$('help').addEventListener('click', () => {
  const guide = $('guide');
  guide.hidden = !guide.hidden;
  $('help').setAttribute('aria-expanded', String(!guide.hidden));
});
document.querySelectorAll('.nav-item').forEach(link => link.addEventListener('click', () => {
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item === link));
}));

controls.original.value = state.original;
controls.output.value = state.output;
controls.model.value = state.model;
controls.sample.value = state.sample;
$('save-status').textContent = storageAvailable ? 'Browser storage' : 'Browser storage unavailable';
sync();
showWarnings();
renderProfile();
showReferences();
refreshReports();
