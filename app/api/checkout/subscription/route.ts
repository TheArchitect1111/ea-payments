import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import { getPurchasableSubscriptionPlans } from '@/lib/subscription-catalog';
import {
  buildCommerceCheckoutMetadata,
  isCheckoutOfferPurchasable,
  resolveCheckoutOffer,
} from '@/lib/platform/payments-bridge';

export const dynamic = 'force-dynamic';

const CERT_BRANCH = 'ea/amplifi-certification-20261208';
const CERT_BASE = 'appS4r4NJnH5rntzg';
const CERT_ORIGIN = 'https://ea-payments-git-ea-ampl-15f831-the-architects-projects-cc813778.vercel.app';

const CONSOLIDATED_CERT_BRANCH = 'ea/bricks-launch-run1-20261208';

const PROTECTED_CERT_BRANCH = 'ea/final-release-preview-20261205';

// A read-only provider probe is permitted on the isolated certification branches.
// The checkout and webhook writers remain restricted to the original destination.
function isolatedStorageScope(): boolean {
  return process.env.VERCEL_ENV === 'preview'
    && [CERT_BRANCH, CONSOLIDATED_CERT_BRANCH, PROTECTED_CERT_BRANCH].includes(process.env.VERCEL_GIT_COMMIT_REF ?? '')
    && process.env.AIRTABLE_PAYMENTS_BASE_ID?.trim() === CERT_BASE
    && process.env.AIRTABLE_PLATFORM_BASE_ID?.trim() === CERT_BASE;
}

function isolatedCertification(): boolean {
  return isolatedStorageScope() && process.env.VERCEL_GIT_COMMIT_REF === CERT_BRANCH;
}

