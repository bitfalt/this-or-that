import { v } from "convex/values";
import { query, mutation, action } from "./_generated/server";
import { api } from "./_generated/api";

// Get overall platform statistics
export const getPlatformStats = query({
  handler: async (ctx) => {
    const now = Date.now();
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    // Get all questions
    const allQuestions = await ctx.db.query("questions").collect();
    const todaysQuestions = allQuestions.filter(q => q.date === today);
    
    // Get all user answers
    const allAnswers = await ctx.db.query("userAnswers").collect();
    const todaysAnswers = allAnswers.filter(answer => {
      const answerDate = new Date(answer.timestamp).toISOString().split('T')[0];
      return answerDate === today;
    });
    const yesterdaysAnswers = allAnswers.filter(answer => {
      const answerDate = new Date(answer.timestamp).toISOString().split('T')[0];
      return answerDate === yesterday;
    });
    
    // Get all entitlements
    const allEntitlements = await ctx.db.query("entitlements").collect();
    const activeEntitlements = allEntitlements.filter(e => 
      e.granted && e.expiresAt > now
    );
    
    // Calculate unique users
    const totalUniqueUsers = new Set(allAnswers.map(a => a.userId)).size;
    const todaysActiveUsers = new Set(todaysAnswers.map(a => a.userId)).size;
    const yesterdaysActiveUsers = new Set(yesterdaysAnswers.map(a => a.userId)).size;
    
    // Calculate revenue
    const ENTITLEMENT_PRICES = { premium: 1, daily: 0.1 };
    const totalRevenue = allEntitlements
      .filter(e => e.granted)
      .reduce((sum, e) => sum + (ENTITLEMENT_PRICES[e.type as keyof typeof ENTITLEMENT_PRICES] || 0), 0);
    
    return {
      users: {
        total: totalUniqueUsers,
        todayActive: todaysActiveUsers,
        yesterdayActive: yesterdaysActiveUsers,
        growth: yesterdaysActiveUsers > 0 ? 
          Math.round(((todaysActiveUsers - yesterdaysActiveUsers) / yesterdaysActiveUsers) * 100) : 0,
      },
      questions: {
        total: allQuestions.length,
        today: todaysQuestions.length,
        averageVotesPerQuestion: allQuestions.length > 0 ? 
          Math.round(allQuestions.reduce((sum, q) => sum + q.totalVotes, 0) / allQuestions.length) : 0,
      },
      votes: {
        total: allAnswers.length,
        today: todaysAnswers.length,
        yesterday: yesterdaysAnswers.length,
        growth: yesterdaysAnswers.length > 0 ? 
          Math.round(((todaysAnswers.length - yesterdaysAnswers.length) / yesterdaysAnswers.length) * 100) : 0,
      },
      entitlements: {
        total: allEntitlements.length,
        active: activeEntitlements.length,
        premium: activeEntitlements.filter(e => e.type === "premium").length,
        daily: activeEntitlements.filter(e => e.type === "daily").length,
        revenue: totalRevenue,
      },
      lastUpdate: now,
    };
  },
});

