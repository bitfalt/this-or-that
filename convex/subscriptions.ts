import { v } from "convex/values";
import { query } from "./_generated/server";

// Get today's date in YYYY-MM-DD format
function getTodaysDate(): string {
  const today = new Date();
  return today.toISOString().split('T')[0];
}

// Real-time subscription to today's question statistics
export const subscribeToTodaysQuestionStats = query({
  args: { userId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const today = getTodaysDate();
    
    // Get today's daily set
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet || !dailySet.isGenerated) {
      return {
        hasQuestions: false,
        freeQuestions: [],
        premiumQuestions: [],
        lastUpdate: Date.now(),
      };
    }
    
    // Get all questions with their current stats
    const allQuestions = await Promise.all(
      dailySet.questionIds.map(async (questionId) => {
        const question = await ctx.db.get(questionId);
        if (!question) return null;
        
        const percentageA = question.totalVotes > 0 ? 
          Math.round((question.votesA / question.totalVotes) * 100) : 50;
        const percentageB = question.totalVotes > 0 ? 
          Math.round((question.votesB / question.totalVotes) * 100) : 50;
        
        return {
          _id: question._id,
          optionA: question.optionA,
          optionB: question.optionB,
          category: question.category,
          isPremium: question.isPremium,
          totalVotes: question.totalVotes,
          votesA: question.votesA,
          votesB: question.votesB,
          percentageA,
          percentageB,
        };
      })
    );
    
    const validQuestions = allQuestions.filter(Boolean);
    const freeQuestions = validQuestions.filter(q => !q!.isPremium);
    const premiumQuestions = validQuestions.filter(q => q!.isPremium);
    
    return {
      hasQuestions: true,
      freeQuestions,
      premiumQuestions,
      lastUpdate: Date.now(),
      date: today,
    };
  },
});

// Real-time subscription to a specific question's statistics
export const subscribeToQuestionStats = query({
  args: { questionId: v.id("questions") },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    
    if (!question) {
      return null;
    }
    
    const percentageA = question.totalVotes > 0 ? 
      Math.round((question.votesA / question.totalVotes) * 100) : 50;
    const percentageB = question.totalVotes > 0 ? 
      Math.round((question.votesB / question.totalVotes) * 100) : 50;
    
    return {
      _id: question._id,
      optionA: question.optionA,
      optionB: question.optionB,
      category: question.category,
      totalVotes: question.totalVotes,
      votesA: question.votesA,
      votesB: question.votesB,
      percentageA,
      percentageB,
      lastUpdate: Date.now(),
    };
  },
});

// Real-time subscription to user's voting progress for today
export const subscribeToUserProgress = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const today = getTodaysDate();
    
    // Get today's daily set
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet || !dailySet.isGenerated) {
      return {
        hasQuestions: false,
        totalQuestions: 0,
        answeredQuestions: 0,
        progress: 0,
        answers: [],
      };
    }
    
    // Get user's answers for today's questions
    const userAnswers = await Promise.all(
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
          answered: true,
        } : {
          questionId,
          choice: null,
          timestamp: null,
          answered: false,
        };
      })
    );
    
    const answeredCount = userAnswers.filter(a => a.answered).length;
    const progress = dailySet.questionIds.length > 0 ? 
      Math.round((answeredCount / dailySet.questionIds.length) * 100) : 0;
    
    return {
      hasQuestions: true,
      totalQuestions: dailySet.questionIds.length,
      answeredQuestions: answeredCount,
      progress,
      answers: userAnswers,
      lastUpdate: Date.now(),
      date: today,
    };
  },
});

// Real-time subscription to global voting activity (for admin dashboard)
export const subscribeToGlobalActivity = query({
  handler: async (ctx) => {
    const today = getTodaysDate();
    
    // Get today's total votes across all questions
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet) {
      return {
        totalVotesToday: 0,
        totalQuestions: 0,
        averageVotesPerQuestion: 0,
        lastUpdate: Date.now(),
      };
    }
    
    // Get all questions and sum their votes
    const questions = await Promise.all(
      dailySet.questionIds.map(async (questionId) => {
        return await ctx.db.get(questionId);
      })
    );
    
    const validQuestions = questions.filter(Boolean) as NonNullable<typeof questions[0]>[];
    const totalVotes = validQuestions.reduce((sum, q) => sum + q.totalVotes, 0);
    const averageVotes = validQuestions.length > 0 ? 
      Math.round(totalVotes / validQuestions.length) : 0;
    
    // Get recent activity (last 100 answers)
    const recentAnswers = await ctx.db
      .query("userAnswers")
      .order("desc")
      .take(100);
    
    // Filter for today's answers
    const todaysAnswers = recentAnswers.filter(answer => {
      const answerDate = new Date(answer.timestamp).toISOString().split('T')[0];
      return answerDate === today;
    });
    
    return {
      totalVotesToday: totalVotes,
      totalQuestions: validQuestions.length,
      averageVotesPerQuestion: averageVotes,
      recentActivityCount: todaysAnswers.length,
      uniqueVotersToday: new Set(todaysAnswers.map(a => a.userId)).size,
      lastUpdate: Date.now(),
      date: today,
    };
  },
});

// Real-time subscription to user's entitlement status
export const subscribeToUserEntitlements = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now();
    
    const entitlements = await ctx.db
      .query("entitlements")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .collect();
    
    // Filter active entitlements
    const activeEntitlements = entitlements.filter(e => 
      e.granted && e.expiresAt > now
    );
    
    const premium = activeEntitlements.find(e => e.type === "premium");
    const daily = activeEntitlements.find(e => e.type === "daily");
    
    return {
      hasPremium: !!premium,
      hasDaily: !!daily,
      premiumExpiresAt: premium?.expiresAt,
      dailyExpiresAt: daily?.expiresAt,
      premiumDaysRemaining: premium ? 
        Math.ceil((premium.expiresAt - now) / (24 * 60 * 60 * 1000)) : 0,
      dailyDaysRemaining: daily ? 
        Math.ceil((daily.expiresAt - now) / (24 * 60 * 60 * 1000)) : 0,
      lastUpdate: now,
    };
  },
});

// Real-time subscription to pending on-chain actions (for admin)
export const subscribeToPendingActions = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit || 50;
    
    const pendingActions = await ctx.db
      .query("actionLogs")
      .withIndex("by_status", (q) => q.eq("onChainStatus", "pending"))
      .order("asc")
      .take(limit);
    
    const pendingByType = {
      vote: pendingActions.filter(a => a.actionType === "vote").length,
      payment: pendingActions.filter(a => a.actionType === "payment").length,
      entitlement: pendingActions.filter(a => a.actionType === "entitlement").length,
    };
    
    return {
      totalPending: pendingActions.length,
      pendingByType,
      oldestPendingTimestamp: pendingActions.length > 0 ? 
        Math.min(...pendingActions.map(a => a.createdAt)) : null,
      actions: pendingActions.map(action => ({
        actionId: action.actionId,
        userId: action.userId,
        actionType: action.actionType,
        createdAt: action.createdAt,
        data: action.data,
      })),
      lastUpdate: Date.now(),
    };
  },
});