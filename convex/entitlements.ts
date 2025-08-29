import { v } from "convex/values";
import { query, mutation, action } from "./_generated/server";
import { api } from "./_generated/api";
import { nanoid } from "nanoid";

// Entitlement types and durations
const ENTITLEMENT_CONFIG = {
  premium: {
    duration: 30 * 24 * 60 * 60 * 1000, // 30 days in milliseconds
    wldCost: 1, // 1 WLD on Optimism
  },
  daily: {
    duration: 24 * 60 * 60 * 1000, // 24 hours in milliseconds
    wldCost: 0.1, // 0.1 WLD for daily access
  },
};

// Generate unique action ID for entitlement actions
function generateEntitlementActionId(): string {
  return `entitlement_${Date.now()}_${nanoid(8)}`;
}

// Query to check user's current entitlements
export const checkUserEntitlement = query({
  args: { 
    userId: v.string(),
    type: v.optional(v.union(v.literal("premium"), v.literal("daily"))),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    
    let query = ctx.db
      .query("entitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.userId));
    
    const entitlements = await query.collect();
    
    // Filter active entitlements
    const activeEntitlements = entitlements.filter(entitlement => 
      entitlement.granted && 
      entitlement.expiresAt > now &&
      (!args.type || entitlement.type === args.type)
    );
    
    if (args.type) {
      const typeEntitlement = activeEntitlements.find(e => e.type === args.type);
      return {
        hasEntitlement: !!typeEntitlement,
        expiresAt: typeEntitlement?.expiresAt,
        daysRemaining: typeEntitlement ? Math.ceil((typeEntitlement.expiresAt - now) / (24 * 60 * 60 * 1000)) : 0,
      };
    }
    
    return {
      premium: activeEntitlements.find(e => e.type === "premium"),
      daily: activeEntitlements.find(e => e.type === "daily"),
      hasAnyActive: activeEntitlements.length > 0,
    };
  },
});

// Action to verify WLD payment and grant entitlement
export const verifyPayment = action({
  args: {
    userId: v.string(),
    entitlementType: v.union(v.literal("premium"), v.literal("daily")),
    paymentData: v.object({
      txHash: v.string(),
      amount: v.number(),
      from: v.string(),
      to: v.string(),
      blockNumber: v.optional(v.number()),
    }),
  },
  handler: async (ctx, args): Promise<{
    success: boolean;
    entitlementId?: any;
    actionId: string;
    expiresAt: number;
    message: string;
  }> => {
    const config = ENTITLEMENT_CONFIG[args.entitlementType];
    
    // Validate payment amount
    if (args.paymentData.amount < config.wldCost) {
      throw new Error(`Insufficient payment. Required: ${config.wldCost} WLD, Received: ${args.paymentData.amount} WLD`);
    }
    
    // Check if this transaction has already been processed
    const existingEntitlement = await ctx.runQuery(api.entitlements.getEntitlementByTxHash, {
      txHash: args.paymentData.txHash,
    });
    
    if (existingEntitlement) {
      throw new Error("Payment has already been processed");
    }
    
    // TODO: In production, verify the transaction on Optimism blockchain
    // This would include checking:
    // - Transaction exists and is confirmed
    // - Correct amount was sent
    // - Payment was sent to correct address
    // - Transaction hasn't been used before
    
    // For now, we'll assume the payment is valid
    const actionId = generateEntitlementActionId();
    const now = Date.now();
    const expiresAt = now + config.duration;
    
    // Grant the entitlement
    const entitlementId: any = await ctx.runMutation(api.entitlements.grantEntitlement, {
      userId: args.userId,
      type: args.entitlementType,
      expiresAt,
      wldTransactionHash: args.paymentData.txHash,
      actionId,
    });
    
    return {
      success: true,
      entitlementId,
      actionId,
      expiresAt,
      message: `${args.entitlementType} entitlement granted until ${new Date(expiresAt).toISOString()}`,
    };
  },
});

// Helper query to get entitlement by transaction hash
export const getEntitlementByTxHash = query({
  args: { txHash: v.string() },
  handler: async (ctx, args) => {
    const entitlements = await ctx.db
      .query("entitlements")
      .collect();
    
    return entitlements.find(e => e.wldTransactionHash === args.txHash);
  },
});

// Mutation to grant entitlement
export const grantEntitlement = mutation({
  args: {
    userId: v.string(),
    type: v.union(v.literal("premium"), v.literal("daily")),
    expiresAt: v.number(),
    wldTransactionHash: v.optional(v.string()),
    actionId: v.string(),
  },
  handler: async (ctx, args) => {
    // Create the entitlement
    const entitlementId = await ctx.db.insert("entitlements", {
      userId: args.userId,
      type: args.type,
      expiresAt: args.expiresAt,
      wldTransactionHash: args.wldTransactionHash,
      granted: true,
      createdAt: Date.now(),
    });
    
    // Create action log for Cairo contract
    await ctx.db.insert("actionLogs", {
      actionId: args.actionId,
      userId: args.userId,
      actionType: "entitlement",
      data: {
        entitlementType: args.type,
        expiresAt: args.expiresAt,
        wldTransactionHash: args.wldTransactionHash,
      },
      onChainStatus: "pending",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    
    return entitlementId;
  },
});

// Query to get user's entitlement history
export const getUserEntitlementHistory = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const entitlements = await ctx.db
      .query("entitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .order("desc")
      .collect();
    
    const now = Date.now();
    
    return entitlements.map(entitlement => ({
      ...entitlement,
      isActive: entitlement.granted && entitlement.expiresAt > now,
      isExpired: entitlement.expiresAt <= now,
      daysRemaining: entitlement.expiresAt > now ? 
        Math.ceil((entitlement.expiresAt - now) / (24 * 60 * 60 * 1000)) : 0,
    }));
  },
});

// Query to get entitlement statistics
export const getEntitlementStats = query({
  handler: async (ctx) => {
    const entitlements = await ctx.db.query("entitlements").collect();
    const now = Date.now();
    
    const activeEntitlements = entitlements.filter(e => e.granted && e.expiresAt > now);
    const premiumActive = activeEntitlements.filter(e => e.type === "premium").length;
    const dailyActive = activeEntitlements.filter(e => e.type === "daily").length;
    
    const totalRevenue = entitlements
      .filter(e => e.granted)
      .reduce((sum, e) => {
        const config = ENTITLEMENT_CONFIG[e.type as keyof typeof ENTITLEMENT_CONFIG];
        return sum + (config?.wldCost || 0);
      }, 0);
    
    return {
      totalEntitlements: entitlements.length,
      activeEntitlements: activeEntitlements.length,
      premiumActive,
      dailyActive,
      totalRevenue,
      uniqueUsers: new Set(entitlements.map(e => e.userId)).size,
    };
  },
});

// Mutation to expire old entitlements (cleanup function)
export const expireOldEntitlements = mutation({
  handler: async (ctx) => {
    const now = Date.now();
    const expiredEntitlements = await ctx.db
      .query("entitlements")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now))
      .collect();
    
    // Note: We don't actually delete expired entitlements for audit purposes
    // They're just filtered out by the active queries
    
    return {
      expiredCount: expiredEntitlements.length,
      message: `Found ${expiredEntitlements.length} expired entitlements`,
    };
  },
});

// Query to check if user can access premium features
export const canAccessPremiumFeatures = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    
    const activeEntitlement = await ctx.db
      .query("entitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .filter((q) => 
        q.and(
          q.eq(q.field("granted"), true),
          q.gt(q.field("expiresAt"), now)
        )
      )
      .first();
    
    return {
      canAccess: !!activeEntitlement,
      entitlementType: activeEntitlement?.type,
      expiresAt: activeEntitlement?.expiresAt,
    };
  },
});

// Action to simulate payment (for development/testing)
export const simulatePayment = action({
  args: {
    userId: v.string(),
    entitlementType: v.union(v.literal("premium"), v.literal("daily")),
  },
  handler: async (ctx, args): Promise<any> => {
    // Generate a fake transaction hash for simulation
    const fakeTxHash = `0x${nanoid(64)}`;
    const config = ENTITLEMENT_CONFIG[args.entitlementType];
    
    return await ctx.runAction(api.entitlements.verifyPayment, {
      userId: args.userId,
      entitlementType: args.entitlementType,
      paymentData: {
        txHash: fakeTxHash,
        amount: config.wldCost,
        from: `0x${nanoid(40)}`,
        to: `0x${nanoid(40)}`,
      },
    });
  },
});