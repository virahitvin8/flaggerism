const formats = new Map([
  ['txt', 'txt'],
  ['md', 'md'],
  ['docx', 'docx'],
  ['pdf', 'pdf'],
  ['pptx', 'pptx'],
  ['xlsx', 'xlsx'],
  ['text/plain', 'txt'],
  ['text/markdown', 'md'],
  ['application/pdf', 'pdf'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
]);

async function extractPlainText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let encoding = 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
  return new TextDecoder(encoding).decode(bytes);
}

async function extractDocx(file, warnings) {
  const { default: mammoth } = await import('mammoth/mammoth.browser.js');
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  for (const message of result.messages) {
    warnings.push(message.message);
  }
  warnings.push('DOCX extraction preserves text but may lose formatting, table structure, and embedded images.');
  return result.value;
}

async function extractPdf(file, warnings) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (typeof window !== 'undefined') {
    const { default: workerUrl } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  }

  warnings.push('PDF text order and layout may differ from the original. Image-only pages require OCR.');
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  });
  const pages = [];
  try {
    const document = await task.promise;
    for (let number = 1; number <= document.numPages; number++) {
      let page;
      try {
        page = await document.getPage(number);
        const { items } = await page.getTextContent();
        let text = '';
        for (const item of items) {
          if (typeof item.str !== 'string') continue;
          text += item.str;
          if (item.hasEOL) text += '\n';
        }
        if (!text.trim()) warnings.push(`PDF page ${number} contains no extractable text.`);
        pages.push(text.trim());
      } catch (error) {
        warnings.push(`Could not extract PDF page ${number}: ${error.message}`);
      } finally {
        page?.cleanup();
      }
    }
  } finally {
    await task.destroy();
  }
  return pages.join('\n\n');
}

async function readXml(zip, path) {
  const entry = zip.file(path);
  if (!entry) throw new Error(`Missing document part: ${path}`);
  const xml = new DOMParser().parseFromString(await entry.async('string'), 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) {
    throw new Error(`Invalid XML in ${path}`);
  }
  return xml;
}

function elements(root, name) {
  return Array.from(root.getElementsByTagNameNS('*', name));
}

async function slidePaths(zip, warnings) {
  try {
    const presentation = await readXml(zip, 'ppt/presentation.xml');
    const relationships = await readXml(zip, 'ppt/_rels/presentation.xml.rels');
    const targets = new Map(elements(relationships, 'Relationship')
      .filter((rel) => rel.getAttribute('Type')?.endsWith('/slide') && rel.getAttribute('TargetMode') !== 'External')
      .map((rel) => [rel.getAttribute('Id'), rel.getAttribute('Target')]));

    return elements(presentation, 'sldId').map((slide) => {
      const relation = Array.from(slide.attributes).find((attribute) =>
        attribute.localName === 'id' && attribute.namespaceURI?.endsWith('/relationships'));
      const target = targets.get(relation?.value);
      if (!target) throw new Error('Missing slide relationship');
      const url = new URL(target, 'https://local.invalid/ppt/presentation.xml');
      if (url.origin !== 'https://local.invalid') throw new Error('External slide relationship');
      return decodeURIComponent(url.pathname.slice(1));
    });
  } catch (error) {
    warnings.push(`Could not determine presentation order (${error.message}). Using numbered slide files.`);
    return Object.keys(zip.files)
      .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }
}

async function extractPptx(file, warnings) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const paths = await slidePaths(zip, warnings);
  const slides = [];
  warnings.push('PPTX extraction includes slide text in presentation order. Visual content, speaker notes, and layout may be omitted.');

  for (const [index, path] of paths.entries()) {
    try {
      const xml = await readXml(zip, path);
      const paragraphs = elements(xml, 'p').filter((paragraph) =>
        paragraph.namespaceURI?.endsWith('/drawingml/2006/main') ||
        paragraph.namespaceURI?.endsWith('/drawingml/main'));
      const text = paragraphs.map((paragraph) => {
        return Array.from(paragraph.children).map((child) => {
          if (child.localName === 'br') return '\n';
          if (child.localName === 'tab') return '\t';
          return elements(child, 't').map((node) => node.textContent).join('');
        }).join('');
      }).join('\n');
      if (!text.trim()) warnings.push(`Slide ${index + 1} contains no extractable text.`);
      else slides.push(text);
    } catch (error) {
      warnings.push(`Could not extract slide ${index + 1}: ${error.message}`);
    }
  }
  return slides.join('\n\n');
}

async function extractXlsx(file, warnings) {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sheets = [];
  warnings.push('XLSX extraction uses tab-separated cell values. Formatting, charts, and formulas may be omitted.');
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    const values = XLSX.utils.sheet_to_csv(sheet, { FS: '\t', RS: '\n', blankrows: true });
    if (!values.trim()) {
      warnings.push(`Worksheet "${name}" contains no extractable values.`);
      continue;
    }
    sheets.push(`${name}\n${values}`);
  }
  return sheets.join('\n\n');
}

/** Extract editable text from a local browser File. Warnings include extraction failures. */
export async function importDocument(file) {
  const name = file?.name ?? '';
  const warnings = [];
  let text = '';
  const extension = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  const format = formats.get(extension || file?.type?.toLowerCase());

  if (!format) {
    warnings.push('Unsupported document format. Supported formats are TXT, MD, DOCX, PDF, PPTX, and XLSX.');
    return { name, text, warnings };
  }

  try {
    switch (format) {
      case 'txt':
      case 'md': text = await extractPlainText(file); break;
      case 'docx': text = await extractDocx(file, warnings); break;
      case 'pdf': text = await extractPdf(file, warnings); break;
      case 'pptx': text = await extractPptx(file, warnings); break;
      case 'xlsx': text = await extractXlsx(file, warnings); break;
    }
    if (!text.trim()) warnings.push('No extractable text found in this document.');
  } catch (error) {
    warnings.push(`Could not import ${name}: ${error.message}`);
  }
  return { name, text, warnings };
}
