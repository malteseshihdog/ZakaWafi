import Stripe from "stripe";

export function isStripeConfigured(): boolean {
  return !!process.env.STRIPE_SECRET_KEY;
}

function getStripe(): Stripe | null {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2025-05-28.basil" });
}

// Stripe price IDs — set these after creating products in Stripe Dashboard
// or via STRIPE_PRICE_PRO and STRIPE_PRICE_ULTRA env vars
export const STRIPE_PRICES = {
  pro: process.env.STRIPE_PRICE_PRO || "price_pro_placeholder",
  ultra: process.env.STRIPE_PRICE_ULTRA || process.env.STRIPE_PRICE_ENTERPRISE || "price_ultra_placeholder",
};

export async function createOrGetStripeCustomer(userId: string, email: string, name: string): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const customer = await stripe.customers.create({ email, name, metadata: { userId } });
  return customer.id;
}

export async function createCheckoutSession(opts: {
  customerId: string;
  priceId: string;
  userId: string;
  tier: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.checkout.sessions.create({
    customer: opts.customerId,
    mode: "subscription",
    payment_method_types: ["card"],
    line_items: [{ price: opts.priceId, quantity: 1 }],
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    metadata: { userId: opts.userId, tier: opts.tier },
    subscription_data: { metadata: { userId: opts.userId, tier: opts.tier } },
  });
  return session.url;
}

export async function createPortalSession(customerId: string, returnUrl: string): Promise<string | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: returnUrl,
  });
  return session.url;
}

export async function getSubscription(subscriptionId: string): Promise<Stripe.Subscription | null> {
  const stripe = getStripe();
  if (!stripe) return null;
  return stripe.subscriptions.retrieve(subscriptionId);
}

export async function constructWebhookEvent(payload: string | Buffer, sig: string): Promise<Stripe.Event | null> {
  const stripe = getStripe();
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return null;
  try {
    return stripe.webhooks.constructEvent(payload, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return null;
  }
}
