import { beforeEach, describe, expect, it } from 'vitest'
import { createSubMarket } from './config-service'
import { readMockState, resetMockState, updateMockState } from './repository'

describe('submarket activation', () => {
  beforeEach(() => resetMockState())

  it('creates one market, switches to it, and preserves shared brand knowledge', async () => {
    const before = readMockState()
    const result = await createSubMarket({ country: '日本', language: '日语' })
    const after = readMockState()

    expect(after.config.markets).toHaveLength(before.config.markets.length + 1)
    expect(after.config.activeMarketId).toBe(result.marketId)
    expect(after.config.markets.find(market => market.id === result.marketId)).toMatchObject({ marketCountry: '日本', marketLanguage: '日语', status: 1 })
    expect(after.config.brand).toEqual(before.config.brand)
    expect(after.config.personas).toEqual(before.config.personas)
    expect(after.config.questions).toEqual(before.config.questions)
    expect(after.config.personas).not.toBe(before.config.personas)
    expect(after.config.questions).not.toBe(before.config.questions)
    await expect(createSubMarket({ country: '日本', language: '日语' })).rejects.toThrow('已存在')
    expect(readMockState().config.markets).toHaveLength(before.config.markets.length + 1)
  })

  it('restores defaults for a submarket created before defaults were available', async () => {
    await createSubMarket({ country: '日本', language: '日语' })
    updateMockState((draft) => {
      draft.config.personas = []
      draft.config.questions = []
    })

    const restored = readMockState()
    expect(restored.config.personas.length).toBeGreaterThan(0)
    expect(restored.config.questions.length).toBeGreaterThan(0)
    expect(restored.config.markets).toHaveLength(4)
  })
})
