# Flaggerism Build Order

## Phase 0 — Contracts and shell

- Define the normalized document AST, style profile, rewrite job, rewrite result, and similarity report.
- Create a minimal API with workspace, upload, job status, and result endpoints.
- Build the PWA shell with a document inbox and comparison screen.
- Add repository-level `AGENTS.md` files and CI checks before feature work spreads.

## Phase 1 — Personal style

- Accept two or three written samples.
- Extract measurable features: sentence length, vocabulary range, punctuation, formality, first-person preference, hedging, and recurring phrases.
- Store a versioned profile with confidence and source references.
- Allow the profile to improve when the owner approves additional samples.

## Phase 2 — Document pipeline

- Support TXT and Markdown directly.
- Extract DOCX text, headings, tables, and images without changing the original file.
- Extract PDF text into a clean editable representation and clearly mark layout loss.
- Chunk by structural boundaries, not arbitrary character counts alone.

## Phase 3 — Rewriting

- Implement model adapters for a local Ollama endpoint and a user-supplied API key.
- Generate My Style, Default Humanized, and AI Rephrase outputs from the same source chunks.
- Preserve citations, code, numbers, headings, and explicit protected spans.
- Record source-to-output provenance and allow per-chunk regeneration.

## Phase 4 — Similarity and export

- Add local duplicate detection and optional public-source matching.
- Report matched passages and method details; never present the result as a universal plagiarism percentage.
- Export clean DOCX and plain text first. Add PDF and presentation export only after layout tests exist.

## Definition of done for every feature

- Contract and failure cases are documented.
- Unit tests cover the transformation logic.
- The feature works without a paid provider when a local or fixture adapter exists.
- Sensitive documents and keys stay out of logs.
- The relevant `AGENTS.md` was followed and updated if the boundary changed.
