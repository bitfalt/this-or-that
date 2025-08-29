import { cronJobs } from "convex/server";
import { api } from "./_generated/api";

const crons = cronJobs();

// Generate daily questions every day at 12:01 AM UTC
crons.daily(
  "generate daily questions",
  { hourUTC: 0, minuteUTC: 1 }, // 12:01 AM UTC
  api.questions.generateDailyQuestions
);

// Clean up expired entitlements every day at 1:00 AM UTC
crons.daily(
  "cleanup expired entitlements",
  { hourUTC: 1, minuteUTC: 0 },
  api.entitlements.expireOldEntitlements
);

export default crons;