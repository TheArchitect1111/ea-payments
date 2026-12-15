import sharp from 'sharp';
type FilePart = { name: string; data: string };
export async function proofCopies(files: FilePart[]) {
  const output: FilePart[] = [];
  async function watermark(bytes: Buffer) {
    const stamp = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="80"><rect width="260" height="80" fill="#142644" opacity=".6"/><text x="130" y="53" font-family="sans-serif" font-size="36" text-anchor="middle" fill="white">PREVIEW</text></svg>',
    );
    const jpg = await sharp(bytes)
      .resize(320, 240, { fit: 'contain' })
      .composite([{ input: stamp }])
      .jpeg({ quality: 55 })
      .toBuffer();
    return '<img alt="Artwork preview" src="data:image/jpeg;base64,' + jpg.toString('base64') + '">';
  }
  for (const { name, data } of files) {
    if (name.endsWith('.html')) {
      const src = data.match(/<img [^>]*src="data:image\/jpeg;base64,([a-zA-Z0-9+/=]+)"/);
      const preview = src ? await watermark(Buffer.from(src[1], 'base64')) : '';
      const proof = data
        .replace(
          '<main>',
          '<main><aside style="position:sticky;top:0;padding:8px;background:#13283f;color:white">Private preview · Pending approval</aside>',
        )
        .replaceAll('contenteditable="true"', 'contenteditable="false"')
        .replace(/<img [^>]*>/g, preview);
      output.push({ name: 'preview-' + name, data: proof });
    }
    if (/\.(jpg|svg)$/.test(name)) {
      const image = sharp(Buffer.from(data, name.endsWith('.jpg') ? 'base64' : 'utf8'), {
        limitInputPixels: 4000000,
      });
      const label = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><g transform="rotate(-32 210 210)"><rect x="0" y="175" width="420" height="70" fill="#0c213d" opacity=".65"/><text x="210" y="225" text-anchor="middle" font-family="sans-serif" font-size="40" fill="white">PREVIEW</text></g></svg>',
      );
      const jpg = await image
        .resize(420, 420, { fit: 'contain', background: '#eee' })
        .composite([{ input: label }])
        .jpeg({ quality: 65 })
        .toBuffer();
      output.push({ name: 'preview-' + name.split('.')[0] + '.jpg', data: jpg.toString('base64') });
    }
  }
  return output;
}
