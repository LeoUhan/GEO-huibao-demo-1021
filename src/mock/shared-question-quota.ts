import { readMockState } from './repository'

export function sharedQuestionQuota(currentMarketCount: number, limit: number) {
  const state = readMockState()
  const otherUsed = state.config.markets
    .filter(market => market.id !== state.config.activeMarketId && market.status === 1)
    .reduce((total, market) => total + (state.config.questionsByMarket?.[market.id]?.filter(question => question.isFirstSelected === 1 && question.status === 1).length ?? 0), 0)
  const used = currentMarketCount + otherUsed
  return { current: currentMarketCount, other: otherUsed, used, remaining: Math.max(0, limit - used), limit }
}
