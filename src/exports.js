/** Export the selected text as a newly formatted document. */
export async function createExport(text, format = 'txt') {
  if (typeof text !== 'string' || !text.trim()) throw new Error('There is no text to export.');
  if (format === 'txt') {
    return { blob: new Blob([text], { type: 'text/plain;charset=utf-8' }), extension: 'txt' };
  }
  if (format === 'docx') {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const children = text.split(/\r\n|\n|\r/).map(line => new Paragraph({
      children: [new TextRun({ text: line, font: 'Calibri', size: 24 })],
      spacing: { after: 140 },
    }));
    const document = new Document({ sections: [{ children }] });
    return { blob: await Packer.toBlob(document), extension: 'docx' };
  }
  if (format === 'pdf') {
    if (/[^\u0009\u000a\u000d\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/u.test(text)) {
      throw new Error('This text contains characters outside the PDF font. Choose DOCX or TXT to preserve every character.');
    }
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const margin = 55;
    const lineHeight = 17;
    const height = pdf.internal.pageSize.getHeight();
    const width = pdf.internal.pageSize.getWidth() - 2 * margin;
    let y = margin;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    for (const paragraph of text.split(/\r\n|\n|\r/)) {
      const lines = pdf.splitTextToSize(paragraph.replaceAll('\t', '    '), width);
      for (const line of lines.length ? lines : ['']) {
        if (y > height - margin) {
          pdf.addPage();
          y = margin;
        }
        pdf.text(line, margin, y);
        y += lineHeight;
      }
    }
    return { blob: pdf.output('blob'), extension: 'pdf' };
  }
  throw new Error(`Unsupported export format: ${format}`);
}

/** Native mobile WebViews hand generated files to the operating system. */
export async function shareNativeExport(blob, filename) {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return false;
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'), import('@capacitor/share'),
  ]);
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  const path = `exports/${crypto.randomUUID()}/${filename}`;
  const file = await Filesystem.writeFile({ path, data, directory: Directory.Cache, recursive: true });
  await Share.share({ title: filename, files: [file.uri] });
  return true;
}
