import { getStripeSync } from "./stripeClient";
import { findUserById, updateUser } from "./services/authService";
import { agentBus } from "./services/agentEvents";
import { db } from "./db";
import { sql } from "drizzle-orm";

export class WebhookHandlers {
  static async processWebhook(payload: Buffer, signature: string): Promise<void> {
    if (!Buffer.isBuffer(payload)) {
      throw new Error(
        "Stripe webhook: payload must be a Buffer. " +
          "Ensure webhook route is registered BEFORE app.use(express.json())."
      );
    }
    const sync = await getStripeSync();
    await sync.processWebhook(payload, signature);
  }

  // After stripe-replit-sync syncs, update our users table from stripe.subscriptions
  static async syncUserTierFromStripe(customerId: string): Promise<void> {
    try {
      const result = await db.execute(sql`
        SELECT s.id, s.status, s.metadata
        FROM stripe.subscriptions s
        JOIN stripe.customers c ON c.id = s.customer
        WHERE c.id = ${customerId}
        ORDER BY s.created DESC
        LIMIT 1
      `);
      if (!result.rows.length) return;
      const sub = result.rows[0] as any;
      const tier = sub.metadata?.tier || "pro";

      // Find user with this stripe customer id
      const userResult = await db.execute(sql`
        SELECT id FROM users WHERE stripe_customer_id = ${customerId} LIMIT 1
      `);
      if (!userResult.rows.length) return;
      const userId = (userResult.rows[0] as any).id;

      await updateUser(userId, {
        subscriptionTier: tier,
        subscriptionStatus: sub.status,
        stripeSubscriptionId: sub.id,
      });
      agentBus.log("System", `User ${userId} tier updated to ${tier} (${sub.status})`, "success");
    } catch (e) {
      console.error("syncUserTierFromStripe error:", e);
    }
  }
}
