export const MODEL_ID = 'onnx-community/SmolLM2-135M-Instruct-ONNX-GQA';
let modelPromise;
let progressListener;
let queue = Promise.resolve();

async function loadModel(onProgress) {
  progressListener = onProgress;
  if (!modelPromise) {
    modelPromise = (async () => {
      const { pipeline, env, InterruptableStoppingCriteria } = await import('@huggingface/transformers');
      const [wasm, mjs] = await Promise.all([
        import('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url'),
        import('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url'),
      ]);
      env.useBrowserCache = typeof globalThis.caches !== 'undefined';
      env.backends.onnx.wasm.numThreads = 1;
      env.backends.onnx.wasm.wasmPaths = {
        wasm: new URL(wasm.default, document.baseURI).href,
        mjs: new URL(mjs.default, document.baseURI).href,
      };
      let lastStatus = '';
      const generate = await pipeline('text-generation', MODEL_ID, {
        device: 'wasm', dtype: 'q4', revision: '4622e1d79184ea906d69dc88fca479db019fa32a',
        progress_callback(event) {
          if (event.status === 'progress' && Number.isFinite(event.progress)) {
            const status = `Downloading local writing model · ${Math.round(event.progress)}%`;
            if (status !== lastStatus) {
              lastStatus = status;
              progressListener?.(status);
            }
          }
        },
      });
      return { generate, InterruptableStoppingCriteria };
    })().catch(error => { modelPromise = undefined; throw error; });
  }
  return modelPromise;
}

function abortable(promise, signal) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason || new DOMException('Cancelled', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export function generateRevision(system, passage, { signal, onProgress } = {}) {
  const task = queue.then(async () => {
    signal?.throwIfAborted();
    if (typeof document === 'undefined') throw new Error('Local model requires the app browser runtime.');
    onProgress?.('Preparing local writing model…');
    const { generate, InterruptableStoppingCriteria } = await loadModel(onProgress);
    signal?.throwIfAborted();
    const criteria = new InterruptableStoppingCriteria();
    const interrupt = () => criteria.interrupt();
    signal?.addEventListener('abort', interrupt, { once: true });
    try {
      onProgress?.('Editing passage on this device…');
      const result = await generate([
        { role: 'system', content: system },
        { role: 'user', content: `Edit this passage. Return only the edited passage.\n${passage}` },
      ], {
        max_new_tokens: Math.min(384, Math.max(48, Math.ceil(passage.length / 2.6))),
        do_sample: false, return_full_text: false, stopping_criteria: [criteria],
      });
      signal?.throwIfAborted();
      const output = result[0]?.generated_text;
      const text = typeof output === 'string' ? output : output?.at(-1)?.content;
      if (typeof text !== 'string' || !text.trim()) throw new Error('Local model returned no text.');
      return text.trim();
    } finally {
      signal?.removeEventListener('abort', interrupt);
      progressListener = undefined;
    }
  });
  queue = task.catch(() => {});
  return abortable(task, signal);
}
