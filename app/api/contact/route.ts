import { NextResponse } from 'next/server';
import { sendInternalNotification } from '@/lib/email';
import { marketingEnabled } from '@/lib/ea-storefront/marketing';
import { resolveInquiryOffering } from '@/lib/ea-storefront/inquiry-scope';

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      name?: string;
      email?: string;
      organization?: string;
      message?: string;
      intent?: string;
      offering?: unknown;
    };

    if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Invalid request.'},{status:400});
    const marketing=await marketingEnabled();
    const attribution = resolveInquiryOffering(body.offering, marketing);
    // Preserve the legacy contact path when the new experience is disabled.
    if(!marketing && body.offering===undefined)return legacyContact(body);
    if (!attribution.ok) return NextResponse.json({error:'Offering not available.'},{status:404});

    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim();
    const message = String(body.message ?? '').trim();
    const organization = String(body.organization ?? '').trim();
    const intent = String(body.intent ?? 'general').trim();

    if (!name || !email || !message) {
      return NextResponse.json({ error: 'Name, email, and message are required.' }, { status: 400 });
    }

    if (name.length > 160 || organization.length > 200 || message.length > 4000 ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        /[\r\n]/.test(name + organization + intent) || intent.length > 100) {
      return NextResponse.json({error:'Check the contact details and message length.'},{status:400});
    }
    const result = await sendInternalNotification({
      subject: `Website contact — ${name}`,
      title: 'New contact request',
      body: [
        `Name: ${name}`,
        `Email: ${email}`,
        `Organization: ${organization || 'Not provided'}`,
        `Intent: ${intent}`,
        ...(attribution.offering ? [`Offering: ${attribution.offering}`] : []),
        '',
        message,
      ].join('\n'),
    });

    if (!result.ok) {
      return NextResponse.json({ error: 'Unable to send message. Please email us directly.' }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
}

async function legacyContact(body:{name?:string;email?:string;organization?:string;message?:string;intent?:string}){
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim();
    const message = String(body.message ?? '').trim();
    const organization = String(body.organization ?? '').trim();
    const intent = String(body.intent ?? 'general').trim();

    if (!name || !email || !message) {
      return NextResponse.json({ error: 'Name, email, and message are required.' }, { status: 400 });
    }

    const result = await sendInternalNotification({
      subject: `Website contact — ${name}`,
      title: 'New contact request',
      body: [
        `Name: ${name}`,
        `Email: ${email}`,
        `Organization: ${organization || 'Not provided'}`,
        `Intent: ${intent}`,
        '',
        message,
      ].join('\n'),
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error ?? 'Unable to send message.' }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
}
