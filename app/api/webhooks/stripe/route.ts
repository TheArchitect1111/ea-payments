import { fulfillPortableAmandaSession } from '@/lib/portal-universal/bricks/amanda/stripe';
import { NextRequest } from 'next/server';
import Stripe from 'stripe';
import { getStripe } from '@/lib/stripe';
import {
  createOrUpdateClientRecord,
  getProposalByRecordId,
  updateProposal,
} from '@/lib/airtable';
import type { AirtablePackage, ProposalWithAssessment } from '@/lib/airtable';
import { getCatalogItem } from '@/lib/catalog';
import { buildPackageFulfillmentPlan } from '@/lib/package-fulfillment';
import { resolveCheckoutOffer } from '@/lib/platform/payments-bridge';
import {
  sendWelcomeEmail,
  sendAdminNotification,
  sendPaymentConfirmationEmail,
} from '@/lib/email';
import { createOpportunityRecord } from '@/lib/partner-network';
import { fireOnboardingWebhook } from '@/lib/make-webhooks';
import { emitPulseEvent } from '@/lib/pulse-bus';
import { isLaunchVerificationSession } from '@/lib/launch-verification';
import { handleLaunchVerificationPayment } from '@/lib/launch-verification-flow';
import { lifecycleForPaidClient } from '@/lib/client-lifecycle';
import { getSubscriptionPlan, type SubscriptionPlanId } from '@/lib/subscription-catalog';
import {
  applySubscriptionEntitlements,
  handleInvoicePaid,
  handleSubscriptionLifecycle,
  persistSubscriptionBilling,
  resolveOrganizationIdForSubscription,
} from '@/lib/subscription-sync';
import { DEFAULT_PORTAL_CONFIG, fulfillPaidClient } from '@/lib/fulfill-paid-client';
import { createPortalAccess } from '@/lib/portal-access';
import { ensureOrganizationForPortal, getOrganizationById, findOrganizationByStripeCustomerId } from '@/lib/organizations';
import { ensureOwnerMembership } from '@/lib/memberships';
import { listEntitlementsForOrg } from '@/lib/entitlements';
import { platformQuery, escapeAirtableString } from '@/lib/platform-store';
import { getClientByRecordId } from '@/lib/airtable';
import { ensurePackageEntitlements } from '@/lib/modules/portal-modules';
import { provisionConnectAfterCheckout } from '@/lib/connect-provision-hook';
import { publicPortalLoginUrl } from '@/lib/ctp-portal-host';
import { CANONICAL_CTP_INTAKE_URL } from '@/lib/platform-urls';
import { fulfillAmandaCheckout, isAmandaCheckoutSession } from '@/lib/amanda-catherine/payment-fulfillment';
import { isAmandaKitSession, recordAmandaKitOrder } from '@/lib/amanda-catherine/practitioner-kit-orders';
import { notifyAmandaOwnerOfEnrollment } from '@/lib/amanda-catherine/owner-payment-notification';

export const dynamic = 'force-dynamic';

const VALID_PACKAGES: AirtablePackage[] = [
  'Capacity Assessment',
  'Capacity Blueprint',
  'Implementation Package',
  'Simplifi',
  'Launch Verification',
];

async function sendPaymentConfirmationSafely(input: {
  email: string;
  clientName: string;
  packageName: string;
  amountPaid: number;
  paymentDate: string;
  portalUrl: string;
  stripeTransactionId: string;
  context: string;
}): Promise<void> {
  try {
    const paymentResult = await sendPaymentConfirmationEmail({
      email: input.email,
      clientName: input.clientName,
      packageName: input.packageName,
      amountPaid: input.amountPaid,
      paymentDate: input.paymentDate,
      portalUrl: input.portalUrl,
      stripeTransactionId: input.stripeTransactionId,
    });
    if (!paymentResult.ok) {
      console.error(`${input.context}: payment confirmation failed:`, paymentResult.error);
      return;
    }
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'payment.confirmation_sent',
      title: `Payment confirmation sent - ${input.clientName}`,
      detail: `${input.packageName} - ${input.email}`,
      priority: 'medium',
      href: input.portalUrl,
      metadata: {
        email: input.email,
        packageName: input.packageName,
        stripeTransactionId: input.stripeTransactionId,
      },
    });
  } catch (err) {
    console.error(`${input.context}: payment confirmation threw:`, err);
  }
}

async function emitPortalProvisioned(input: {
  clientName: string;
  email: string;
  packageName: string;
  portalSlug?: string;
  portalLoginUrl: string;
  clientRecordId?: string;
  stripeSessionId: string;
}): Promise<void> {
  if (!input.portalSlug && !input.clientRecordId) return;
  await emitPulseEvent({
    product: 'ea-platform',
    type: 'portal.provisioned',
    title: `Portal provisioned - ${input.clientName}`,
    detail: input.portalSlug
      ? `${input.portalSlug} - ${input.packageName}`
      : input.packageName,
    priority: 'high',
    href: input.portalLoginUrl,
    tenantId: input.portalSlug,
    objectId: input.clientRecordId,
    metadata: {
      email: input.email,
      packageName: input.packageName,
      stripeSessionId: input.stripeSessionId,
    },
  });
}

