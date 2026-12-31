/** Fetch metadata for one public DOI on explicit request. No draft is sent. */
export async function lookupDoi(value) {
  const doi = String(value).trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '');
  if (!/^10\.\d{4,9}\/\S+$/i.test(doi)) throw new Error('This is not a valid DOI format.');
  const response = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' },
  });
  if (response.status === 404) return { found: false, doi };
  if (!response.ok) throw new Error(`Crossref returned HTTP ${response.status}.`);
  const record = (await response.json()).message;
  return {
    found: true, doi: record.DOI || doi, title: record.title?.[0] || 'Title unavailable',
    year: record.published?.['date-parts']?.[0]?.[0] || record.issued?.['date-parts']?.[0]?.[0] || null,
  };
}
