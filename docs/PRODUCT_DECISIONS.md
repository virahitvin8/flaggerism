# Flaggerism Product Decisions

## The product promise

Flaggerism helps a writer improve and personalize their own drafts. It does not promise to defeat a university detector, reproduce a commercial plagiarism database, or produce a universally valid score.

## Three styles

- **My Style:** follows the approved written style profile.
- **Default Humanized:** clear, natural, neutral prose without personal mimicry.
- **AI Rephrase:** a deliberate alternative phrasing for comparison, not a claim of human authorship.

## Evidence and confidence

Every output keeps its source document, source chunk, model/provider, prompt version, style-profile version, and timestamp. Similarity and AI-likeness signals show their method and confidence. A score without method is not a feature; it is decoration wearing a lab coat.

## Privacy baseline

Documents and style profiles are private by default. Provider choice is visible before processing. API keys are user-owned secrets, encrypted at rest, never returned to the client after storage, and never written to application logs.