async function emitOnboardingStarted(input: {
  clientName: string;
  email: string;
  packageName: string;
  portalSlug?: string;
  portalLoginUrl: string;
  clientRecordId?: string;
  stripeSessionId: string;
}): Promise<void> {
  await emitPulseEvent({
    product: 'ea-platform',
    type: 'onboarding.started',
    title: `Onboarding started - ${input.clientName}`,
    detail: `${input.packageName} - customer success workflow active`,
    priority: 'high',
    href: input.portalLoginUrl,
    tenantId: input.portalSlug,
    objectId: input.clientRecordId,
    metadata: {
      email: input.email,
      packageName: input.packageName,
      stripeSessionId: input.stripeSessionId,
    },
  });
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get('stripe-signature') ?? '';

  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'ea/amplifi-certification-20261208') {
    return handleCertificationWebhook(body, sig);
  }

  // Consolidated candidate has no independently verified isolated Stripe destination yet.
  if (process.env.VERCEL_ENV === 'preview' && ['ea/bricks-launch-run1-20261208', 'ea/final-release-preview-20261205'].includes(process.env.VERCEL_GIT_COMMIT_REF ?? '')) {
    return new Response('Consolidated preview payment webhook is disabled pending isolation certification.', { status: 503 });
  }

  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    console.error('STRIPE_WEBHOOK_SECRET not set.');
    return new Response('Webhook not configured.', { status: 500 });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    console.error('STRIPE_SECRET_KEY not set.');
    return new Response('Stripe not configured.', { status: 500 });
  }

  let event: Stripe.Event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Signature verification failed';
    console.error('Webhook signature error:', msg);
    return new Response(`Webhook error: ${msg}`, { status: 400 });
  }

  switch (event.type) {
    case 'checkout.session.completed':
      await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
      break;
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await handleSubscriptionLifecycle(
        event.data.object as Stripe.Subscription,
        event.type,
      );
      break;
    case 'invoice.paid':
      await handleInvoicePaid(event.data.object as Stripe.Invoice);
      break;
    case 'invoice.payment_failed':
      await handleInvoicePaymentFailed(event.data.object as Stripe.Invoice);
      break;
    default:
      break;
  }

  return Response.json({ received: true });
}

