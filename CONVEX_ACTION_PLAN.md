# Convex Backend Action Plan for "This or That" Application

## Project Overview
Building a daily voting app where users answer "this or that" questions with global real-time percentages, WLD-based monetization, and on-chain action logging.

## Architecture Overview

### Data Flow
1. **Daily Questions**: Generated once per day, stored in Convex
2. **User Actions**: Tracked in Convex, logged on-chain via Cairo contract
3. **Live Percentages**: Atomic counts in Convex with real-time subscriptions
4. **Entitlements**: WLD payment verification grants access in Convex

### Key Components
- **Convex**: Source of truth for all data and business logic
- **Cairo Contract**: Minimal action logger (handled separately)
- **Frontend**: Next.js app with real-time updates

## Convex Schema Design

### Tables Required

#### 1. `questions`
```typescript
{
  _id: Id<"questions">,
  date: string, // YYYY-MM-DD format
  optionA: string,
  optionB: string,
  category?: string,
  isActive: boolean,
  totalVotes: number,
  votesA: number,
  votesB: number,
}
```

#### 2. `userAnswers`
```typescript
{
  _id: Id<"userAnswers">,
  userId: string, // Worldcoin user ID
  questionId: Id<"questions">,
  choice: "A" | "B",
  timestamp: number,
  actionId: string, // Unique ID for Cairo contract logging
  onChainLogged: boolean,
}
```

#### 3. `entitlements`
```typescript
{
  _id: Id<"entitlements">,
  userId: string,
  type: "premium" | "daily",
  expiresAt: number,
  wldTransactionHash?: string,
  granted: boolean,
}
```

#### 4. `dailySets`
```typescript
{
  _id: Id<"dailySets">,
  date: string, // YYYY-MM-DD
  questionIds: Id<"questions">[],
  isGenerated: boolean,
}
```

## Convex Functions Implementation Plan

### 1. Question Management

#### `generateDailyQuestions.ts` (Action)
- Check if today's questions already exist
- Generate new question set if needed
- Store questions and create daily set entry
- **Triggers**: Scheduled job or first user of the day

#### `getTodaysQuestions.ts` (Query)
- Fetch active questions for current date
- Return with current vote percentages
- **Used by**: Frontend to display questions

### 2. User Voting System

#### `submitAnswer.ts` (Mutation)
- Validate user hasn't already answered today
- Generate unique action_id for Cairo logging
- Atomically update question vote counts
- Store user answer record
- **Returns**: action_id for on-chain logging

#### `getUserTodaysAnswers.ts` (Query)
- Get user's answers for today's questions
- **Used by**: Frontend to show answered state

### 3. Real-time Updates

#### `subscribeToQuestionStats.ts` (Query)
- Live subscription to question vote percentages
- **Used by**: Frontend for real-time percentage updates

#### `getAllQuestionStats.ts` (Query)
- Get current percentages for all today's questions
- **Used by**: Initial page load

### 4. Entitlement System

#### `verifyPayment.ts` (Action)
- Verify WLD payment on Optimism
- Grant appropriate entitlement
- **Triggers**: After payment confirmation

#### `checkUserEntitlement.ts` (Query)
- Check if user has valid entitlements
- **Used by**: Gate premium features

#### `grantEntitlement.ts` (Mutation)
- Internal function to grant entitlements
- **Used by**: Payment verification flow

### 5. Analytics & History

#### `getDailyStats.ts` (Query)
- Get historical voting data
- **Used by**: Analytics dashboard

#### `getUserHistory.ts` (Query)
- Get user's voting history
- **Used by**: User profile

### 6. On-chain Integration Helpers

#### `getActionsToLog.ts` (Query)
- Get unlogged actions for batch processing
- **Used by**: Background job to sync with Cairo

#### `markActionLogged.ts` (Mutation)
- Mark action as logged on-chain
- **Used by**: After successful Cairo transaction

## Implementation Phases

### Phase 1: Core Question & Voting System
1. Set up Convex schema
2. Implement question generation
3. Implement voting logic
4. Add real-time subscriptions

### Phase 2: Entitlement System
1. Implement payment verification
2. Add entitlement checks
3. Gate features based on entitlements

### Phase 3: On-chain Integration
1. Add action tracking for Cairo contract
2. Implement batch logging helpers
3. Add sync status tracking

### Phase 4: Analytics & Polish
1. Add historical data queries
2. Implement user statistics
3. Add admin functions for question management

## Security Considerations

1. **Input Validation**: All user inputs validated
2. **Atomic Operations**: Vote counting uses atomic updates
3. **Idempotency**: Prevent double voting
4. **Rate Limiting**: Prevent spam attacks
5. **Action IDs**: Unique identifiers prevent replay attacks

## Real-time Architecture

- **Convex Subscriptions**: Automatic real-time updates
- **Optimistic Updates**: Fast UI feedback
- **Conflict Resolution**: Handle concurrent votes gracefully

## Error Handling

1. **Graceful Degradation**: App works without real-time updates
2. **Retry Logic**: For failed on-chain logging
3. **Validation Errors**: Clear user feedback
4. **Payment Failures**: Proper rollback handling

## Testing Strategy

1. **Unit Tests**: Individual function testing
2. **Integration Tests**: End-to-end voting flow
3. **Load Tests**: Concurrent voting scenarios
4. **Edge Cases**: Network failures, duplicate votes

## Deployment Considerations

1. **Environment Variables**: API keys, contract addresses
2. **Scheduled Jobs**: Daily question generation
3. **Database Indices**: Optimize query performance
4. **Monitoring**: Error tracking and performance metrics