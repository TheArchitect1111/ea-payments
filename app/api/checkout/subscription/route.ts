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

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('diagnostic') === 'stripe-test') {
    if (process.env.VERCEL_ENV !== 'preview') {
      return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    }
    const key = process.env.STRIPE_TEST_SECRET_KEY?.trim();
    const testKey = Boolean(key && /^(sk|rk)_test_/.test(key));
    const generalKey = process.env.STRIPE_SECRET_KEY?.trim();
    const generalMode = generalKey && /^(sk|rk)_test_/.test(generalKey) ? 'test'
      : generalKey && /^(sk|rk)_live_/.test(generalKey) ? 'live' : 'unverified';
    const webhookConfigured = Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim());
    let testApi = false;
    if (key && testKey) {
      try {
        const balance = await new Stripe(key).balance.retrieve();
        testApi = balance.livemode === false;
      } catch {
        // Never return provider errors, credentials, account identifiers, or balances.
      }
    }
    return NextResponse.json({ testKey, testApi, generalMode, webhookConfigured }, {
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

    if (!process.env.STRIPE_SECRET_KEY) {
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

    if (process.env.VERCEL_ENV === 'preview' && offer.id.startsWith('amplifi_')) {
      // Preview must not use a general Stripe key or provision customers through
      // a potentially shared production webhook or persistence backend.
      return NextResponse.json({ error: 'Amplifi Preview checkout is blocked until isolated test fulfillment is configured.' }, { status: 503 });
    }

    const stripePriceId = process.env[offer.stripePriceEnvKey];
    if (!stripePriceId && !offer.allowInlineStripePrice) {
      return NextResponse.json(
        {
          error:
            'This plan is not yet available for online purchase. Please contact us to arrange billing.',
        },
        { status: 503 },
      );
    }

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000';
    const stripe = getStripe();
    const interval = offer.interval ?? 'month';

    const commerceMeta = buildCommerceCheckoutMetadata(offer, {
      clientName: name.trim(),
      organization: organization?.trim() ?? '',
      phone: phone?.trim() ?? '',
      referralSource: referralSource?.trim() ?? '',
      clientEmail: email.trim().toLowerCase(),
    });

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'subscription',
      payment_method_types: ['card'],
      allow_promotion_codes: true,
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
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: `Checkout failed: ${msg}` }, { status: 500 });
  }
}
