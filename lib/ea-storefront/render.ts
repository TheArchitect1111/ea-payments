import { printFile } from './print';
import { siteDetails, privateContact, campaign } from './services';
import { makeVcard } from '@/src/bricks/ea-connect-digital-cards/core.mjs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { prepareStorefrontDelivery } from './delivery';
import { resolveOfferingWorkflow } from './workflow';
import { createBrandedQrSvg, createQrArtwork } from '../bricks/ea-branded-qr';
import { chooseDirection } from '../studio/production';

export type Order = { id: string; offering: string; inputs: unknown };
const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
export async function normalizeArtwork(raw: string) {
  if (!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(raw) || raw.length > 32000)
    throw Error('Invalid artwork');
  const bytes = Buffer.from(raw.split(',')[1], 'base64');
  const image = sharp(bytes, { limitInputPixels: 4000000, failOn: 'warning' });
  const meta = await image.metadata();
  if (!['png', 'jpeg'].includes(meta.format) || (meta.pages && meta.pages > 1))
    throw Error('Raster required');
  const clean = await image
    .rotate()
    .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  if (clean.length > 21000) throw Error('Reduce image size');
  return 'data:image/jpeg;base64,' + clean.toString('base64');
}
export async function renderOrder(tenant: string, project: string, order: Order) {
  const slug = order.offering,
    w = resolveOfferingWorkflow(slug),
    inputs = order.inputs;
  if (!w || !Array.isArray(inputs)) throw Error('Invalid offering');
  const values = w.requiredInputs.map((label, i) => {
    const item = inputs[i];
    if (
      item?.label !== label ||
      typeof item.value !== 'string' ||
      !item.value.trim() ||
      item.value.length > 4000
    )
      throw Error('Invalid input');
    return item.value.trim() as string;
  });
  const asset = inputs[w.requiredInputs.length];
  if (
    inputs.length > w.requiredInputs.length + 1 ||
    (asset && (asset.label !== 'Authorized image' || asset.authorized !== true))
  )
    throw Error('Artwork permission required');
  const photo = asset ? await normalizeArtwork(asset.value) : '';
  const event =
    asset?.eventUrl && ['invitations', 'celebration-kit'].includes(slug)
      ? await createQrArtwork(asset.eventUrl)
      : null;
  const [a, b, c = ''] = values.map(esc);
  const direction = chooseDirection({
    title: w.title,
    projectType: slug === 'portals' ? 'portal' : slug === 'websites' ? 'website' : 'presentation',
    facts: values,
    assets: [],
    outputs: ['html'],
    keywords: values,
  });
  const tint = values.join(' ').match(/#[a-f\d]{6}\b/i)?.[0] || '#' + hash(values.join('|')).slice(0, 6);
  const portrait = photo ? '<img alt="Customer artwork" src="' + photo + '">' : '';
  const files: { name: string; data: string }[] = [];
  function add(name: string, body: string) {
    files.push({ name, data: body });
  }
  function page(name: string, heading: string, content: string) {
    add(
      name + '.html',
      `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'"><title>${esc(w!.title)}</title><style>*{box-sizing:border-box}body{margin:0;color:#152944;background:#f4f6f9;font:18px/1.6 system-ui;overflow-wrap:anywhere}main{margin:auto;max-width:960px;background:white;border-top:14px solid ${tint};padding:clamp(20px,6vw,80px);min-height:95vh}h1{font:500 clamp(32px,6vw,66px)/1.08 ${direction === 'corporate-modern' ? 'system-ui' : 'Georgia'};letter-spacing:-.03em}p,section{white-space:pre-wrap}section,details,article{border-top:1px solid #bcccdc;padding:22px 0}summary,a{cursor:pointer;color:#07598a;font-weight:600}img{width:100%;max-height:60vh;object-fit:contain}label{display:block;padding:14px 0;border-bottom:1px solid #ccc}input{accent-color:#164064}article{min-height:75vh;break-after:page}article:last-child{break-after:auto}@media print{main{padding:0}details>*{display:block}}</style><main>${portrait}<h1>${heading}</h1>${content}</main></html>`,
    );
  }
  function graphic(name: string, title: string, copy: string, size = 1080) {
    const lines = (s: string, n: number) =>
      s.split(/\s+/).reduce<string[]>((r, x) => {
        if (!r.length || r.at(-1)!.length + x.length >= n) r.push(x);
        else r[r.length - 1] += ' ' + x;
        return r;
      }, []);
    const top = lines(title, 21),
      bottom = lines(copy, 35);
    if (
      top.length * 82 + bottom.length * 50 > size - (event ? 600 : 300) ||
      top.some((s) => s.length > 21) ||
      bottom.some((s) => s.length > 35)
    )
      throw Error('Shorter display copy required');
    const text = (rows: string[], start: number, step: number) =>
      rows
        .map(
          (s, i) =>
            `<text x="80" y="${start + i * step}" font-size="${step * 0.73}" font-family="sans-serif" fill="#fff">${esc(s)}</text>`,
        )
        .join('');
    add(
      name + '.svg',
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1080 ${size}" width="1080" height="${size}"><rect width="1080" height="${size}" fill="#12243c"/><circle cx="940" cy="60" r="260" fill="${tint}"/><path d="M80 112H310" stroke="#ffdd94" stroke-width="12"/>${text(top, 300, 82)}${text(bottom, 345 + top.length * 82, 50)}${event ? '<image xlink:href="' + event.png + '" x="80" y="' + (size - 300) + '" width="264" height="264"/>' : ''}${photo ? '<image xlink:href="' + photo + '" x="810" y="24" width="190" height="190"/>' : ''}</svg>`,
    );
  }
  const list = (s: string) =>
    s
      .split(/\n|;/)
      .filter(Boolean)
      .map((x) => '<label><input type="checkbox"> ' + x + '</label>')
      .join('');
  const slides = (s: string) =>
    s
      .split(/\n\s*\n/)
      .map(
        (x) =>
          '<article><h2>' +
          x.split('\n')[0] +
          '</h2><p>' +
          x.split('\n').slice(1).join('\n') +
          '</p></article>',
      )
      .join('');
  const [first, second, third] = values;
  switch (slug) {
    case 'websites':
      add('site-copy.txt', JSON.stringify(siteDetails(values, tint), null, 2));
      page(
        'index',
        a,
        '<nav><a href="#about">About</a> · <a href="#contact">Get started</a></nav><section id="about">' +
          b +
          '</section><section id="contact"><h2>Get started</h2>' +
          c +
          '</section>',
      );
      break;
    case 'portals':
      add('member-tasks.txt', second);
      add('privacy.txt', third);
      page(
        'workspace',
        a,
        '<h2>My tasks</h2>' +
          list(b) +
          '<details><summary>Data and privacy</summary><p>' +
          c +
          '</p></details>',
      );
      break;
    case 'portfolio':
      page('portfolio', a, '<h2>Selected achievements</h2>' + slides(b));
      break;
    case 'career-kit':
      page(
        'resume',
        b,
        '<section contenteditable="true">' + a + '</section><p contenteditable="true">' + c + '</p>',
      );
      add('experience.txt', second + '\n\n' + first + '\n' + third);
      add(
        'cover-letter.txt',
        'Dear Hiring Team,\n\nI am applying for ' +
          second +
          '. My relevant experience includes the following.\n\n' +
          first +
          '\n\nI welcome the opportunity to discuss how this experience can support your team.',
      );
      add('profile.txt', second + '\n\n' + first);
      break;
    case 'media-kit':
      page('press', 'Highlights', '<section>' + a + '</section><h2>Booking</h2><p>' + c + '</p>');
      break;
    case 'presentations':
      page('presentation', a, slides(b));
      break;
    case 'memory-book':
      if (!photo) throw Error('Photo required');
      page('memories', b.split('\n')[0], slides(b));
      break;
    case 'headshots':
      if (!photo) throw Error('Photo required');
      const source = await sharp(Buffer.from(photo.split(',')[1], 'base64')).metadata();
      if (source.width < 480 || source.height < 600)
        throw Error('A portrait of at least 480 by 600 pixels is required');
      add(
        'portrait.jpg',
        (
          await sharp(Buffer.from(photo.split(',')[1], 'base64'))
            .resize(480, 600, { fit: 'cover', position: 'attention', withoutEnlargement: true })
            .normalize()
            .sharpen()
            .jpeg({ quality: 90 })
            .toBuffer()
        ).toString('base64'),
      );
      break;
    case 'business-launch-kit':
    case 'brand-identity':
      graphic('wordmark', first, '');
      if (slug === 'business-launch-kit') {
        graphic('launch', first, second);
        graphic('business-card', first, '', 680);
      }
      page(
        'brand-guide',
        a,
        '<h2>Brand color</h2><p>' +
          tint +
          '</p><p>Set headings in Georgia and supporting copy in system sans serif. Use the wordmark on its original background. Leave one letter height clear on every side.</p><section>' +
          b +
          '</section>',
      );
      break;
    case 'marketing-design':
      graphic('social', first, third);
      graphic('story', first, third, 1920);
      break;
    case 'invitations':
      graphic('invitation', second, first, 1350);
      break;
    case 'celebration-kit':
      graphic('invitation', third, first, 1350);
      graphic('welcome', 'Welcome', first);
      break;
    case 'greeting-cards':
      graphic('greeting', first, second);
      break;
    case 'digital-art': {
      const seed = hash(first + third);
      add(
        'composition.svg',
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200"><rect width="1200" height="1200" fill="#112238"/>' +
          Array.from(
            seed.slice(0, 26),
            (x, i) =>
              `<ellipse cx="600" cy="600" rx="${250 + parseInt(x, 16) * 18}" ry="190" transform="rotate(${i * 7} 600 600)" stroke="${i % 2 ? tint : '#fbd493'}" stroke-width="6" fill="none"/>`,
          ).join('') +
          (photo ? '<image href="' + photo + '" x="470" y="470" width="260" height="260"/>' : '') +
          '</svg>',
      );
      break;
    }
    case 'vision-board':
      page('vision', 'My goals', slides(a) + '<h2>First steps</h2>' + list(a));
      break;
    case 'planners':
      page(
        'week',
        b,
        '<h2>Weekly priorities</h2>' +
          list(b) +
          ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
            .map((day) => '<section><b>' + day + '</b><p contenteditable="true">Add your plan</p></section>')
            .join(''),
      );
      break;
    case 'resources':
      if (!/weekly planner/i.test(first)) throw Error('Resource unavailable');
      page(
        'planner',
        'Weekly planner',
        list('Set three priorities;Schedule focus time;Review progress') +
          '<section contenteditable="true">Notes</section>',
      );
      break;
    case 'digital-card': {
      const [name, ...contact] = first.split(/\r?\n/);
      const fields = privateContact(first);
      add('private-contact.txt', JSON.stringify(fields, null, 2));
      add('contact.vcf', makeVcard(fields));
      page('card', esc(name), '<section>' + esc(contact.join('\n')) + '</section>');
      break;
    }
    case 'qr':
      add(
        'code.svg',
        await createBrandedQrSvg(
          first,
          photo
            ? 'data:image/png;base64,' +
                (
                  await sharp(Buffer.from(photo.split(',')[1], 'base64'))
                    .resize(96)
                    .png()
                    .toBuffer()
                ).toString('base64')
            : '',
        ),
      );
      break;
    case 'automation':
      if (!first.split(/[;\n]/).some((s) => s.trim())) throw Error('Enter process steps');
      add('process-steps.txt', first);
      add('approval-rules.txt', third);
      add('systems.txt', second);
      page(
        'workflow',
        'Process checklist',
        list(a) +
          '<details><summary>Systems</summary>' +
          b +
          '</details><details><summary>Approval rules</summary>' +
          c +
          '</details>',
      );
      break;
    case 'customer-acquisition':
      {
        const { posts, channels, plan } = campaign(values);
        add('campaign-copy.txt', posts.join('\n\n---\n\n'));
        add('campaign-plan.txt', JSON.stringify(plan, null, 2));
        add('channel-review.txt', third);
        page(
          'posts',
          'Campaign review',
          posts
            .map(
              (post, index) =>
                '<article><h2>Post ' +
                (index + 1) +
                '</h2><p>' +
                esc(post) +
                '</p><p>' +
                esc(channels.join(' · ')) +
                '</p></article>',
            )
            .join(''),
        );
      }
      page('campaign', b, '<h2>Audience</h2><section>' + a + '</section><h2>Channel review</h2>' + list(c));
      break;
    default:
      throw Error('No renderer');
  }
  if (event) add('event-qr.svg', event.svg);
  const pdf = await printFile(slug, values, photo);
  if (pdf) add(slug + '.pdf', pdf);
  const instructions: Record<string, string> = {
    websites: 'Open your site from this delivery. Your call to action leads to private client access. ',
    portals: 'Use My tasks to mark work complete. Progress stays on this device. ',
    automation:
      'Paste one case per line. Advance cases in order and export a review list. External actions remain manual. ',
    'digital-card': 'Import the private contact in Contacts. Public sharing is disabled in this rehearsal. ',
    'customer-acquisition': 'Review each campaign post before use. No posts have been sent or scheduled. ',
    headshots: 'Check the crop and identity before use. The source photograph remains unchanged. ',
  };
  const welcome =
    (instructions[slug] || '') +
    'Sign in to your EA portal and open this project in Deliveries. Files: ' +
    files.map((f) => f.name).join(', ') +
    '. Open HTML in a browser. Use Print to save a PDF before closing edited pages. Import VCF in Contacts. Open SVG in a browser or vector editor. Keep private files in your account. For corrections, contact support with reference ' +
    order.id +
    '.';
  const payload = JSON.stringify(files);
  const chunks = payload.match(/[\s\S]{1,11000}/gu)!;
  if (chunks.length > 9 || chunks.some((s) => s.length > 12000)) throw Error('Package too large');
  const bundle = prepareStorefrontDelivery(tenant, project, slug, [
    { key: 'welcome', title: 'Welcome to ' + w.title, body: welcome },
    ...chunks.map((body, i) => ({ key: 'file-' + i, title: 'Package ' + (i + 1), body })),
  ]);
  return { files, welcome, bundle };
}
