import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
export async function printFile(slug: string, values: string[], photo: string) {
  const [a, b = '', c = ''] = values;
  const sections: Record<string, string[][]> = {
    presentations: b
      .split(/\n\s*\n/)
      .map((s, i) => (i === 0 ? [a, s] : [s.split('\n')[0], s.split('\n').slice(1).join('\n')])),
    'career-kit': [[b, a + '\n' + c]],
    'memory-book': [['Our memories', b]],
    portfolio: [
      ['Profile', a],
      ['Selected work', b],
    ],
    'media-kit': [
      ['Highlights', a],
      ['Booking', c],
    ],
    planners: [
      ['My week', b],
      ['Weekly review', 'What worked?\n\nWhat will I change?'],
    ],
    resources: [['Weekly planner', 'Three priorities\n\nFocus time\n\nEnd of week review']],
  };
  if (!sections[slug]) return;
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const landscape = slug === 'presentations',
    width = landscape ? 960 : 612,
    height = landscape ? 540 : 792;
  const ink = rgb(0.06, 0.15, 0.26),
    blue = rgb(0.03, 0.35, 0.49);
  const image = photo
    ? await pdf.embedJpg(Uint8Array.from(Buffer.from(photo.split(',')[1], 'base64')))
    : null;
  const planner = ['planners', 'resources'].includes(slug);
  function fresh() {
    const page = pdf.addPage([width, height]);
    page.drawRectangle({ x: 0, y: height - 14, width, height: 14, color: blue });
    page.drawText(String(pdf.getPageCount()).padStart(2, '0'), {
      x: 48,
      y: 24,
      font: bold,
      size: 10,
      color: blue,
    });
    return page;
  }
  for (const [heading, body] of sections[slug]) {
    let page = fresh(),
      y = height - 44;
    if (image && pdf.getPageCount() === 1) {
      const dim = image.scaleToFit(width - 96, landscape ? 120 : 210);
      page.drawImage(image, { x: 48, y: y - dim.height, ...dim });
      y -= dim.height + 18;
    }
    for (const [text, face, size] of [
      [heading, bold, landscape ? 36 : 26],
      [body, font, landscape ? 22 : 14],
    ] as const) {
      function draw(line: string) {
        if (y < 58 + size) {
          page = fresh();
          y = height - 44;
        }
        y -= size * 1.45;
        page.drawText(line, { font: face, size, color: ink, x: 48, y });
      }
      for (const paragraph of text.replaceAll('\r', '').split('\n')) {
        let line = '';
        for (const word of paragraph.split(/\s+/)) {
          if (face.widthOfTextAtSize(line + ' ' + word, size) > width - 96 && line) {
            draw(line);
            line = '';
          }
          for (const char of word) {
            if (face.widthOfTextAtSize(line + char, size) > width - 96) {
              draw(line);
              line = '';
            }
            line += char;
          }
          line += ' ';
        }
        draw(line.trim());
      }
      y -= 14;
    }
    if (planner)
      for (let row = y - 16; row > 54; row -= 32)
        page.drawLine({
          start: { x: 48, y: row },
          end: { x: width - 48, y: row },
          color: blue,
          thickness: 0.35,
        });
  }
  return Buffer.from(await pdf.save()).toString('base64');
}
