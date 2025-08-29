# Convex Functions Guide for "This or That" Application

## Overview

This guide documents all the Convex functions implemented for the "This or That" daily voting application. The backend handles question management, user voting, entitlements, real-time updates, and analytics.

## File Structure

```
convex/
├── schema.ts              # Database schema definitions
├── questions.ts           # Question generation and management
├── voting.ts             # User voting and answer tracking
├── entitlements.ts       # WLD payment verification and entitlements
├── subscriptions.ts      # Real-time query subscriptions
├── admin.ts              # Admin functions and analytics
└── crons.ts              # Scheduled jobs
```

## Database Schema

### Tables

1. **questions** - Daily voting questions
   - `date`, `optionA`, `optionB`, `category`, `isActive`, `totalVotes`, `votesA`, `votesB`

2. **userAnswers** - User voting records
   - `userId`, `questionId`, `choice`, `timestamp`, `actionId`, `onChainLogged`

3. **entitlements** - Premium access entitlements
   - `userId`, `type`, `expiresAt`, `wldTransactionHash`, `granted`

4. **dailySets** - Daily question collections
   - `date`, `questionIds`, `isGenerated`

5. **actionLogs** - Action logging for external systems
   - `actionId`, `userId`, `actionType`, `data`, `onChainStatus`

## Core Functions by Category

### 📝 Question Management (`questions.ts`)

#### Queries
- `getTodaysQuestions()` - Get today's active questions with percentages
- `getQuestion(questionId)` - Get specific question details
- `checkDailySetExists(date)` - Check if daily questions exist for date
- `getQuestionStats(questionId)` - Get voting statistics for question
- `getAllTodaysQuestionStats()` - Get real-time stats for all today's questions

#### Mutations
- `createQuestion(date, optionA, optionB, category?)` - Create new question
- `createDailySet(date, questionIds)` - Create daily question set

#### Actions
- `generateDailyQuestions()` - Generate random questions for today (scheduled)

### 🗳️ Voting System (`voting.ts`)

#### Queries
- `getUserTodaysAnswers(userId)` - Get user's answers for today
- `hasUserAnsweredQuestion(userId, questionId)` - Check if user answered question
- `getUserVotingHistory(userId, limit?)` - Get user's voting history
- `getUserVotingStats(userId)` - Get user's voting statistics
- `getPendingActionsForLogging(limit?)` - Get actions pending on-chain logging

#### Mutations
- `submitAnswer(userId, questionId, choice)` - Submit user's vote
- `markAnswerAsLogged(actionId, txHash)` - Mark answer as logged on-chain
- `markActionLoggingFailed(actionId, error)` - Mark action logging as failed

### 💰 Entitlements (`entitlements.ts`)

#### Queries
- `checkUserEntitlement(userId, type?)` - Check user's active entitlements
- `getEntitlementByTxHash(txHash)` - Find entitlement by transaction hash
- `getUserEntitlementHistory(userId)` - Get user's entitlement history
- `getEntitlementStats()` - Get platform entitlement statistics
- `canAccessPremiumFeatures(userId)` - Check if user can access premium features

#### Mutations
- `grantEntitlement(userId, type, expiresAt, txHash?, actionId)` - Grant entitlement
- `expireOldEntitlements()` - Cleanup expired entitlements (scheduled)

#### Actions
- `verifyPayment(userId, entitlementType, paymentData)` - Verify WLD payment and grant access
- `simulatePayment(userId, entitlementType)` - Simulate payment (development only)

### 📡 Real-time Subscriptions (`subscriptions.ts`)

#### Live Queries
- `subscribeToTodaysQuestionStats()` - Real-time today's question percentages
- `subscribeToQuestionStats(questionId)` - Real-time specific question stats
- `subscribeToUserProgress(userId)` - Real-time user voting progress
- `subscribeToGlobalActivity()` - Real-time platform activity (admin)
- `subscribeToUserEntitlements(userId)` - Real-time user entitlement status
- `subscribeToPendingActions(limit?)` - Real-time pending action count (admin)

### 📊 Admin & Analytics (`admin.ts`)

#### Queries
- `getPlatformStats()` - Overall platform statistics and metrics
- `getQuestionAnalytics(date?, limit?)` - Detailed question performance analytics
- `getUserActivityReport(limit?, sortBy?)` - User activity and engagement report
- `getRecentActivity(limit?)` - Recent platform activity feed

#### Mutations
- `createCustomQuestion(optionA, optionB, category?, date?)` - Admin create question
- `deactivateQuestion(questionId)` - Admin deactivate question

#### Actions
- `generateAnalyticsExport(startDate, endDate, includeUsers?)` - Generate analytics export

### ⏰ Scheduled Jobs (`crons.ts`)

- **Daily Question Generation** - Runs every 24 hours to generate new questions
- **Entitlement Cleanup** - Runs daily at 1 AM UTC to clean expired entitlements

## Usage Examples

### Frontend Integration

```typescript
import { api } from "@/convex/_generated/api";
import { useQuery, useMutation } from "convex/react";

// Get today's questions with real-time updates
const questions = useQuery(api.subscriptions.subscribeToTodaysQuestionStats);

// Submit a vote
const submitVote = useMutation(api.voting.submitAnswer);

// Check user entitlements
const entitlements = useQuery(api.entitlements.checkUserEntitlement, 
  { userId: "user123" });

// Usage
await submitVote({
  userId: "user123",
  questionId: "question456",
  choice: "A"
});
```

### Admin Dashboard

```typescript
// Get platform statistics
const stats = useQuery(api.admin.getPlatformStats);

// Get detailed analytics
const analytics = useQuery(api.admin.getQuestionAnalytics, 
  { date: "2025-01-01" });

// Monitor real-time activity
const activity = useQuery(api.admin.getRecentActivity);
```

### Payment Integration

```typescript
// Verify WLD payment and grant entitlement
const verifyPayment = useMutation(api.entitlements.verifyPayment);

await verifyPayment({
  userId: "user123",
  entitlementType: "premium",
  paymentData: {
    txHash: "0x...",
    amount: 1.0,
    from: "0x...",
    to: "0x..."
  }
});
```

## Data Flow

1. **Daily Setup**: Cron job generates daily questions
2. **User Voting**: Users submit votes through `submitAnswer`
3. **Real-time Updates**: Questions stats update automatically via subscriptions
4. **Payment Processing**: External system verifies WLD payments, calls `verifyPayment`
5. **On-chain Logging**: External system logs actions to Cairo contract (handled outside Convex)

## Security Features

- **Idempotent Voting**: Users can only vote once per question
- **Atomic Updates**: Vote counts updated atomically to prevent race conditions
- **Payment Verification**: Transaction validation before granting entitlements
- **Action Tracking**: All actions logged with unique IDs for audit trail

## Performance Considerations

- **Efficient Indexing**: Database indexed on common query patterns
- **Real-time Subscriptions**: Automatic updates without polling
- **Batch Processing**: Actions can be processed in batches for efficiency
- **Caching**: Convex handles query result caching automatically

## Environment Setup

1. Initialize Convex project
2. Deploy schema and functions
3. Set up cron jobs for daily question generation
4. Configure frontend with Convex React hooks
5. Integrate with WLD payment verification system

## Monitoring & Analytics

The system provides comprehensive analytics:
- User engagement metrics
- Question performance analytics
- Revenue tracking
- Real-time activity monitoring
- Admin dashboard with key metrics

This backend provides a complete foundation for the "This or That" application with real-time updates, monetization, and comprehensive analytics.