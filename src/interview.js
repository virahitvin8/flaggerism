// Guided questions use local keyword extraction and fixed writing prompts.
const stopWords = new Set(`
  about above across after again against all along also although always among and another any
  anybody anyone anything are around because been before being below between both but can cannot
  could did does doing done down during each either else enough even every few first for from
  further get gets give given good got had has have having her here hers herself him himself his
  how however into its itself just keep last least less like made make many may might more most
  much must myself neither never next nor not now off often once one only onto other otherwise our
  out over own per rather really same see she should since some someone something still such take
  than that the their them themselves then there these they thing things this those though through
  thus too toward under until upon use used using very via want was way well were what whatever
  when where whether which while who whom whose why will with within without would yet you your
  yours yourself yourselves text draft writing document paragraph section introduction conclusion
  example`.trim().split(/\s+/));

const questionTemplates = [
  topic => topic ? `What is the main point you want to make about “${topic}”?` : 'What is the main idea you want your reader to understand?',
  topic => topic ? `Why does “${topic}” matter to you or your reader?` : 'Why does this subject matter to you or your reader?',
  topic => topic ? `Can you describe a concrete example involving “${topic}” in your own words?` : 'Can you describe a concrete example from your own experience?',
  topic => topic ? `What led you to your current understanding of “${topic}”?` : 'What experiences or evidence shaped your opinion?',
  topic => topic ? `What is an important detail about “${topic}” that a reader might miss?` : 'What important detail might a reader overlook?',
  topic => topic ? `How would you explain “${topic}” to someone unfamiliar with it?` : 'How would you explain your argument to someone new to the subject?',
  topic => topic ? `What other perspective on “${topic}” would you consider?` : 'What other perspective would you consider, and why?',
  topic => topic ? `What should a reader take away from your discussion of “${topic}”?` : 'What would you like the reader to remember at the end?',
];

function extractTopics(text) {
  // Bound processing and only return short, alphabetic terms. Exclude common
  // markup, links, addresses, code blocks and citation-like tokens.
  const clean = text.slice(0, 60000).normalize('NFKC')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/!?\[([^\]\n]*)\]\([^\n)]*\)/g, '$1')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+/gi, ' ')
    .replace(/&(?:#\w+|[a-z]+);/gi, ' ');
  const counts = new Map();
  for (const match of clean.matchAll(/(?<![\p{L}\p{N}_])\p{L}[\p{L}\p{M}]{2,31}(?![\p{L}\p{M}\p{N}_])/gu)) {
    const word = match[0].toLowerCase();
    if (stopWords.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  const ranked = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  const repeated = ranked.filter(word => counts.get(word) > 1);
  return (repeated.length ? repeated : ranked).slice(0, 8);
}

export function interviewQuestion(text = '', index = 0) {
  const step = Number.isSafeInteger(index) && index >= 0 ? index : 0;
  const topics = typeof text === 'string' ? extractTopics(text) : [];
  const topic = topics.length ? topics[step % topics.length] : '';
  return questionTemplates[step % questionTemplates.length](topic);
}

const sampleRate = 16000;
const model = 'onnx-community/whisper-tiny.en';
let recognizer;
let transcriptionQueue = Promise.resolve();

function abortError() {
  return new DOMException('Dictation cancelled.', 'AbortError');
}

function untilAborted(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(abortError());
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    promise.then(value => {
      signal.removeEventListener('abort', abort);
      resolve(value);
    }, error => {
      signal.removeEventListener('abort', abort);
      reject(error);
    });
  });
}

async function getRecognizer(notify) {
  if (recognizer) return recognizer;

  notify('Loading local Whisper model…');
  const { pipeline, env, InterruptableStoppingCriteria } = await import('@huggingface/transformers');
  // Vite emits the matching v3 runtime alongside the app, including for the
  // offline service worker and desktop bundle.
  const [wasm, mjs] = await Promise.all([
    import('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url'),
    import('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url'),
  ]);
  env.useBrowserCache = typeof globalThis.caches !== 'undefined';
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
  env.backends.onnx.wasm.wasmPaths = {
    wasm: new URL(wasm.default, document.baseURI).href,
    mjs: new URL(mjs.default, document.baseURI).href,
  };

  let downloadReported = false;
  const transcribe = await pipeline('automatic-speech-recognition', model, {
    device: 'wasm',
    dtype: 'q8',
    revision: '794207fec2761281fe63a23a94b7e9f53a4efbc1',
    progress_callback: event => {
      if (!downloadReported && event.status === 'progress') {
        downloadReported = true;
        notify('Downloading local Whisper model files…');
      }
    },
  });
  recognizer = { transcribe, InterruptableStoppingCriteria };
  return recognizer;
}

function transcribeAudio(audio, signal, notify) {
  // ONNX's shared WASM sessions must not run overlapping inference jobs.
  const task = transcriptionQueue.then(async () => {
    if (signal.aborted) throw abortError();
    const { transcribe, InterruptableStoppingCriteria } = await getRecognizer(notify);
    if (signal.aborted) throw abortError();

    const criteria = new InterruptableStoppingCriteria();
    const interrupt = () => criteria.interrupt();
    signal.addEventListener('abort', interrupt, { once: true });
    try {
      notify('Transcribing locally…');
      const result = await transcribe(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        stopping_criteria: [criteria],
      });
      if (signal.aborted) throw abortError();
      return result.text.trim();
    } finally {
      signal.removeEventListener('abort', interrupt);
    }
  });
  transcriptionQueue = task.catch(() => {});
  // Downloads and native WASM operations may finish in the background after
  // cancellation. Their result is discarded and the next job waits its turn.
  return untilAborted(task, signal);
}

