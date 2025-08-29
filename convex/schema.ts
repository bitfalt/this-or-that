import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // Daily questions for "this or that" voting
  questions: defineTable({
    date: v.string(), // YYYY-MM-DD format
    optionA: v.string(),
    optionB: v.string(),
    category: v.optional(v.string()),
    isActive: v.boolean(),
    isPremium: v.boolean(), // true for premium questions, false for free (defaults to false for existing questions)
    totalVotes: v.number(),
    votesA: v.number(),
    votesB: v.number(),
    createdAt: v.number(),
  })
    .index("by_date", ["date"])
    .index("by_active", ["isActive"])
    .index("by_date_premium", ["date", "isPremium"]),

  // User answers to questions
  userAnswers: defineTable({
    userId: v.string(), // Worldcoin user ID
    questionId: v.id("questions"),
    choice: v.union(v.literal("A"), v.literal("B")),
    timestamp: v.number(),
    actionId: v.string(), // Unique ID for Cairo contract logging
    onChainLogged: v.boolean(),
  })
    .index("by_user_question", ["userId", "questionId"])
    .index("by_user_date", ["userId", "timestamp"])
    .index("by_action_id", ["actionId"])
    .index("by_on_chain_status", ["onChainLogged"]),

  // User entitlements for premium features
  entitlements: defineTable({
    userId: v.string(),
    type: v.union(v.literal("premium"), v.literal("daily")),
    expiresAt: v.number(),
    wldTransactionHash: v.optional(v.string()),
    granted: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_type", ["userId", "type"])
    .index("by_expiry", ["expiresAt"]),

  // Daily question sets
  dailySets: defineTable({
    date: v.string(), // YYYY-MM-DD
    questionIds: v.array(v.id("questions")),
    isGenerated: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_date", ["date"]),

  // Action logs for Cairo contract integration
  actionLogs: defineTable({
    actionId: v.string(),
    userId: v.string(),
    actionType: v.union(
      v.literal("vote"),
      v.literal("payment"),
      v.literal("entitlement")
    ),
    data: v.any(), // Flexible data for different action types
    onChainTxHash: v.optional(v.string()),
    onChainStatus: v.union(
      v.literal("pending"),
      v.literal("logged"),
      v.literal("failed")
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_action_id", ["actionId"])
    .index("by_user", ["userId"])
    .index("by_status", ["onChainStatus"])
    .index("by_type", ["actionType"]),
});