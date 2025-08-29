import { v } from "convex/values";
import { query, mutation, action } from "./_generated/server";
import { api } from "./_generated/api";

// Free question pool (accessible to all users)
const FREE_QUESTION_POOL = [
  { optionA: "Coffee", optionB: "Tea", category: "beverages" },
  { optionA: "Dogs", optionB: "Cats", category: "pets" },
  { optionA: "Pizza", optionB: "Burgers", category: "food" },
  { optionA: "Summer", optionB: "Winter", category: "seasons" },
  { optionA: "Books", optionB: "Movies", category: "entertainment" },
  { optionA: "Android", optionB: "iPhone", category: "technology" },
  { optionA: "Sweet", optionB: "Salty", category: "food" },
  { optionA: "Texting", optionB: "Calling", category: "communication" },
  { optionA: "Morning person", optionB: "Night person", category: "lifestyle" },
  { optionA: "City", optionB: "Countryside", category: "lifestyle" },
  { optionA: "Beach", optionB: "Mountains", category: "travel" },
  { optionA: "Hot weather", optionB: "Cold weather", category: "weather" },
  { optionA: "Chocolate", optionB: "Vanilla", category: "food" },
  { optionA: "Action movies", optionB: "Comedy movies", category: "entertainment" },
  { optionA: "Instagram", optionB: "TikTok", category: "social" },
];

// Premium question pool (requires premium entitlement)
const PREMIUM_QUESTION_POOL = [
  { optionA: "Work from home", optionB: "Work from office", category: "work" },
  { optionA: "Startup equity", optionB: "Stable salary", category: "career" },
  { optionA: "Bitcoin", optionB: "Ethereum", category: "crypto" },
  { optionA: "Tesla", optionB: "Ferrari", category: "cars" },
  { optionA: "AI will help humanity", optionB: "AI will harm humanity", category: "technology" },
  { optionA: "Private jet", optionB: "First class commercial", category: "luxury" },
  { optionA: "Own a yacht", optionB: "Own a private island", category: "luxury" },
  { optionA: "Time travel to past", optionB: "Time travel to future", category: "fantasy" },
  { optionA: "Read minds", optionB: "Predict the future", category: "superpowers" },
  { optionA: "Live forever", optionB: "Live one perfect year", category: "philosophy" },
  { optionA: "Be famous", optionB: "Be wealthy but unknown", category: "lifestyle" },
  { optionA: "Solve world hunger", optionB: "Solve climate change", category: "global issues" },
  { optionA: "Space tourism", optionB: "Deep sea exploration", category: "adventure" },
  { optionA: "Virtual reality life", optionB: "Augmented reality life", category: "future tech" },
  { optionA: "Universal basic income", optionB: "Job guarantee program", category: "economics" },
  { optionA: "Mars colony", optionB: "Moon base", category: "space" },
  { optionA: "Genetic engineering", optionB: "Cybernetic implants", category: "enhancement" },
  { optionA: "Decentralized web", optionB: "Current internet", category: "technology" },
  { optionA: "Direct democracy", optionB: "AI governance", category: "politics" },
  { optionA: "Renewable energy only", optionB: "Nuclear energy only", category: "energy" },
];

// Get today's date in YYYY-MM-DD format
function getTodaysDate(): string {
  const today = new Date();
  return today.toISOString().split('T')[0];
}

// Get random free questions
function getRandomFreeQuestions(count: number = 10): typeof FREE_QUESTION_POOL {
  const shuffled = [...FREE_QUESTION_POOL].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

// Get random premium questions  
function getRandomPremiumQuestions(count: number = 15): typeof PREMIUM_QUESTION_POOL {
  const shuffled = [...PREMIUM_QUESTION_POOL].sort(() => 0.5 - Math.random());
  return shuffled.slice(0, count);
}

// Query to get today's questions (free and premium based on user entitlement)
export const getTodaysQuestions = query({
  args: { 
    userId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const today = getTodaysDate();
    
    // First check if we have a daily set for today
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet || !dailySet.isGenerated) {
      return {
        hasQuestions: false,
        freeQuestions: [],
        premiumQuestions: [],
        totalQuestions: 0,
      };
    }
    
    // Get all questions for today
    const allQuestions = await Promise.all(
      dailySet.questionIds.map(async (questionId) => {
        return await ctx.db.get(questionId);
      })
    );
    
    const validQuestions = allQuestions.filter(Boolean);
    
    // Separate free and premium questions (treat undefined isPremium as false/free)
    const freeQuestions = validQuestions
      .filter(q => !q!.isPremium)
      .map(question => ({
        _id: question!._id,
        optionA: question!.optionA,
        optionB: question!.optionB,
        category: question!.category,
        isPremium: question!.isPremium,
        totalVotes: question!.totalVotes,
        votesA: question!.votesA,
        votesB: question!.votesB,
        percentageA: question!.totalVotes > 0 ? Math.round((question!.votesA / question!.totalVotes) * 100) : 50,
        percentageB: question!.totalVotes > 0 ? Math.round((question!.votesB / question!.totalVotes) * 100) : 50,
      }));
    
    const premiumQuestions = validQuestions
      .filter(q => q!.isPremium)
      .map(question => ({
        _id: question!._id,
        optionA: question!.optionA,
        optionB: question!.optionB,
        category: question!.category,
        isPremium: question!.isPremium,
        totalVotes: question!.totalVotes,
        votesA: question!.votesA,
        votesB: question!.votesB,
        percentageA: question!.totalVotes > 0 ? Math.round((question!.votesA / question!.totalVotes) * 100) : 50,
        percentageB: question!.totalVotes > 0 ? Math.round((question!.votesB / question!.totalVotes) * 100) : 50,
      }));
    
    return {
      hasQuestions: true,
      freeQuestions,
      premiumQuestions,
      totalQuestions: validQuestions.length,
      date: today,
    };
  },
});