// Get detailed question analytics
export const getQuestionAnalytics = query({
  args: { 
    date: v.optional(v.string()), // YYYY-MM-DD, defaults to today
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const targetDate = args.date || new Date().toISOString().split('T')[0];
    const limit = args.limit || 100;
    
    // Get questions for the specified date
    const questions = await ctx.db
      .query("questions")
      .withIndex("by_date", (q) => q.eq("date", targetDate))
      .take(limit);
    
    // Get detailed analytics for each question
    const questionAnalytics = await Promise.all(
      questions.map(async (question) => {
        // Get all answers for this question
        const answers = await ctx.db
          .query("userAnswers")
          .filter((q) => q.eq(q.field("questionId"), question._id))
          .collect();
        
        const votesA = answers.filter(a => a.choice === "A").length;
        const votesB = answers.filter(a => a.choice === "B").length;
        const totalVotes = votesA + votesB;
        
        // Calculate voting timeline (hourly breakdown)
        const hourlyVotes = new Array(24).fill(0);
        answers.forEach(answer => {
          const hour = new Date(answer.timestamp).getHours();
          hourlyVotes[hour]++;
        });
        
        return {
          _id: question._id,
          optionA: question.optionA,
          optionB: question.optionB,
          category: question.category,
          totalVotes,
          votesA,
          votesB,
          percentageA: totalVotes > 0 ? Math.round((votesA / totalVotes) * 100) : 50,
          percentageB: totalVotes > 0 ? Math.round((votesB / totalVotes) * 100) : 50,
          uniqueVoters: answers.length,
          hourlyVotes,
          firstVoteAt: answers.length > 0 ? Math.min(...answers.map(a => a.timestamp)) : null,
          lastVoteAt: answers.length > 0 ? Math.max(...answers.map(a => a.timestamp)) : null,
        };
      })
    );
    
    return {
      date: targetDate,
      questions: questionAnalytics,
      summary: {
        totalQuestions: questionAnalytics.length,
        totalVotes: questionAnalytics.reduce((sum, q) => sum + q.totalVotes, 0),
        averageVotesPerQuestion: questionAnalytics.length > 0 ? 
          Math.round(questionAnalytics.reduce((sum, q) => sum + q.totalVotes, 0) / questionAnalytics.length) : 0,
        mostPopularQuestion: questionAnalytics.reduce((max, q) => 
          q.totalVotes > (max?.totalVotes || 0) ? q : max, questionAnalytics[0]
        ),
      },
    };
  },
});

// Get user activity report
export const getUserActivityReport = query({
  args: { 
    limit: v.optional(v.number()),
    sortBy: v.optional(v.union(v.literal("votes"), v.literal("recent"), v.literal("joined"))),
  },
  handler: async (ctx, args) => {
    const limit = args.limit || 50;
    const sortBy = args.sortBy || "votes";
    
    // Get all user answers
    const allAnswers = await ctx.db.query("userAnswers").collect();
    
    // Group by user
    const userStats = new Map();
    
    allAnswers.forEach(answer => {
      if (!userStats.has(answer.userId)) {
        userStats.set(answer.userId, {
          userId: answer.userId,
          totalVotes: 0,
          votesA: 0,
          votesB: 0,
          firstVote: answer.timestamp,
          lastVote: answer.timestamp,
          activeDays: new Set(),
        });
      }
      
      const stats = userStats.get(answer.userId);
      stats.totalVotes++;
      if (answer.choice === "A") stats.votesA++;
      if (answer.choice === "B") stats.votesB++;
      stats.firstVote = Math.min(stats.firstVote, answer.timestamp);
      stats.lastVote = Math.max(stats.lastVote, answer.timestamp);
      stats.activeDays.add(new Date(answer.timestamp).toISOString().split('T')[0]);
    });
    
    // Convert to array and add computed fields
    let users = Array.from(userStats.values()).map(user => ({
      ...user,
      activeDays: user.activeDays.size,
      preferenceA: user.totalVotes > 0 ? Math.round((user.votesA / user.totalVotes) * 100) : 50,
      daysSinceFirstVote: Math.floor((Date.now() - user.firstVote) / (24 * 60 * 60 * 1000)),
      daysSinceLastVote: Math.floor((Date.now() - user.lastVote) / (24 * 60 * 60 * 1000)),
    }));
    
    // Sort users
    if (sortBy === "votes") {
      users.sort((a, b) => b.totalVotes - a.totalVotes);
    } else if (sortBy === "recent") {
      users.sort((a, b) => b.lastVote - a.lastVote);
    } else if (sortBy === "joined") {
      users.sort((a, b) => a.firstVote - b.firstVote);
    }
    
    return {
      users: users.slice(0, limit),
      summary: {
        totalUsers: users.length,
        averageVotesPerUser: users.length > 0 ? 
          Math.round(users.reduce((sum, u) => sum + u.totalVotes, 0) / users.length) : 0,
        averageActiveDays: users.length > 0 ? 
          Math.round(users.reduce((sum, u) => sum + u.activeDays, 0) / users.length) : 0,
        mostActiveUser: users[0] || null,
      },
      lastUpdate: Date.now(),
    };
  },
});

