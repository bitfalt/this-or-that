import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { nanoid } from "nanoid";

// Generate unique action ID for Cairo contract logging
function generateActionId(): string {
  return `vote_${Date.now()}_${nanoid(8)}`;
}

// Get today's date in YYYY-MM-DD format
function getTodaysDate(): string {
  const today = new Date();
  return today.toISOString().split('T')[0];
}

// Mutation to submit user answer
export const submitAnswer = mutation({
  args: {
    userId: v.string(),
    questionId: v.id("questions"),
    choice: v.union(v.literal("A"), v.literal("B")),
  },
  handler: async (ctx, args) => {
    // Check if user has already answered this question
    const existingAnswer = await ctx.db
      .query("userAnswers")
      .withIndex("by_user_question", (q) => 
        q.eq("userId", args.userId).eq("questionId", args.questionId)
      )
      .first();
    
    if (existingAnswer) {
      throw new Error("User has already answered this question");
    }
    
    // Get the question to update vote counts
    const question = await ctx.db.get(args.questionId);
    if (!question) {
      throw new Error("Question not found");
    }
    
    if (!question.isActive) {
      throw new Error("Question is no longer active");
    }
    
    // Check if this is a premium question and if user has premium access
    if (question.isPremium) {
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
      
      if (!activeEntitlement) {
        throw new Error("Premium entitlement required to answer this question. Please purchase access for 1 WLD.");
      }
    }
    
    // Generate unique action ID for Cairo logging
    const actionId = generateActionId();
    
    // Atomically update question vote counts
    const newVotesA = args.choice === "A" ? question.votesA + 1 : question.votesA;
    const newVotesB = args.choice === "B" ? question.votesB + 1 : question.votesB;
    const newTotalVotes = question.totalVotes + 1;
    
    await ctx.db.patch(args.questionId, {
      votesA: newVotesA,
      votesB: newVotesB,
      totalVotes: newTotalVotes,
    });
    
    // Store user answer
    const userAnswerId = await ctx.db.insert("userAnswers", {
      userId: args.userId,
      questionId: args.questionId,
      choice: args.choice,
      timestamp: Date.now(),
      actionId,
      onChainLogged: false,
    });
    
    // Create action log for Cairo contract
    await ctx.db.insert("actionLogs", {
      actionId,
      userId: args.userId,
      actionType: "vote",
      data: {
        questionId: args.questionId,
        choice: args.choice,
        optionA: question.optionA,
        optionB: question.optionB,
      },
      onChainStatus: "pending",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    
    return {
      success: true,
      actionId,
      userAnswerId,
      newPercentages: {
        percentageA: Math.round((newVotesA / newTotalVotes) * 100),
        percentageB: Math.round((newVotesB / newTotalVotes) * 100),
      },
    };
  },
});

// Query to get user's answers for today's questions
export const getUserTodaysAnswers = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const today = getTodaysDate();
    
    // Get today's daily set
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet) return [];
    
    // Get user's answers for today's questions
    const answers = await Promise.all(
      dailySet.questionIds.map(async (questionId) => {
        const answer = await ctx.db
          .query("userAnswers")
          .withIndex("by_user_question", (q) => 
            q.eq("userId", args.userId).eq("questionId", questionId)
          )
          .first();
        
        return answer ? {
          questionId,
          choice: answer.choice,
          timestamp: answer.timestamp,
        } : null;
      })
    );
    
    return answers.filter(Boolean);
  },
});

// Query to check if user has answered a specific question
export const hasUserAnsweredQuestion = query({
  args: {
    userId: v.string(),
    questionId: v.id("questions"),
  },
  handler: async (ctx, args) => {
    const answer = await ctx.db
      .query("userAnswers")
      .withIndex("by_user_question", (q) => 
        q.eq("userId", args.userId).eq("questionId", args.questionId)
      )
      .first();
    
    return !!answer;
  },
});

// Query to get user's voting history
export const getUserVotingHistory = query({
  args: { 
    userId: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const limit = args.limit || 50;
    
    const answers = await ctx.db
      .query("userAnswers")
      .withIndex("by_user_date", (q) => q.eq("userId", args.userId))
      .order("desc")
      .take(limit);
    
    // Enrich with question data
    const enrichedAnswers = await Promise.all(
      answers.map(async (answer) => {
        const question = await ctx.db.get(answer.questionId);
        return {
          ...answer,
          question: question ? {
            optionA: question.optionA,
            optionB: question.optionB,
            category: question.category,
            date: question.date,
          } : null,
        };
      })
    );
    
    return enrichedAnswers.filter(answer => answer.question);
  },
});

// Query to get voting statistics for a user
export const getUserVotingStats = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const answers = await ctx.db
      .query("userAnswers")
      .withIndex("by_user_date", (q) => q.eq("userId", args.userId))
      .collect();
    
    const totalVotes = answers.length;
    const votesA = answers.filter(a => a.choice === "A").length;
    const votesB = answers.filter(a => a.choice === "B").length;
    
    // Get unique days voted
    const uniqueDates = new Set(answers.map(answer => {
      const date = new Date(answer.timestamp);
      return date.toISOString().split('T')[0];
    }));
    
    return {
      totalVotes,
      votesA,
      votesB,
      daysActive: uniqueDates.size,
      preferenceA: totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50,
      preferenceB: totalVotes > 0 ? Math.round((votesB / totalVotes) * 100) : 50,
    };
  },
});

// Mutation to update on-chain logging status
export const markAnswerAsLogged = mutation({
  args: {
    actionId: v.string(),
    txHash: v.string(),
  },
  handler: async (ctx, args) => {
    // Update user answer
    const userAnswer = await ctx.db
      .query("userAnswers")
      .withIndex("by_action_id", (q) => q.eq("actionId", args.actionId))
      .first();
    
    if (userAnswer) {
      await ctx.db.patch(userAnswer._id, {
        onChainLogged: true,
      });
    }
    
    // Update action log
    const actionLog = await ctx.db
      .query("actionLogs")
      .withIndex("by_action_id", (q) => q.eq("actionId", args.actionId))
      .first();
    
    if (actionLog) {
      await ctx.db.patch(actionLog._id, {
        onChainTxHash: args.txHash,
        onChainStatus: "logged",
        updatedAt: Date.now(),
      });
    }
    
    return { success: true };
  },
});

// Query to get pending actions for on-chain logging
export const getPendingActionsForLogging = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit || 100;
    
    const pendingActions = await ctx.db
      .query("actionLogs")
      .withIndex("by_status", (q) => q.eq("onChainStatus", "pending"))
      .order("asc")
      .take(limit);
    
    return pendingActions.map(action => ({
      actionId: action.actionId,
      userId: action.userId,
      actionType: action.actionType,
      data: action.data,
      createdAt: action.createdAt,
    }));
  },
});

// Mutation to mark action logging as failed
export const markActionLoggingFailed = mutation({
  args: {
    actionId: v.string(),
    error: v.string(),
  },
  handler: async (ctx, args) => {
    const actionLog = await ctx.db
      .query("actionLogs")
      .withIndex("by_action_id", (q) => q.eq("actionId", args.actionId))
      .first();
    
    if (actionLog) {
      await ctx.db.patch(actionLog._id, {
        onChainStatus: "failed",
        updatedAt: Date.now(),
        data: {
          ...actionLog.data,
          error: args.error,
        },
      });
    }
    
    return { success: true };
  },
});