async function handleCertificationWebhook(body: string, signature: string): Promise<Response> {
  const sandboxBase = 'appS4r4NJnH5rntzg';
  const key = process.env.STRIPE_TEST_SECRET_KEY?.trim() || '';
  const secret = process.env.AMPLIFI_TEST_STRIPE_WEBHOOK_SECRET?.trim() || '';
  if (process.env.AIRTABLE_PAYMENTS_BASE_ID?.trim() !== sandboxBase
      || process.env.AIRTABLE_PLATFORM_BASE_ID?.trim() !== sandboxBase
      || !/^(sk|rk)_test_/.test(key) || !secret.startsWith('whsec_')) {
    return new Response('Certification environment not configured.', {status:503});
  }
  const stripe = new Stripe(key);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, signature, secret);
  } catch {
    return new Response('Invalid webhook signature.', {status:400});
  }
  if (event.livemode !== false) return new Response('Live events prohibited.', {status:403});
  try {
    if (event.type === 'checkout.session.completed') {
      const session = await stripe.checkout.sessions.retrieve((event.data.object as Stripe.Checkout.Session).id);
      const meta = session.metadata ?? {};
      if (session.livemode !== false || meta.eaCertification !== 'amplifi-20261208'
          || !/^ea-amplifi-cert-[a-z0-9-]+@example\.com$/i.test(meta.clientEmail || '')
          || !meta.planId?.startsWith('amplifi_') || session.mode !== 'subscription') {
        return new Response('Non-certification event ignored.', {status:200});
      }
      if (session.status !== 'complete' || !['paid','no_payment_required'].includes(session.payment_status)
          || typeof session.subscription !== 'string') return new Response('Checkout not complete.', {status:409});
      const subscription = await stripe.subscriptions.retrieve(session.subscription);
      if (subscription.livemode !== false || subscription.metadata.eaCertification !== 'amplifi-20261208'
          || subscription.metadata.planId !== meta.planId
          || subscription.customer !== session.customer || !['active','trialing'].includes(subscription.status)) {
        return new Response('Subscription verification failed.', {status:409});
      }
      await handleSubscriptionCheckoutCompleted(session, subscription.status);
    } else if (['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type)) {
      const subscription = await stripe.subscriptions.retrieve((event.data.object as Stripe.Subscription).id);
      if (subscription.livemode !== false || subscription.metadata.eaCertification !== 'amplifi-20261208') {
        return new Response('Non-certification event ignored.', {status:200});
      }
      const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
      const org = await findOrganizationByStripeCustomerId(customerId);
      const plan = getSubscriptionPlan(subscription.metadata.planId);
      if (org && plan && org.stripeSubscriptionId === subscription.id) {
        await persistSubscriptionBilling(org.id, {stripeCustomerId:customerId,stripeSubscriptionId:subscription.id,planId:plan.id,status:subscription.status});
        await applySubscriptionEntitlements(org.id,plan.id,subscription.status);
        const persisted = await getOrganizationById(org.id);
        if (persisted?.subscriptionStatus !== subscription.status || persisted.subscriptionPlanId !== plan.id) throw new Error('Subscription state not durable');
      }
    }
    return Response.json({received:true});
  } catch {
    // Return retryable failure without credentials, customer data or provider details.
    return new Response('Certification fulfillment failed.', {status:503});
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  const meta = session.metadata ?? {};

  if (await fulfillPortableAmandaSession(session)) return;

  if (isAmandaKitSession(session)) {
    const result = await recordAmandaKitOrder(session);
    if (!result.ok) throw new Error(result.error);
    return;
  }

  if (isAmandaCheckoutSession(session)) {
    const result = await fulfillAmandaCheckout(session, 'webhook');
    if (!result.ok) {
      console.error('[amanda-payment] webhook fulfillment failed', session.id, result.error);
      return;
    }
    const ownerNotice = await notifyAmandaOwnerOfEnrollment(session);
    if (!ownerNotice.ok) {
      console.error('[amanda-payment] owner notification failed', session.id, ownerNotice.error);
    }
    return;
  }

  if (meta.checkoutType === 'subscription' || session.mode === 'subscription') {
    await handleSubscriptionCheckoutCompleted(session);
    return;
  }

  if (isLaunchVerificationSession(meta as Record<string, string | undefined>)) {
    await handleLaunchVerificationPayment(session);
    return;
  }

  // Phase E: proposal-based payment. Branch early; Phase A logic is not run.
  if (meta.proposalId && meta.airtableRecordId) {
    await handleProposalPayment(session, meta.proposalId, meta.airtableRecordId, meta.paymentStage === 'deposit' ? 'deposit' : 'final');
    return;
  }

  // Phase A: fixed-package payment (existing logic unchanged below).
  const customerDetails = session.customer_details;

  const clientName = meta.clientName || customerDetails?.name || 'Unknown Client';

  const email = customerDetails?.email || session.customer_email || '';
  if (!email) {
    console.error('No email on checkout session:', session.id);
    return;
  }

  const packageName = meta.packageName as AirtablePackage | undefined;
  if (!packageName || !VALID_PACKAGES.includes(packageName)) {
    console.error('Invalid or missing packageName in session metadata:', session.id, packageName);
    return;
  }

  const amountPaid = (session.amount_total ?? 0) / 100;

  const paymentDate = session.created
    ? new Date(session.created * 1000).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const paymentReceivedAt = session.created
    ? new Date(session.created * 1000).toISOString()
    : new Date().toISOString();

  const stripeTransactionId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : (session.payment_intent as Stripe.PaymentIntent | null)?.id ?? session.id;

  const offerId = String(meta.commerceOfferId || meta.packageId || '');
  const checkoutOffer = offerId ? resolveCheckoutOffer(offerId) : null;

  const airtableResult = await createOrUpdateClientRecord({
    clientName,
    organization: meta.organization || undefined,
    email,
    phone: meta.phone || customerDetails?.phone || undefined,
    packagePurchased: packageName,
    commerceOfferId: offerId || undefined,
    amountPaid,
    paymentDate,
    stripeTransactionId,
    portalAccessStatus: 'Pending',
    onboardingStatus: 'Not Started',
    paymentReceivedAt,
    lifecycle: lifecycleForPaidClient(packageName),
  });

  if (!airtableResult.ok) {
    console.error('Airtable write failed for session', session.id, ':', airtableResult.error);
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'onboarding.blocked',
      title: `Payment received — Airtable failed for ${clientName}`,
      detail: airtableResult.error ?? 'Client record not created',
      priority: 'critical',
      href: '/admin/dashboard',
      metadata: { stripeSessionId: session.id, email },
    });
    return;
  }
  const catalogItem = meta.packageId ? getCatalogItem(meta.packageId) : undefined;
  const fulfillment = checkoutOffer
    ? buildPackageFulfillmentPlan(checkoutOffer)
    : catalogItem
      ? buildPackageFulfillmentPlan(catalogItem)
      : {
          packageId: meta.packageId || '',
          displayName: String(meta.packageDisplayName || packageName),
          fulfillmentType: String(meta.fulfillmentType || 'implementation'),
          fulfillmentLabel: String(meta.fulfillmentLabel || 'Review payment and begin onboarding.'),
          reviewRequired: meta.reviewRequired === 'true',
          intakePath: String(meta.intakePath || CANONICAL_CTP_INTAKE_URL),
          adminHref: String(meta.adminHref || '/admin/master'),
          clientExpectation: 'Your project workspace is being prepared. We will confirm the path before anything goes live.',
          firstMilestone: String(meta.firstMilestone || 'Confirm project direction.'),
        };

  const portalConfig = checkoutOffer?.portalConfig ?? catalogItem?.portalConfig;
  const portalLoginFallback =
    catalogItem?.portalLoginUrl ?? publicPortalLoginUrl();

  let tempCredentials: string | undefined;
  let portalSlug: string | undefined;
  let portalLoginUrl: string = portalLoginFallback;
  let siteUrl: string | undefined;
  let magicLoginUrl: string | undefined;
  const isWebsitePortalAuto = fulfillment.fulfillmentType === 'website-portal-auto';

  if (portalConfig && airtableResult.recordId) {
    const fulfill = await fulfillPaidClient({
      clientName,
      email,
      organization: meta.organization || undefined,
      airtableRecordId: airtableResult.recordId,
      packagePurchased: packageName,
      commerceOfferId: offerId || undefined,
      portalConfig,
      provisionWebsite: isWebsitePortalAuto,
      tagline: typeof meta.tagline === 'string' ? meta.tagline : undefined,
      industry: typeof meta.industry === 'string' ? meta.industry : undefined,
      connectIndustry: typeof meta.connectIndustry === 'string' ? meta.connectIndustry : null,
    });
    if (fulfill.ok) {
      portalSlug = fulfill.portalSlug;
      portalLoginUrl = fulfill.portalLoginUrl;
      tempCredentials = fulfill.tempCredentials;
      siteUrl = fulfill.siteUrl;
      magicLoginUrl = fulfill.magicLoginUrl;
    } else {
      console.error('Portal fulfillment failed for session', session.id, ':', fulfill.error);
    }
  }

  const referralSource = (meta.referralSource ?? '').trim();
  if (referralSource && airtableResult.recordId) {
    try {
      const oppResult = await createOpportunityRecord({
        clientName,
        packageName: packageName as string,
        referralSource,
        organization: meta.organization || undefined,
        projectValue: amountPaid,
      });
      if (!oppResult.ok) {
        console.error('Opportunity record creation failed for session', session.id, ':', oppResult.error);
      }
    } catch (err) {
      console.error('Opportunity record creation threw for session', session.id, ':', err);
    }
  }

  const paymentMethodTypes = Array.isArray(session.payment_method_types)
    ? session.payment_method_types
    : [];

  try {
    const welcomeResult = await sendWelcomeEmail({
      clientName,
      email,
      packageName: fulfillment.displayName,
      portalLoginUrl,
      tempCredentials,
      nextSteps: siteUrl
        ? `${fulfillment.clientExpectation} Your live website: ${siteUrl}`
        : fulfillment.clientExpectation,
      siteUrl,
      magicLoginUrl,
      readyNow: isWebsitePortalAuto && Boolean(siteUrl),
    });
    if (!welcomeResult.ok) {
      console.error('Welcome email failed for session', session.id, ':', welcomeResult.error);
    }
  } catch (err) {
    console.error('Welcome email threw for session', session.id, ':', err);
  }

  try {
    const adminResult = await sendAdminNotification({
      clientName,
      organization: meta.organization || undefined,
      email,
      packageName: fulfillment.displayName,
      amountPaid,
      paymentDate,
      paymentMethodTypes,
      stripeTransactionId,
      airtableRecordId: airtableResult.recordId,
    });
    if (!adminResult.ok) {
      console.error('Admin notification failed for session', session.id, ':', adminResult.error);
    }
  } catch (err) {
    console.error('Admin notification threw for session', session.id, ':', err);
  }

  await sendPaymentConfirmationSafely({
    email,
    clientName,
    packageName,
    amountPaid,
    paymentDate,
    portalUrl: portalLoginUrl,
    stripeTransactionId,
    context: `checkout session ${session.id}`,
  });

  await emitPortalProvisioned({
    clientName,
    email,
    packageName,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await fireOnboardingWebhook({
    event: 'payment.received',
    clientName,
    email,
    organization: meta.organization || undefined,
    packageName,
    packageId: fulfillment.packageId,
    packageDisplayName: fulfillment.displayName,
    fulfillmentType: fulfillment.fulfillmentType,
    fulfillmentLabel: fulfillment.fulfillmentLabel,
    reviewRequired: fulfillment.reviewRequired,
    intakePath: fulfillment.intakePath,
    adminHref: fulfillment.adminHref,
    firstMilestone: fulfillment.firstMilestone,
    amountPaid,
    paymentDate,
    stripeTransactionId,
    airtableRecordId: airtableResult.recordId,
    portalSlug,
    portalLoginUrl,
    siteUrl,
  });

  await emitOnboardingStarted({
    clientName,
    email,
    packageName,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await emitPulseEvent({
    product: 'ea-platform',
    type: 'payment.received',
    title: `Payment received — ${clientName}`,
    detail: `$${amountPaid.toFixed(2)} · ${packageName}`,
    priority: 'high',
    href: siteUrl || fulfillment.adminHref,
    objectId: airtableResult.recordId,
    metadata: {
      stripeSessionId: session.id,
      email,
      packageName,
      packageDisplayName: fulfillment.displayName,
      fulfillmentType: fulfillment.fulfillmentType,
      reviewRequired: fulfillment.reviewRequired,
    },
  });

  if (fulfillment.reviewRequired) {
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'fulfillment.review_required',
      title: `Review required - ${fulfillment.displayName}`,
      detail: `${clientName}: ${fulfillment.fulfillmentLabel}`,
      priority: 'high',
      href: fulfillment.adminHref,
      objectId: airtableResult.recordId,
      metadata: {
        stripeSessionId: session.id,
        email,
        packageId: fulfillment.packageId,
        fulfillmentType: fulfillment.fulfillmentType,
      },
    });
  } else if (isWebsitePortalAuto) {
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'fulfillment.provisioned',
      title: `Website + portal live — ${clientName}`,
      detail: siteUrl
        ? `Site ${siteUrl} · Portal ${portalLoginUrl}`
        : `Portal ${portalLoginUrl} (site provision pending)`,
      priority: 'high',
      href: siteUrl || fulfillment.adminHref,
      objectId: airtableResult.recordId,
      metadata: {
        stripeSessionId: session.id,
        email,
        packageId: fulfillment.packageId,
        fulfillmentType: fulfillment.fulfillmentType,
        portalSlug: portalSlug || '',
        siteUrl: siteUrl || '',
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Phase 3: subscription checkout + lifecycle
// ---------------------------------------------------------------------------

async function handleSubscriptionCheckoutCompleted(
  session: Stripe.Checkout.Session,
  certificationStatus?: string,
): Promise<void> {
  const meta = session.metadata ?? {};
  const planId = (meta.commerceOfferId || meta.planId || '') as SubscriptionPlanId;
  const plan = getSubscriptionPlan(planId);

  if (!plan) {
    console.error('Subscription checkout: invalid planId', session.id, planId);
    return;
  }

  const customerDetails = session.customer_details;
  const clientName = meta.clientName || customerDetails?.name || 'Unknown Client';
  const email =
    meta.clientEmail || customerDetails?.email || session.customer_email || '';

  if (!email) {
    console.error('Subscription checkout: no email', session.id);
    return;
  }

  const stripeCustomerId =
    typeof session.customer === 'string'
      ? session.customer
      : session.customer?.id ?? '';

  const stripeSubscriptionId =
    typeof session.subscription === 'string'
      ? session.subscription
      : session.subscription?.id ?? '';

  const amountPaid = (session.amount_total ?? 0) / 100;
  const paymentDate = session.created
    ? new Date(session.created * 1000).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const paymentReceivedAt = session.created
    ? new Date(session.created * 1000).toISOString()
    : new Date().toISOString();

  const prior = certificationStatus
    ? await platformQuery('Client Records', `LOWER({Email})='${escapeAirtableString(email)}'`, 2)
    : [];
  if (certificationStatus && (prior.length > 1 || prior.some(row => row.fields['Stripe Transaction ID'] !== stripeSubscriptionId))) {
    throw new Error('Certification identity already associated with a different subscription.');
  }
  const airtableResult = await createOrUpdateClientRecord({
    clientName,
    organization: meta.organization || undefined,
    email,
    phone: meta.phone || customerDetails?.phone || undefined,
    packagePurchased: plan.airtablePackageName,
    commerceOfferId: planId || undefined,
    amountPaid,
    paymentDate,
    stripeTransactionId: stripeSubscriptionId || session.id,
    portalAccessStatus: prior[0]?.fields['Portal Access Status'] === 'Active' ? 'Active' : 'Pending',
    onboardingStatus: 'Not Started',
    paymentReceivedAt,
    lifecycle: lifecycleForPaidClient(plan.airtablePackageName),
  });

  if (!airtableResult.ok) {
    if (certificationStatus) throw new Error('Certification client write failed.');
    console.error(
      'Subscription checkout: Airtable write failed',
      session.id,
      airtableResult.error,
    );
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'onboarding.blocked',
      title: `Subscription started — Airtable failed for ${clientName}`,
      detail: airtableResult.error ?? 'Client record not created',
      priority: 'critical',
      href: '/admin/dashboard',
      metadata: { stripeSessionId: session.id, email, planId },
    });
    return;
  }

  let portalSlug: string | undefined;
  let portalLoginUrl = publicPortalLoginUrl();
  let tempCredentials: string | undefined;

  if (plan.portalConfig && airtableResult.recordId) {
    try {
      const portalResult = await createPortalAccess(
        {
          clientName,
          email,
          organization: meta.organization || undefined,
          airtableRecordId: airtableResult.recordId,
        },
        plan.portalConfig,
      );

      if (portalResult.ok) {
        portalSlug = portalResult.slug;
        if (portalResult.portalLoginUrl) portalLoginUrl = portalResult.portalLoginUrl;
        if (portalResult.username && portalResult.tempPassword) {
          tempCredentials =
            `Your portal login credentials: Email: ${portalResult.username} | Temporary Password: ${portalResult.tempPassword}` +
            ' Log in using the button above. Contact us to update your password at any time.';
        }
      }
    } catch (err) {
      console.error('Subscription checkout: portal provisioning failed', session.id, err);
    }
  }

  let organizationId: string | null = null;

  if (portalSlug && airtableResult.recordId) {
    try {
      const { orgId } = await ensureOrganizationForPortal({
        portalSlug,
        name: clientName,
        clientRecordId: airtableResult.recordId,
        organizationName: meta.organization || undefined,
      });
      organizationId = orgId;

      if (stripeCustomerId && stripeSubscriptionId && !orgId.startsWith('org_')) {
        await persistSubscriptionBilling(orgId, {
          stripeCustomerId,
          stripeSubscriptionId,
          planId,
          status: certificationStatus || 'trialing',
        });
        await applySubscriptionEntitlements(orgId, planId, certificationStatus || 'trialing');
      } else if (!orgId.startsWith('org_') && !certificationStatus) {
        await ensurePackageEntitlements({
          orgId,
          packagePurchased: plan.airtablePackageName,
          commerceOfferId: planId || undefined,
          slug: portalSlug,
        });
        await provisionConnectAfterCheckout({
          portalSlug,
          organizationName: clientName,
          ownerEmail: email,
          packagePurchased: planId || plan.airtablePackageName,
          connectIndustry: typeof meta.connectIndustry === 'string' ? meta.connectIndustry : null,
        });
      }
    } catch (err) {
      console.error('Subscription checkout: org/entitlement sync failed', session.id, err);
    }
  }

  if (certificationStatus) {
    if (!portalSlug || !airtableResult.recordId || !organizationId || organizationId.startsWith('org_')) {
      throw new Error('Certification portal or organization not durable.');
    }
    const member = await ensureOwnerMembership({userEmail:email,organizationId,allowOwnerBootstrap:true});
    const [client, org, entitlements] = await Promise.all([
      getClientByRecordId(airtableResult.recordId),
      getOrganizationById(organizationId),
      listEntitlementsForOrg(organizationId),
    ]);
    if (member.role !== 'owner' || !member.membership || client?.portalSlug !== portalSlug
        || client.portalAccessStatus !== 'Active' || client.commerceOfferId !== planId
        || org?.portalSlug !== portalSlug || org.stripeSubscriptionId !== stripeSubscriptionId
        || org.subscriptionStatus !== certificationStatus || org.subscriptionPlanId !== planId
        || plan.moduleIds.some(moduleId => !entitlements.some(row => row.moduleId === moduleId && ['active','trial'].includes(row.status)))) {
      throw new Error('Certification provisioning read-back failed.');
    }
    // Certification must not invoke partner attribution, Make, email or external live workflows.
    return;
  }

  const referralSource = (meta.referralSource ?? '').trim();
  if (referralSource && airtableResult.recordId) {
    try {
      await createOpportunityRecord({
        clientName,
        packageName: plan.airtablePackageName,
        referralSource,
        organization: meta.organization || undefined,
        projectValue: amountPaid,
      });
    } catch (err) {
      console.error('Subscription checkout: opportunity record failed', session.id, err);
    }
  }

  try {
    const amplifiOnboardingLoginUrl = `${(
      process.env.NEXT_PUBLIC_BASE_URL ?? 'https://efficiencyarchitects.online'
    ).replace(/\/$/, '')}/portal/login?next=${encodeURIComponent('/amplifi/onboarding')}`;
    await sendWelcomeEmail({
      clientName,
      email,
      packageName: plan.displayName,
      portalLoginUrl: planId.startsWith('amplifi_') ? amplifiOnboardingLoginUrl : portalLoginUrl,
      tempCredentials,
      nextSteps: planId.startsWith('amplifi_')
        ? 'Sign in, complete the guided brand profile, connect your approved social channels, and create your first campaign.'
        : undefined,
      platformName: planId.startsWith('amplifi_') ? 'Amplifi by Efficiency Architects' : undefined,
    });
  } catch (err) {
    console.error('Subscription checkout: welcome email failed', session.id, err);
  }

  try {
    await sendAdminNotification({
      clientName,
      organization: meta.organization || undefined,
      email,
      packageName: plan.displayName,
      amountPaid,
      paymentDate,
      paymentMethodTypes: session.payment_method_types ?? [],
      stripeTransactionId: stripeSubscriptionId || session.id,
      airtableRecordId: airtableResult.recordId,
    });
  } catch (err) {
    console.error('Subscription checkout: admin notification failed', session.id, err);
  }

  await sendPaymentConfirmationSafely({
    email,
    clientName,
    packageName: plan.displayName,
    amountPaid,
    paymentDate,
    portalUrl: portalLoginUrl,
    stripeTransactionId: stripeSubscriptionId || session.id,
    context: `subscription checkout ${session.id}`,
  });

  await emitPortalProvisioned({
    clientName,
    email,
    packageName: plan.displayName,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await fireOnboardingWebhook({
    event: 'payment.received',
    clientName,
    email,
    organization: meta.organization || undefined,
    packageName: plan.displayName,
    amountPaid,
    paymentDate,
    stripeTransactionId: stripeSubscriptionId || session.id,
    airtableRecordId: airtableResult.recordId,
    portalSlug,
    portalLoginUrl,
  });

  await emitOnboardingStarted({
    clientName,
    email,
    packageName: plan.displayName,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await emitPulseEvent({
    product: 'ea-platform',
    type: 'subscription.started',
    title: `Subscription started — ${clientName}`,
    detail: `${plan.displayName}${plan.trialDays ? ` · ${plan.trialDays}-day trial` : ''}`,
    priority: 'high',
    href: portalSlug ? `/portal/${portalSlug}` : '/admin/dashboard',
    tenantId: portalSlug,
    metadata: {
      stripeSessionId: session.id,
      stripeSubscriptionId: stripeSubscriptionId || '',
      planId,
      organizationId: organizationId ?? '',
      email,
    },
  });
}

async function handleInvoicePaymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const customerId =
    typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? '';

  const organizationId = await resolveOrganizationIdForSubscription({
    stripeCustomerId: customerId,
  });

  if (!organizationId || organizationId.startsWith('org_')) return;

  await emitPulseEvent({
    product: 'ea-platform',
    type: 'subscription.invoice.failed',
    title: `Invoice payment failed — ${organizationId}`,
    detail: invoice.id ?? 'unknown invoice',
    priority: 'high',
    href: '/admin/dashboard',
    metadata: { invoiceId: invoice.id, customerId },
  });
}

// ---------------------------------------------------------------------------
// Phase E: proposal-based payment handling (E9 + E10)
// ---------------------------------------------------------------------------

async function handleProposalPayment(
  session: Stripe.Checkout.Session,
  proposalId: string,
  proposalRecordId: string,
  paymentStage: 'deposit' | 'final'
): Promise<void> {
  // 1. Fetch the full Proposal record (with linked Assessment data).
  let proposal: ProposalWithAssessment | null = null;
  try {
    proposal = await getProposalByRecordId(proposalRecordId);
    if (!proposal) {
      console.error(
        `handleProposalPayment [${proposalId}]: proposal record ${proposalRecordId} not found in Airtable.`
      );
    }
  } catch (err) {
    console.error(`handleProposalPayment [${proposalId}]: getProposalByRecordId threw:`, err);
  }

  // 2. Verify the stored Stripe Session ID matches this event.
  // E8 writes the session ID before redirecting; log a warning if they diverge.
  if (proposal?.stripeSessionId && proposal.stripeSessionId !== session.id) {
    console.warn(
      `handleProposalPayment [${proposalId}]: session ID mismatch.` +
        ` Stored: ${proposal.stripeSessionId}, received: ${session.id}. Proceeding.`
    );
  }

  // Derive values for the Client Record and email from the proposal (fallback to
  // session data if the proposal fetch failed).
  const clientName =
    proposal?.contactName || session.customer_details?.name || 'Unknown Client';
  const email =
    proposal?.email ||
    session.customer_details?.email ||
    session.customer_email ||
    '';
  const businessName = proposal?.businessName ?? '';
  const packageLabel =
    proposal?.projectTypeLabel || proposal?.recommendedProjectType || 'Implementation Package';
  const amountPaid = proposal?.recommendedFee ?? (session.amount_total ?? 0) / 100;
  const paymentDate = session.created
    ? new Date(session.created * 1000).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const paymentReceivedAt = session.created
    ? new Date(session.created * 1000).toISOString()
    : new Date().toISOString();
  const stripeTransactionId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : (session.payment_intent as Stripe.PaymentIntent | null)?.id ?? session.id;

  if (paymentStage === 'deposit') {
    try {
      await updateProposal(proposalRecordId, { paymentStatus: 'Deposit Paid' });
    } catch (err) {
      console.error(`handleProposalPayment [${proposalId}]: deposit status update failed:`, err);
    }
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'payment.deposit_received',
      title: `Project deposit received - ${businessName || clientName}`,
      detail: `$${((session.amount_total ?? 25000) / 100).toLocaleString()} deposit - ${proposalId}`,
      priority: 'high',
      href: '/admin/ctp',
      metadata: { proposalId, email, stripeSessionId: session.id },
    });
    await sendPaymentConfirmationSafely({
      email,
      clientName,
      packageName: `${packageLabel} - Project Deposit`,
      amountPaid: (session.amount_total ?? 25000) / 100,
      paymentDate,
      portalUrl: publicPortalLoginUrl(),
      stripeTransactionId,
      context: `proposal deposit ${proposalId}`,
    });
    return;
  }

  // Final payment is the only payment that marks the proposal paid and unlocks fulfillment.
  try {
    const statusResult = await updateProposal(proposalRecordId, { status: 'Approved & Paid' });
    if (!statusResult.ok) console.error(`handleProposalPayment [${proposalId}]: status update failed:`, statusResult.error);
  } catch (err) {
    console.error(`handleProposalPayment [${proposalId}]: status update threw:`, err);
  }
  try {
    const paymentStatusResult = await updateProposal(proposalRecordId, { paymentStatus: 'Paid' });
    if (!paymentStatusResult.ok) console.error(`handleProposalPayment [${proposalId}]: payment status update failed:`, paymentStatusResult.error);
  } catch (err) {
    console.error(`handleProposalPayment [${proposalId}]: payment status update threw:`, err);
  }

  // 5. Create a Client Record so the client can access the portal.
  const airtableResult = await createOrUpdateClientRecord({
    clientName,
    organization: businessName || undefined,
    email,
    packagePurchased: 'Implementation Package',
    amountPaid,
    paymentDate,
    stripeTransactionId,
    portalAccessStatus: 'Pending',
    onboardingStatus: 'Not Started',
    paymentReceivedAt,
    lifecycle: lifecycleForPaidClient('Implementation Package'),
  });

  if (!airtableResult.ok) {
    console.error(
      `handleProposalPayment [${proposalId}]: createOrUpdateClientRecord failed:`,
      airtableResult.error
    );
    await emitPulseEvent({
      product: 'ea-platform',
      type: 'onboarding.blocked',
      title: `Proposal paid — Airtable failed for ${clientName}`,
      detail: airtableResult.error ?? 'Client record not created',
      priority: 'critical',
      href: '/admin/proposals',
      metadata: { proposalId, stripeSessionId: session.id, email },
    });
    return;
  }

  // 6. Shared fulfill path (portal + entitlements + Connect + site) — parity with /buy starter.
  let portalLoginUrl = publicPortalLoginUrl();
  let portalSlug: string | undefined;
  let tempCredentials: string | undefined;
  let siteUrl: string | undefined;
  let magicLoginUrl: string | undefined;

  if (airtableResult.ok && airtableResult.recordId) {
    const fulfill = await fulfillPaidClient({
      clientName,
      email,
      organization: businessName || undefined,
      airtableRecordId: airtableResult.recordId,
      packagePurchased: 'Implementation Package',
      commerceOfferId: 'website_portal_starter',
      portalConfig: DEFAULT_PORTAL_CONFIG,
      provisionWebsite: true,
    });
    if (fulfill.ok) {
      portalSlug = fulfill.portalSlug;
      portalLoginUrl = fulfill.portalLoginUrl;
      tempCredentials = fulfill.tempCredentials;
      siteUrl = fulfill.siteUrl;
      magicLoginUrl = fulfill.magicLoginUrl;
    } else {
      console.error(
        `handleProposalPayment [${proposalId}]: fulfillPaidClient failed:`,
        fulfill.error,
      );
    }
  }

  // 6b. Project State Engine — payment is the ONLY Agreement→Design authority.
  try {
    const { getCtpSubmissionByProposalId, applyProjectEvidenceToSubmission } = await import(
      '@/lib/ctp-submissions'
    );
    const { isAuthoritativeProposalId } = await import('@/lib/project-state-engine');
    const ctp = await getCtpSubmissionByProposalId(proposalId);
    if (ctp) {
      const kinds: Array<
        'proposal.ready' | 'payment.completed' | 'portal.bound' | 'discovery.complete'
      > = ['payment.completed'];
      if (isAuthoritativeProposalId(proposalId)) kinds.unshift('proposal.ready');
      if (ctp.portalSlug || portalSlug) kinds.push('portal.bound', 'discovery.complete');
      await applyProjectEvidenceToSubmission(ctp.id, kinds);
    }
  } catch (err) {
    console.error(`handleProposalPayment [${proposalId}]: project state evidence failed:`, err);
  }

  // 7. Send welcome email to the new client (E10).
  try {
    const welcomeResult = await sendWelcomeEmail({
      clientName,
      email,
      packageName: packageLabel,
      portalLoginUrl,
      tempCredentials,
      nextSteps: siteUrl
        ? `Your website and client portal are live. Your live website: ${siteUrl}`
        : undefined,
      siteUrl,
      magicLoginUrl,
      readyNow: Boolean(siteUrl),
    });
    if (!welcomeResult.ok) {
      console.error(
        `handleProposalPayment [${proposalId}]: sendWelcomeEmail failed:`,
        welcomeResult.error
      );
    }
  } catch (err) {
    console.error(`handleProposalPayment [${proposalId}]: sendWelcomeEmail threw:`, err);
  }

  await sendPaymentConfirmationSafely({
    email,
    clientName,
    packageName: packageLabel,
    amountPaid,
    paymentDate,
    portalUrl: portalLoginUrl,
    stripeTransactionId,
    context: `proposal payment ${proposalId}`,
  });

  await emitPortalProvisioned({
    clientName,
    email,
    packageName: packageLabel,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await fireOnboardingWebhook({
    event: 'payment.received',
    clientName,
    email,
    organization: businessName || undefined,
    packageName: packageLabel,
    amountPaid,
    paymentDate,
    stripeTransactionId,
    airtableRecordId: airtableResult.recordId,
    portalSlug,
    portalLoginUrl,
  });

  await emitOnboardingStarted({
    clientName,
    email,
    packageName: packageLabel,
    portalSlug,
    portalLoginUrl,
    clientRecordId: airtableResult.recordId,
    stripeSessionId: session.id,
  });

  await emitPulseEvent({
    product: 'ea-platform',
    type: 'payment.received',
    title: `Proposal paid — ${clientName}`,
    detail: `$${amountPaid.toFixed(2)} · ${packageLabel}`,
    priority: 'high',
    href: '/admin/proposals',
    objectId: airtableResult.recordId,
    metadata: { proposalId, stripeSessionId: session.id, email },
  });
}