// Mutation to manually create a question (admin override)
export const createCustomQuestion = mutation({
  args: {
    optionA: v.string(),
    optionB: v.string(),
    category: v.optional(v.string()),
    isPremium: v.boolean(),
    date: v.optional(v.string()), // YYYY-MM-DD, defaults to today
  },
  handler: async (ctx, args) => {
    const targetDate = args.date || new Date().toISOString().split('T')[0];
    
    const questionId = await ctx.db.insert("questions", {
      date: targetDate,
      optionA: args.optionA,
      optionB: args.optionB,
      category: args.category,
      isActive: true,
      isPremium: args.isPremium,
      totalVotes: 0,
      votesA: 0,
      votesB: 0,
      createdAt: Date.now(),
    });
    
    return { questionId, success: true };
  },
});

// Mutation to deactivate a question
export const deactivateQuestion = mutation({
  args: { questionId: v.id("questions") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.questionId, {
      isActive: false,
    });
    
    return { success: true };
  },
});

// Query to get recent system activity (for admin dashboard)
export const getRecentActivity = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const limit = args.limit || 100;
    
    // Get recent answers
    const recentAnswers = await ctx.db
      .query("userAnswers")
      .order("desc")
      .take(limit);
    
    // Get recent entitlements
    const recentEntitlements = await ctx.db
      .query("entitlements")
      .order("desc")
      .take(50);
    
    // Combine and format activities
    const activities = [];
    
    // Add answer activities
    for (const answer of recentAnswers) {
      const question = await ctx.db.get(answer.questionId);
      activities.push({
        type: "vote" as const,
        timestamp: answer.timestamp,
        userId: answer.userId,
        details: {
          questionId: answer.questionId,
          choice: answer.choice,
          question: question ? `${question.optionA} vs ${question.optionB}` : "Unknown question",
        },
      });
    }
    
    // Add entitlement activities
    for (const entitlement of recentEntitlements) {
      activities.push({
        type: "entitlement" as const,
        timestamp: entitlement.createdAt,
        userId: entitlement.userId,
        details: {
          entitlementType: entitlement.type,
          granted: entitlement.granted,
          expiresAt: entitlement.expiresAt,
        },
      });
    }
    
    // Sort by timestamp descending
    activities.sort((a, b) => b.timestamp - a.timestamp);
    
    return {
      activities: activities.slice(0, limit),
      lastUpdate: Date.now(),
    };
  },
});

// Action to generate analytics export (for admin reports)
export const generateAnalyticsExport = action({
  args: {
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD
    includeUsers: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<{
    success: boolean;
    data: any;
    message: string;
  }> => {
    // Get questions in date range
    const questions: any = await ctx.runQuery(api.admin.getQuestionAnalytics, { 
      date: args.startDate 
    });
    
    // Get user activity in date range
    let userActivity: any = null;
    if (args.includeUsers) {
      userActivity = await ctx.runQuery(api.admin.getUserActivityReport, { 
        limit: 1000 
      });
    }
    
    // Get platform stats
    const platformStats: any = await ctx.runQuery(api.admin.getPlatformStats);
    
    const exportData: any = {
      dateRange: {
        start: args.startDate,
        end: args.endDate,
      },
      questions: questions,
      userActivity: userActivity,
      platformStats: platformStats,
      exportedAt: Date.now(),
    };
    
    return {
      success: true,
      data: exportData,
      message: `Analytics export generated for ${args.startDate} to ${args.endDate}`,
    };
  },
});