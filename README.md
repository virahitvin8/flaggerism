# Flaggerism

Flaggerism is a personal-style writing workspace. It imports a document, learns the writer's style from written samples (with optional voice input), produces controlled rewrites, and reports similarity signals as estimates rather than guarantees.

The project is a single monorepo containing document handling, style analysis, rewriting, similarity analysis, a shared web client and platform wrappers. Open-source libraries are integrated as declared dependencies. `AGENTS.md` governs development.

## Quick start

Use Node.js 22 or later. Run `npm ci`, then `npm run dev`. Open the local URL printed by the dev server. Run `npm run build` for the production web package.

AI inference uses the integrated Transformers.js runtime on the device. The app automatically selects the model; the first AI use downloads public model weights and caches them where the platform permits it. No API key or separate AI server is required. Model downloads and inference require available memory, storage and a compatible WebAssembly runtime. If local AI is unavailable, the editor offers limited local proofreading and identifies that output accurately.

The style profile interview offers guided questions based on the imported draft. With microphone permission, local speech recognition transcribes recordings into editable answers. It may require a first-use model download; microphone recordings stay on the device during processing.

Model dependencies: [SmolLM2 135M Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) (Apache-2.0, [ONNX conversion](https://huggingface.co/onnx-community/SmolLM2-135M-Instruct-ONNX-GQA)) and [Whisper tiny.en](https://huggingface.co/onnx-community/whisper-tiny.en) (Apache-2.0). Model revisions are pinned in the application source.

Document extraction supports TXT, Markdown, DOCX, PDF, PPTX and XLSX. Original document visual layouts are not preserved by text extraction, and scanned PDFs require OCR. Similarity checks compare against provided references only. They cannot predict external checker results.

## Product shape

1. Import a document or paste your draft in Step 1.
2. Choose My Style, Academic Clarity or Alternative Rephrase in Step 2. My Style requires a completed interview.
3. Process and compare extracted original text and revised text in Step 3.
4. Add reference documents for transparent similarity analysis and export the selected result as TXT, DOCX or PDF.

## Current boundary

The first release uses a responsive web/PWA client with desktop and mobile packaging and local model integration. Files remain on the device. Commercial plagiarism databases and reliable AI-detection percentages are outside the product promise. Scores are labeled as estimates. Native signing and distribution require the corresponding platform credentials.

## Build order

See [`docs/BUILD_ORDER.md`](docs/BUILD_ORDER.md) for the staged implementation and [`docs/REPOSITORY_MAP.md`](docs/REPOSITORY_MAP.md) for the multi-repository contract.
