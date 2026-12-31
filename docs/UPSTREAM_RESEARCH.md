# Upstream research and regression evaluation

Flaggerism is a local-first student writing workspace. The three upstream projects have different purposes and deployment requirements. Their useful ideas can inform engineering without adding their services to the application.

## Repository fit

| Upstream | What it actually does | Flaggerism decision |
| --- | --- | --- |
| [karpathy/autoresearch](https://github.com/karpathy/autoresearch) | Runs iterative experiments on a small language model, on an NVIDIA GPU. The training script is mutable while data preparation and evaluation are fixed. Its primary measure is validation bits per byte under a five-minute training budget. | Adopt the baseline-first experiment discipline and fixed evaluation fixtures. No GPU training stack or agent loop is needed for this client. |
| [google/gcp_scanner](https://github.com/google/gcp_scanner) | Linux-oriented Python tool for determining which Google Cloud resources supplied credentials can access, including storage, compute and IAM-related capabilities. It handles cloud identity material. | Exclude entirely from student apps, devices, browser bundles and CI for this project. A future infrastructure team could assess its own authorized GCP environment separately if Flaggerism ever operates one. |
| [infiniflow/ragflow](https://github.com/infiniflow/ragflow) | Server-oriented retrieval and document-ingestion infrastructure with layout-aware parsing, OCR, configurable chunking, retrieval/reranking and traceable source citations. It is deployed with services and model configuration. | Implement a lightweight on-device BM25 reference retrieval layer with source names and excerpts (`src/reference-review.js`), alongside citation marker review and explicit extraction warnings. The RAGFlow server is not bundled. |

### Implementation sources and constraints

- Autoresearch's [experiment instructions](https://github.com/karpathy/autoresearch/blob/master/program.md) describe establishing a baseline, recording experiment outcomes and keeping the evaluation harness stable. Its [dependency manifest](https://github.com/karpathy/autoresearch/blob/master/pyproject.toml) and [preparation/evaluation code](https://github.com/karpathy/autoresearch/blob/master/prepare.py) define a separate Python/PyTorch training workflow. Flaggerism's evaluator makes no training changes and uses Node rather than a GPU budget.
- GCP Scanner's [README and supported credentials](https://github.com/google/gcp_scanner#readme) and [dependency manifest](https://github.com/google/gcp_scanner/blob/main/pyproject.toml) describe a cloud security assessment tool. Flaggerism has no cloud inventory requirement. Do not introduce cloud credential discovery, token collection, scanner binaries or cloud API access into student workflows.
- RAGFlow's [features and deployment requirements](https://github.com/infiniflow/ragflow#readme) describe document understanding, source-linked answers and a Docker deployment. Its recommended starting server resources are four CPU cores, 16 GB RAM and 50 GB disk. Its [Docker deployment configuration](https://github.com/infiniflow/ragflow/tree/main/docker) shows the separate infrastructure and service dependencies. This is a meaningful operating cost compared with the browser, Electron and Capacitor clients. Source citations must remain tied to actual evidence and retrieval should be evaluated against known references.

## Existing client dependencies

The current implementation can be evaluated directly without installing the three research repositories. Versions are governed by the project's `package.json` and `package-lock.json`.

| Dependency | Role | Upstream |
| --- | --- | --- |
| Mammoth | DOCX text extraction | [Project](https://github.com/mwilliamson/mammoth.js) |
| PDF.js | PDF text extraction | [Project](https://github.com/mozilla/pdf.js) |
| JSZip | OOXML ZIP and PPTX part access | [Project](https://github.com/Stuk/jszip) |
| SheetJS (`xlsx`) | Spreadsheet extraction and fixture construction using the official 0.20.3 release tarball vendored with its upstream license | [Documentation](https://docs.sheetjs.com/docs/getting-started/installation/nodejs/) |
| docx | DOCX export and fixture construction | [Project](https://github.com/dolanmiu/docx) |
| jsPDF | PDF export and fixture construction | [Project](https://github.com/parallax/jsPDF) |
| Transformers.js | On-device text model runtime | [Project](https://github.com/huggingface/transformers.js) |
| FLAN-T5 small | Existing local revision model | [Model repository](https://huggingface.co/Xenova/flan-t5-small) |

## Fixed-fixture evaluation

From the repository root with Node 22 and the locked npm dependencies installed:

```sh
npm ci
node scripts/evaluate.mjs
```

The evaluator uses synthetic, fixed input documents and expected outputs encoded in `scripts/evaluate.mjs`. Document files are created in memory. It emits a JSON report on stdout containing a suite version, scope, per-category pass counts, and expected/actual values for each check. It exits with status 1 if any evaluated case fails. Install failures are surfaced as evaluation failures.

| Metric category | Expected baseline | What is measured |
| --- | ---: | --- |
| Imports | 8/8 | TXT, UTF-16LE BOM, Markdown, unsupported-format warning, DOCX, PDF text, XLSX cell order, corrupt DOCX failure |
| Style | 2/2 | Known word/sentence counts, lexical variety, first-person and hedge rates, recurring phrases and empty sample handling |
| Similarity | 5/5 | Normalized exact match, unrelated match, partial overlap and offsets, union coverage without double count, and the five-word minimum |
| Preservation | 12/12 | Exact conservative edit, ordered citations including repetitions, ordered numerical values and contiguous chunk provenance, across all three revision modes |
| Total | 27/27 | All checks pass within the full Node scope |

Run `node scripts/evaluate.mjs --core` for the 23-case dependency-light baseline. The report explicitly lists omitted binary imports. PPTX extraction depends on a browser DOM parser and is outside both Node scopes. Scanned PDF OCR, full-layout fidelity and browser model generation require their own test fixtures and runtime.

The Node revision path intentionally exercises the actual conservative proofreading fallback because the local generation model requires the browser runtime. It does not fetch model weights or send text anywhere, and its results cannot establish model rewrite quality. Style statistics are descriptive tests. Similarity checks examine known literal overlap against supplied references and never optimize for a lower similarity score. There is no AI detector measurement, detector-evasion objective, external plagiarism-database claim or student-document upload.

### Repeatable experiment workflow

1. Run the evaluation with the same Node version and dependency lock before changing implementation code. Save the report outside the repository if needed (`node scripts/evaluate.mjs > /tmp/flaggerism-baseline.json` on Unix).
2. Change one implementation concern while leaving the suite version and expected fixtures alone.
3. Run again with the same scope and compare the per-case measurements. Preserve citation/numeric integrity and provenance as hard correctness checks, even when another change appears beneficial.
4. Keep only changes that pass the correctness baseline and improve their intended product behavior. Add separately versioned fixtures for newly supported behavior rather than weakening existing expectations.

The suite is a regression contract, not a single optimization objective. New browser model tests should use fixed inputs and a pinned model revision, measure preservation and factual fidelity separately from quality, and include manual review for changes in meaning.