async function decodeAudio(blob, signal) {
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
  let context;
  try {
    context = new AudioContext({ sampleRate });
  } catch {
    context = new AudioContext();
  }

  let decoded;
  try {
    const bytes = await blob.arrayBuffer();
    if (signal.aborted) throw abortError();
    decoded = await context.decodeAudioData(bytes);
  } finally {
    await context.close();
  }
  if (signal.aborted) throw abortError();

  if (decoded.numberOfChannels === 1 && decoded.sampleRate === sampleRate) {
    return decoded.getChannelData(0);
  }

  // Offline rendering downmixes channels and applies sample-rate conversion
  // without playing the recording through the speakers.
  const OfflineAudioContext = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!OfflineAudioContext) throw new Error('This browser cannot resample recorded audio locally.');
  const frames = Math.max(1, Math.ceil(decoded.length * sampleRate / decoded.sampleRate));
  const offline = new OfflineAudioContext(1, frames, sampleRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();
  if (signal.aborted) throw abortError();
  return rendered.getChannelData(0);
}

/**
 * Record an English answer, then transcribe on this device when stop() is
 * called. onStatus receives displayable strings. Cancel and AbortSignal
 * discard the session and reject pending stop() with AbortError.
 */
export async function startDictation({ onStatus, signal: externalSignal } = {}) {
  if (externalSignal?.aborted) throw abortError();
  if (!globalThis.navigator?.mediaDevices?.getUserMedia || !globalThis.MediaRecorder ||
      !(globalThis.AudioContext || globalThis.webkitAudioContext)) {
    throw new Error('Local dictation requires microphone recording and Web Audio in a secure context.');
  }

  const controller = new AbortController();
  const { signal } = controller;
  let stream;
  let recorder;
  let chunks = [];
  let stopPromise;
  let finished = false;
  const notify = message => {
    if (!signal.aborted && !finished) onStatus?.(message);
  };
  const release = () => {
    const active = stream;
    stream = undefined;
    active?.getTracks().forEach(track => track.stop());
  };
  const detach = () => externalSignal?.removeEventListener('abort', cancel);

  function cancel() {
    if (finished || signal.aborted) return;
    controller.abort();
    chunks = [];
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    } catch {
      // The recorder may already have stopped after a device error.
    } finally {
      release();
      detach();
    }
  }
  externalSignal?.addEventListener('abort', cancel, { once: true });

  try {
    notify('Requesting microphone access…');
    if (signal.aborted) throw abortError();
    const permission = globalThis.navigator.mediaDevices.getUserMedia({ audio: true });
    // The permission dialog itself cannot be aborted. Release a late stream.
    const acquired = permission.then(granted => {
      if (signal.aborted) {
        granted.getTracks().forEach(track => track.stop());
        throw abortError();
      }
      stream = granted;
    });
    await untilAborted(acquired, signal);
    if (signal.aborted) {
      release();
      throw abortError();
    }

    const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']
      .find(type => globalThis.MediaRecorder.isTypeSupported?.(type));
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    const recorded = new Promise((resolve, reject) => {
      recorder.addEventListener('dataavailable', event => {
        if (!signal.aborted && event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener('stop', () => {
        release();
        const blob = new Blob(chunks, { type: recorder.mimeType });
        chunks = [];
        resolve(blob);
      }, { once: true });
      recorder.addEventListener('error', event => {
        release();
        chunks = [];
        detach();
        reject(event.error || new Error('Microphone recording failed.'));
      }, { once: true });
    });
    // Recorder errors can arrive before the caller invokes stop().
    recorded.catch(() => {});
    recorder.start();

    function stop() {
      if (stopPromise) return stopPromise;
      stopPromise = (async () => {
        try {
          if (signal.aborted) throw abortError();
          if (recorder.state !== 'inactive') recorder.stop();
          const blob = await untilAborted(recorded, signal);
          if (!blob.size) return '';
          notify('Preparing recorded audio…');
          const audio = await untilAborted(decodeAudio(blob, signal), signal);
          if (!audio.length) return '';
          const transcript = await transcribeAudio(audio, signal, notify);
          notify('Transcription complete.');
          return transcript;
        } finally {
          finished = true;
          chunks = [];
          release();
          detach();
        }
      })();
      return stopPromise;
    }

    notify('Recording…');
    if (signal.aborted) throw abortError();
    return { stop, cancel };
  } catch (error) {
    cancel();
    throw error;
  }
}
