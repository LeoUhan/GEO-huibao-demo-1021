import { beforeEach, describe, expect, it } from 'vitest'
import { completeWizardStep, createSubMarket, createWizard, getMarketEntryStatus, switchMarket } from './config-service'
import { readMockState, resetMockState, updateMockState } from './repository'

describe('submarket activation', () => {
  beforeEach(() => resetMockState())

  it('creates one market, switches to it, and preserves shared brand knowledge', async () => {
    const before = readMockState()
    const result = await createSubMarket({ country: '日本', language: '日语' })
    const after = readMockState()

    expect(after.config.markets).toHaveLength(before.config.markets.length + 1)
    expect(after.config.activeMarketId).toBe(result.marketId)
    expect(after.config.markets.find(market => market.id === result.marketId)).toMatchObject({ marketCountry: '日本', marketLanguage: '日语', status: 2 })
    expect(after.config.brand).toEqual(before.config.brand)
    expect(after.config.personas).toEqual(before.config.personas)
    expect(after.config.questions).toEqual(before.config.questions)
    expect(after.config.personas).not.toBe(before.config.personas)
    expect(after.config.questions).not.toBe(before.config.questions)
    await expect(createSubMarket({ country: '日本', language: '日语' })).rejects.toThrow('已存在')
    expect(readMockState().config.markets).toHaveLength(before.config.markets.length + 1)
  })

  it('keeps the occupied market while configuring and enables it only after the final step', async () => {
    const result = await createSubMarket({ country: '日本', language: '日语' })
    await createWizard()
    expect((await getMarketEntryStatus()).entryStatus).toBe('CONTINUE_WIZARD')

    await switchMarket(1)
    expect((await getMarketEntryStatus()).entryStatus).toBe('CONFIGURED')
    await switchMarket(result.marketId)
    expect((await getMarketEntryStatus()).entryStatus).toBe('CONTINUE_WIZARD')

    await completeWizardStep(4)
    expect(readMockState().config.markets.find(market => market.id === result.marketId)?.status).toBe(1)
    expect((await getMarketEntryStatus()).entryStatus).toBe('CONFIGURED')
  })

  it('keeps the initial onboarding unfinished and can activate an unused AI-site market', async () => {
    await createWizard()
    expect((await getMarketEntryStatus()).entryStatus).toBe('CONTINUE_WIZARD')

    resetMockState()
    updateMockState((draft) => {
      draft.config.markets.push({ id: 9, marketType: 2, status: 0, marketCountry: '日本', marketLanguage: '日语', subSiteName: 'APW Waterjet' })
    })
    const result = await createSubMarket({ country: '日本', language: '日语' })
    expect(result.marketId).toBe(9)
    expect(readMockState().config.markets.find(market => market.id === 9)?.status).toBe(2)
    expect(readMockState().config.markets).toHaveLength(4)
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
