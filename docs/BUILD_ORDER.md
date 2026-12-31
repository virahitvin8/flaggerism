# Flaggerism Build Order

## Phase 0 — Contracts and shell

- Define the normalized document AST, style profile, rewrite job, rewrite result, and similarity report.
- Keep file import, processing and job state in the local application runtime.
- Build the PWA shell with a document inbox and comparison screen.
- Add repository-level `AGENTS.md` files and CI checks before feature work spreads.

## Phase 1 — Personal style

- Accept a guided three-question interview with typed or locally transcribed answers.
- Extract measurable features: sentence length, vocabulary range, punctuation, formality, first-person preference, hedging, and recurring phrases.
- Store a versioned profile with confidence and source references.
- Allow the profile to improve when the owner approves additional samples.

## Phase 2 — Document pipeline

- Support TXT and Markdown directly.
- Extract DOCX text, headings, tables, and images without changing the original file.
- Extract PDF text into a clean editable representation and clearly mark layout loss.
- Chunk by structural boundaries, not arbitrary character counts alone.

## Phase 3 — Rewriting

- Integrate the local Transformers.js runtime, cache pinned model weights and provide a conservative proofreading fallback.
- Generate My Style, Academic Clarity, and Alternative Rephrase outputs from the same source chunks.
- Preserve citations, code, numbers, headings, and explicit protected spans.
- Record source-to-output provenance and allow per-chunk regeneration.

## Phase 4 — Similarity and export

- Add local duplicate detection and optional public-source matching.
- Report matched passages and method details; never present the result as a universal plagiarism percentage.
- Export clean DOCX, PDF and plain text. Original-format layout preservation and presentation export remain follow-up work.

## Definition of done for every feature

- Contract and failure cases are documented.
- Unit tests cover the transformation logic.
- The feature works without a paid provider when a local or fixture adapter exists.
- Sensitive documents and keys stay out of logs.
- The relevant `AGENTS.md` was followed and updated if the boundary changed.