// Query to get a specific question by ID
export const getQuestion = query({
  args: { questionId: v.id("questions") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.questionId);
  },
});

// Action to generate daily questions (should be called once per day)
export const generateDailyQuestions = action({
  handler: async (ctx): Promise<{
    success: boolean;
    message: string;
    questionIds?: any[];
  }> => {
    const today = getTodaysDate();
    
    // Check if today's questions already exist
    const existingSet = await ctx.runQuery(api.questions.checkDailySetExists, { date: today });
    if (existingSet) {
      return { success: false, message: "Daily questions already generated for today" };
    }
    
    // Generate 10 free questions
    const selectedFreeQuestions = getRandomFreeQuestions(10);
    // Generate 15 premium questions
    const selectedPremiumQuestions = getRandomPremiumQuestions(15);
    
    const questionIds = [];
    
    // Create free questions
    for (const questionData of selectedFreeQuestions) {
      const questionId: any = await ctx.runMutation(api.questions.createQuestion, {
        date: today,
        optionA: questionData.optionA,
        optionB: questionData.optionB,
        category: questionData.category,
        isPremium: false,
      });
      questionIds.push(questionId);
    }
    
    // Create premium questions
    for (const questionData of selectedPremiumQuestions) {
      const questionId: any = await ctx.runMutation(api.questions.createQuestion, {
        date: today,
        optionA: questionData.optionA,
        optionB: questionData.optionB,
        category: questionData.category,
        isPremium: true,
      });
      questionIds.push(questionId);
    }
    
    // Create daily set record
    await ctx.runMutation(api.questions.createDailySet, {
      date: today,
      questionIds,
    });
    
    return { 
      success: true, 
      message: `Generated 25 questions for ${today} (10 free, 15 premium)`,
      questionIds 
    };
  },
});

// Helper query to check if daily set exists
export const checkDailySetExists = query({
  args: { date: v.string() },
  handler: async (ctx, args) => {
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", args.date))
      .first();
    
    return !!dailySet && dailySet.isGenerated;
  },
});

// Mutation to create a new question
export const createQuestion = mutation({
  args: {
    date: v.string(),
    optionA: v.string(),
    optionB: v.string(),
    category: v.optional(v.string()),
    isPremium: v.boolean(),
  },
  handler: async (ctx, args) => {
    const questionId = await ctx.db.insert("questions", {
      date: args.date,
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
    
    return questionId;
  },
});

// Mutation to create daily set
export const createDailySet = mutation({
  args: {
    date: v.string(),
    questionIds: v.array(v.id("questions")),
  },
  handler: async (ctx, args) => {
    const dailySetId = await ctx.db.insert("dailySets", {
      date: args.date,
      questionIds: args.questionIds,
      isGenerated: true,
      createdAt: Date.now(),
    });
    
    return dailySetId;
  },
});

// Query to get question statistics
export const getQuestionStats = query({
  args: { questionId: v.id("questions") },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) return null;
    
    return {
      _id: question._id,
      optionA: question.optionA,
      optionB: question.optionB,
      totalVotes: question.totalVotes,
      votesA: question.votesA,
      votesB: question.votesB,
      percentageA: question.totalVotes > 0 ? Math.round((question.votesA / question.totalVotes) * 100) : 50,
      percentageB: question.totalVotes > 0 ? Math.round((question.votesB / question.totalVotes) * 100) : 50,
    };
  },
});

// Query to get all today's question stats (for real-time updates)
export const getAllTodaysQuestionStats = query({
  handler: async (ctx) => {
    const today = getTodaysDate();
    
    const dailySet = await ctx.db
      .query("dailySets")
      .withIndex("by_date", (q) => q.eq("date", today))
      .first();
    
    if (!dailySet) return [];
    
    const questions = await Promise.all(
      dailySet.questionIds.map(async (questionId) => {
        const question = await ctx.db.get(questionId);
        if (!question) return null;
        
        return {
          _id: question._id,
          optionA: question.optionA,
          optionB: question.optionB,
          totalVotes: question.totalVotes,
          votesA: question.votesA,
          votesB: question.votesB,
          percentageA: question.totalVotes > 0 ? Math.round((question.votesA / question.totalVotes) * 100) : 50,
          percentageB: question.totalVotes > 0 ? Math.round((question.votesB / question.totalVotes) * 100) : 50,
        };
      })
    );
    
    return questions.filter(Boolean);
  },
});