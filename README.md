# Flaggerism

Flaggerism is a personal-style writing workspace. It imports a document, learns the writer's style from written samples (with optional voice input), produces controlled rewrites, and reports similarity signals as estimates rather than guarantees.

The project is a single monorepo containing document handling, style analysis, rewriting, similarity analysis, a shared web client and platform wrappers. Open-source libraries are integrated as declared dependencies. `AGENTS.md` governs development.

## Quick start

Use Node.js 22 or later. Run `npm ci`, then `npm run dev`. Open the local URL printed by the dev server. Run `npm run build` for the production web package.

For AI-assisted revision, install Ollama on the same computer, download a model (for example `ollama pull llama3.2`), and start Ollama. The app uses a local model endpoint. Model downloads and inference require device resources. Native mobile and hosted web AI availability depends on access to a compatible local runtime.

When using the hosted web app or desktop wrapper, Ollama may require the corresponding application origin in its `OLLAMA_ORIGINS` environment setting. For this GitHub deployment, allow `https://virahitvin8.github.io`; for Electron, allow `app://flaggerism`. Restart Ollama after changing the setting. Keep Ollama bound to the local loopback address (`127.0.0.1`) and include only origins you deliberately trust. The mobile runtime does not currently ship with a bundled language model.

Document extraction supports TXT, Markdown, DOCX, PDF, PPTX and XLSX. Original document visual layouts are not preserved by text extraction, and scanned PDFs require OCR. Similarity checks compare against provided references only. They cannot predict external checker results.

## Product shape

1. Create an account and a private workspace.
2. Add two or three writing samples to build a style profile.
3. Optionally add a voice sample for tone signals; voice is not treated as academic writing style.
4. Import `.txt`, `.md`, `.docx`, or a PDF for extraction.
5. Process the document in chunks while preserving structure and provenance.
6. Generate three versions: **My Style**, **Default Humanized**, and **AI Rephrase**.
7. Compare the original and outputs side by side.
8. Run an estimated similarity analysis and export the selected result.

## Current boundary

The first release uses a responsive web/PWA client with desktop and mobile packaging and local model integration. Files remain on the device. Commercial plagiarism databases and reliable AI-detection percentages are outside the product promise. Scores are labeled as estimates. Native signing and distribution require the corresponding platform credentials.

## Build order

See [`docs/BUILD_ORDER.md`](docs/BUILD_ORDER.md) for the staged implementation and [`docs/REPOSITORY_MAP.md`](docs/REPOSITORY_MAP.md) for the multi-repository contract.