async function certificationStoreStatus() {
  if (!isolatedStorageScope()) return { ready:false, reason:'wrong-environment' };
  const token = process.env.AIRTABLE_API_KEY?.trim();
  if (!token) return { ready:false, reason:'credential-missing' };
  // On the protected workload branch, verify effective access to only the sandbox.
  // Never fetch records or expose the base inventory in the response.
  let credentialScopeVerified = false;
  if (process.env.VERCEL_GIT_COMMIT_REF === PROTECTED_CERT_BRANCH) {
    try {
      const response = await fetch('https://api.airtable.com/v0/meta/bases', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
      if (response.ok) {
        const inventory = await response.json();
        credentialScopeVerified = Array.isArray(inventory.bases) && inventory.bases.length === 1 && inventory.bases[0]?.id === CERT_BASE && !inventory.offset;
      }
    } catch { /* Fail closed without leaking provider errors. */ }
    if (!credentialScopeVerified) return { ready:false, reason:'credential-scope-unverified', credentialScopeVerified };
  }
  const results = await Promise.all(['Client Records','Organizations','Memberships','Entitlements','Creative Studio'].map(async table => {
    try {
      const url = new URL('https://api.airtable.com/v0/' + CERT_BASE + '/' + encodeURIComponent(table));
      url.searchParams.set('maxRecords','1');
      url.searchParams.set('filterByFormula','FALSE()');
      const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
      return {table,status:response.status};
    } catch {
      return {table,status:0};
    }
  }));
  return { ready:results.every(row=>row.status===200), tables:results, credentialScopeVerified };
}

async function certificationStoreReady(): Promise<boolean> {
  return (await certificationStoreStatus()).ready;
}

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('diagnostic') === 'stripe-test') {
    if (process.env.VERCEL_ENV !== 'preview' || ![CERT_BRANCH, CONSOLIDATED_CERT_BRANCH, PROTECTED_CERT_BRANCH].includes(process.env.VERCEL_GIT_COMMIT_REF ?? '')) {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }
    const key = process.env.STRIPE_TEST_SECRET_KEY?.trim();
    const testKey = Boolean(key && /^(sk|rk)_test_/.test(key));
    const generalKey = process.env.STRIPE_SECRET_KEY?.trim();
    const generalMode = generalKey && /^(sk|rk)_test_/.test(generalKey) ? 'test'
      : generalKey && /^(sk|rk)_live_/.test(generalKey) ? 'live' : 'unverified';
    const webhookConfigured = Boolean(process.env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET?.trim().startsWith('whsec_'));
    let testApi = false;
    if (key && testKey) {
      try {
        const balance = await new Stripe(key).balance.retrieve();
        testApi = balance.livemode === false;
      } catch {
        // Never return provider errors, credentials, account identifiers, or balances.
      }
    }
    const storage = await certificationStoreStatus();
    return NextResponse.json({ testKey, testApi, generalMode, webhookConfigured, isolatedStore: isolatedStorageScope(), certificationCheckoutScope: isolatedCertification(), storeAccess: storage.ready, storage }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const plans = getPurchasableSubscriptionPlans().map((plan) => ({
    id: plan.id,
    displayName: plan.displayName,
    description: plan.description,
    interval: plan.interval,
    priceCents: plan.priceCents,
    trialDays: plan.trialDays ?? 0,
  }));
  return NextResponse.json({ plans });
}

interface SubscriptionCheckoutBody {
  name?: string;
  organization?: string;
  email?: string;
  phone?: string;
  planId?: string;
  referralSource?: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as SubscriptionCheckoutBody;
    const { name, organization, email, phone, planId, referralSource } = body;

    if (!name?.trim() || !email?.trim() || !planId?.trim()) {
      return NextResponse.json(
        { error: 'Name, email, and plan selection are required.' },
        { status: 400 },
      );
    }

    if (!/\S+@\S+\.\S+/.test(email)) {
      return NextResponse.json(
        { error: 'A valid email address is required.' },
        { status: 400 },
      );
    }

    const preview = process.env.VERCEL_ENV === 'preview';
    if (!preview && !process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { error: 'Payment processing is not yet configured. Please contact us directly.' },
        { status: 503 },
      );
    }

    const offer = resolveCheckoutOffer(planId.trim());
    if (!offer || offer.kind !== 'subscription' || !isCheckoutOfferPurchasable(offer)) {
      return NextResponse.json(
        { error: 'Invalid or unavailable subscription plan.' },
        { status: 400 },
      );
    }

    const testKey = process.env.STRIPE_TEST_SECRET_KEY?.trim() || '';
    const certification = preview && offer.id.startsWith('amplifi_');
    if (preview) {
      if (!certification || !isolatedCertification() || !/^(sk|rk)_test_/.test(testKey)
          || !process.env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET?.trim().startsWith('whsec_')
          || !/^ea-amplifi-cert-[a-z0-9-]+@example\.com$/i.test(email.trim())
          || !(await certificationStoreReady())) {
        return NextResponse.json({ error: 'Preview checkout requires isolated storage, test webhook, and a reserved certification identity.' }, { status: 503 });
      }
    }

    const stripePriceId = certification ? undefined : process.env[offer.stripePriceEnvKey];
    if (!stripePriceId && !offer.allowInlineStripePrice) {
      return NextResponse.json(
        {
          error:
            'This plan is not yet available for online purchase. Please contact us to arrange billing.',
        },
        { status: 503 },
      );
    }

    const baseUrl = certification ? CERT_ORIGIN : (process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000');
    const stripe = certification ? new Stripe(testKey) : getStripe();
    if (certification && (await stripe.balance.retrieve()).livemode !== false) {
      return NextResponse.json({ error: 'Stripe test mode could not be verified.' }, { status: 503 });
    }
    const interval = offer.interval ?? 'month';

    const commerceMeta = buildCommerceCheckoutMetadata(offer, {
      clientName: name.trim(),
      organization: organization?.trim() ?? '',
      phone: phone?.trim() ?? '',
      referralSource: referralSource?.trim() ?? '',
      clientEmail: email.trim().toLowerCase(),
      ...(certification ? { eaCertification: 'amplifi-20261208' } : {}),
    });

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'subscription',
      payment_method_types: ['card'],
      allow_promotion_codes: !certification,
      line_items: [
        stripePriceId
          ? { price: stripePriceId, quantity: 1 }
          : {
              price_data: {
                currency: 'usd',
                unit_amount: offer.priceCents,
                recurring: { interval },
                product_data: {
                  name: offer.displayName,
                  description: offer.description,
                },
              },
              quantity: 1,
            },
      ],
      customer_email: email.trim(),
      subscription_data: {
        ...(offer.trialDays && offer.trialDays > 0
          ? { trial_period_days: offer.trialDays }
          : {}),
        metadata: {
          planId: offer.id,
          packageName: offer.airtablePackageName,
          commerceOfferId: offer.id,
          clientEmail: email.trim().toLowerCase(),
          clientName: name.trim(),
          organization: organization?.trim() ?? '',
          ...(certification ? { eaCertification: 'amplifi-20261208' } : {}),
        },
      },
      metadata: commerceMeta,
      success_url: `${baseUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&type=subscription&plan=${encodeURIComponent(offer.id)}`,
      cancel_url: `${baseUrl}/checkout/cancel`,
    };

    const session = await stripe.checkout.sessions.create(sessionParams);

    if (!session.url) {
      return NextResponse.json(
        { error: 'Failed to create checkout session.' },
        { status: 500 },
      );
    }

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error('Subscription checkout error:', err);
    return NextResponse.json({ error: 'Checkout could not be created.' }, { status: 500 });
  }
}
