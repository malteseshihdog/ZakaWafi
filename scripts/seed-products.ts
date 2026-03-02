/**
 * ZakaWafi — Stripe Product Seeder
 * Run: npx tsx scripts/seed-products.ts
 *
 * Creates Pro ($29/mo) and Ultra ($99/mo) subscription products in Stripe.
 * Webhooks automatically sync them to the stripe.products / stripe.prices tables.
 */
import { getUncachableStripeClient } from "../server/stripeClient";

async function seedProducts() {
  const stripe = await getUncachableStripeClient();

  const plans = [
    {
      name: "ZakaWafi Pro",
      description: "Unlimited Web, Mobile & 3D apps with Fastlane CI/CD and GitHub integration.",
      price: 2900,
      tier: "pro",
    },
    {
      name: "ZakaWafi Ultra",
      description: "Full automation at scale with 4K Streaming, eSIM, dedicated CEO Agent, and SLA 99.9%.",
      price: 9900,
      tier: "ultra",
    },
  ];

  for (const plan of plans) {
    // Check if product already exists
    const existing = await stripe.products.search({ query: `name:'${plan.name}'` });
    if (existing.data.length > 0) {
      console.log(`✓ "${plan.name}" already exists — skipping`);
      continue;
    }

    const product = await stripe.products.create({
      name: plan.name,
      description: plan.description,
      metadata: { tier: plan.tier, app: "zakawafi" },
    });

    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: plan.price,
      currency: "usd",
      recurring: { interval: "month" },
      metadata: { tier: plan.tier },
    });

    console.log(`✓ Created: ${plan.name}`);
    console.log(`  Product ID: ${product.id}`);
    console.log(`  Price ID:   ${price.id}  ($${plan.price / 100}/mo)`);
    console.log();
  }

  console.log("Done! Set these price IDs in your environment:");
  console.log("  STRIPE_PRICE_PRO=price_...");
  console.log("  STRIPE_PRICE_ULTRA=price_...");
}

seedProducts().catch(console.error);
