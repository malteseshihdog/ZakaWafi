import type { Request, Response, NextFunction } from "express";
import { findUserById } from "../services/authService";
import { TIER_RANK } from "@shared/schema";
import type { SubscriptionTier } from "@shared/schema";

/**
 * requireTier(minTier) — Express middleware that blocks access if the
 * authenticated user's subscription tier is below minTier.
 * Always requires authentication first (returns 401 if not logged in).
 */
export function requireTier(minTier: SubscriptionTier) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.session.userId) {
      return res.status(401).json({
        error: "Authentication required",
        code: "UNAUTHENTICATED",
      });
    }

    const user = await findUserById(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: "User not found", code: "UNAUTHENTICATED" });
    }

    const userRank = TIER_RANK[user.subscriptionTier as SubscriptionTier] ?? 0;
    const requiredRank = TIER_RANK[minTier] ?? 0;

    if (userRank < requiredRank) {
      return res.status(403).json({
        error: `This feature requires the ${minTier.charAt(0).toUpperCase() + minTier.slice(1)} plan or higher.`,
        code: "SUBSCRIPTION_REQUIRED",
        requiredTier: minTier,
        currentTier: user.subscriptionTier,
        upgradeUrl: "/pricing",
      });
    }

    next();
  };
}
