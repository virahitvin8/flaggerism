# Flaggerism Repository Map

This is the original component plan. All components now live in a single repository, with open-source libraries integrated through declared dependencies. The names below identify logical responsibilities rather than separate GitHub repositories.

| Repository | Responsibility | First contract |
| --- | --- | --- |
| `flaggerism-web` | Responsive PWA client, upload flow, comparison UI, export | API client and UI state schema |
| `flaggerism-api` | Authentication, workspaces, jobs, document metadata | OpenAPI document/job endpoints |
| `flaggerism-documents` | TXT, Markdown, DOCX, and PDF extraction; structure preservation | Normalized document AST |
| `flaggerism-style` | Writing-sample analysis and versioned style profiles | Style profile JSON schema |
| `flaggerism-rewrite` | Chunking, model adapters, three rewrite modes, provenance | Rewrite job and result schema |
| `flaggerism-similarity` | Local/public-source similarity signals and reports | Similarity report schema |
| `flaggerism-models` | Prompt templates, local-model adapters, evaluation fixtures | Adapter interface and test corpus |
| `flaggerism-infra` | Containers, queues, storage, CI, local development | Compose/deployment manifests |

## Dependency direction

```text
web -> api -> documents
             -> style -> models
             -> rewrite -> models
             -> similarity
api -> infra
```

Shared schemas belong in a small versioned package or schema repository, not copied by hand into each service. Every job carries a `schema_version`, `source_document_id`, and provenance records for generated blocks.

## Agent structure

Each repository receives its own `AGENTS.md` derived from the root rules. It must contain:

- the repository's single responsibility;
- allowed dependency direction;
- commands for test, lint, and local run;
- data-handling and secrets rules;
- definition of done;
- files an agent must not modify without approval.

The root `AGENTS.md` remains authoritative. A child file may narrow rules, never loosen them.
