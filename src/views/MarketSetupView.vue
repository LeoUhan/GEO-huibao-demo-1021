<script setup lang="ts">
import type { BuyerPersonaRecord, GeoDictionaryItem, MarketThemeRecord, MonitoringQuestionRecord } from '../api/geo-config'
import type { MonitoringQuestion } from '../components/onboarding/monitoring-questions/monitoring-question-data'
import type { DropdownSelectOption } from '../components/ui/ce/dropdown-select/types'
import type { BuyerPersona } from '../types'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { addPersona, addQuestion, completePersonaStep, completeQuestionStep, completeWizardStep, createSubMarket, createWizard, deletePersona, getActivePlan, getDictionary, getMarketPersonas, getMarketQuestions, getMarketThemes, updateFirstSelected, updatePersona, updateQuestion } from '../api/geo-config'
import { getSchedule, saveSchedule } from '../api/monitoring'
import BuyerPersonaStep from '../components/onboarding/buyer-persona/BuyerPersonaStep.vue'
import { defaultMonitoringPlatformsForPlan, frequencyForPlan } from '../components/onboarding/monitoring-plan/monitoring-plan'
import MonitoringPlanStep from '../components/onboarding/monitoring-plan/MonitoringPlanStep.vue'
import { inferMonitoringKeyword } from '../components/onboarding/monitoring-questions/monitoring-question-data'
import MonitoringQuestionStep from '../components/onboarding/monitoring-questions/MonitoringQuestionStep.vue'
import OnboardingSteps from '../components/onboarding/shared/OnboardingSteps.vue'
import DropdownSelect from '../components/ui/ce/dropdown-select/DropdownSelect.vue'
import Spinner from '../components/ui/ce/spinner/Spinner.vue'
import { useServerMarkets } from '../composables/use-server-markets'
import { visibilityMonitoringData } from '../data/visibility-monitoring-data'
import { marketSetupSteps, useMarketContextStore } from '../stores/market-context'

const route = useRoute()
const router = useRouter()
const marketContext = useMarketContextStore()
const serverMarkets = useServerMarkets()
const errors = ref<Record<string, string>>({})
const workflowError = ref('')
const saving = ref(false)
const personaSaving = ref(false)
const questionSelectionSaving = ref(false)
const showMarketConfirmation = ref(false)
const marketChoices = [
  { country: '日本', languages: ['日语'] },
  { country: '美国', languages: ['英语'] },
  { country: '英国', languages: ['英语'] },
  { country: '法国', languages: ['法语'] },
  { country: '德国', languages: ['德语'] },
  { country: '西班牙', languages: ['西班牙语'] },
]
const backendPersonas = ref<BuyerPersonaRecord[]>([])
const backendQuestions = ref<MonitoringQuestionRecord[]>([])
const backendThemes = ref<MarketThemeRecord[]>([])
const dictionaries = ref<Record<string, GeoDictionaryItem[]>>({})
const serverSchedule = ref<Awaited<ReturnType<typeof getSchedule>>>(null)
const questionLimit = ref<number | undefined>()
const draft = computed(() => marketContext.setupDraft)
const currentMarket = computed(() => draft.value?.market ?? '')
const currentLanguage = computed(() => draft.value?.language ?? '')
const countryOptions = computed<DropdownSelectOption[]>(() => marketChoices
  .filter(choice => choice.languages.some(language => !serverMarkets.items.value.some(market => market.country === choice.country && market.language === language)))
  .map(choice => ({ value: choice.country, label: choice.country })))
const languageOptions = computed<DropdownSelectOption[]>(() => (marketChoices.find(choice => choice.country === draft.value?.market)?.languages ?? [])
  .filter(language => !serverMarkets.items.value.some(market => market.country === draft.value?.market && market.language === language))
  .map(language => ({ value: language, label: language })))
const dictionaryOptions = (name: string) => (dictionaries.value[name] ?? []).map(item => ({ value: item.dictValue, label: item.dictLabel }))
const personaTypeOptions = computed(() => dictionaryOptions('persona_type'))
const purchaseStageOptions = computed(() => dictionaryOptions('purchase_stage'))
const intentOptions = computed(() => dictionaryOptions('intent_type'))
const questionTypeOptions = computed(() => dictionaryOptions('question_type'))
const focusOptions = computed(() => dictionaryOptions('focus_type'))
const personaQuestionOptions = computed<DropdownSelectOption[]>(() => backendPersonas.value.map(persona => ({ value: String(persona.id), label: persona.personaName })))
const serverQuestionCandidates = computed<MonitoringQuestion[]>(() => {
  const personaById = new Map(backendPersonas.value.map(item => [item.id, item.personaName]))
  const themeById = new Map(backendThemes.value.map(item => [item.id, item.themeName]))
  const label = (kind: string, value: string) => (dictionaries.value[kind] ?? []).find(item => item.dictValue === value)?.dictLabel ?? value
  return [...backendQuestions.value.map(question => ({
    id: String(question.id),
    question: question.questionContent,
    keyword: question.keyword?.trim() || (question.themeId ? themeById.get(question.themeId) ?? '' : '') || visibilityMonitoringData.questions.find(candidate => candidate.question === question.questionContent)?.keyword || inferMonitoringKeyword(question.questionContent),
    type: label('question_type', question.questionType),
    persona: personaById.get(question.personaId) ?? String(question.personaId),
    purchaseStage: label('purchase_stage', question.purchaseStage),
    intent: label('intent_type', question.intentType),
    mainConcern: question.focusType ? label('focus_type', question.focusType) : '—',
    personaId: question.personaId,
    questionTypeCode: question.questionType,
    purchaseStageCode: question.purchaseStage,
    intentCode: question.intentType,
    focusCode: question.focusType ?? undefined,
  })), ...(draft.value?.customMonitoringQuestions ?? []).filter(question => !backendQuestions.value.some(item => String(item.id) === question.id))]
})
const safeReturnTo = computed(() => {
  const returnTo = route.query.returnTo
  return typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/report-center'
})

if (!marketContext.setupDraft)
  marketContext.beginMarketSetup()

onMounted(() => void serverMarkets.load())

function updateCountry(value: string) {
  marketContext.updateSetupMarket(value, '')
  errors.value = {}
}

function updateLanguage(value: string) {
  marketContext.updateSetupMarket(draft.value?.market ?? '', value)
  errors.value = {}
}

function requestNext() {
  if (marketContext.setupStep === 0) {
    if (!draft.value?.market || !draft.value?.language) {
      errors.value = { market: '请选择国家 / 地区和监测语言。' }
      return
    }
    showMarketConfirmation.value = true
    return
  }
  void goNext()
}

function confirmMarket() {
  showMarketConfirmation.value = false
  void goNext()
}

async function loadBoundMarketConfiguration() {
  const dictionaryTypes = ['persona_type', 'purchase_stage', 'company_scale', 'decision_role', 'intent_type', 'question_type', 'focus_type', 'ai_platform', 'monitor_frequency']
  const [personas, questions, themes, schedule, activePlan, ...dicts] = await Promise.all([
    getMarketPersonas(),
    getMarketQuestions(),
    getMarketThemes(),
    getSchedule(),
    getActivePlan(),
    ...dictionaryTypes.map(type => getDictionary(type)),
  ])
  backendPersonas.value = personas
  backendQuestions.value = questions
  backendThemes.value = themes
  serverSchedule.value = schedule
  questionLimit.value = activePlan.quota.questionCountLimit
  dictionaries.value = Object.fromEntries(dictionaryTypes.map((type, index) => [type, dicts[index] as GeoDictionaryItem[]]))
  const personasForEditor: BuyerPersona[] = personas.map(persona => ({
    id: String(persona.id),
    type: persona.personaType,
    purchaseStage: persona.purchaseStages?.[0] ?? '',
    purchaseStages: [...(persona.purchaseStages ?? [])],
    actualRole: persona.actualPosition ?? '',
    industry: persona.industry ?? '',
    companySize: persona.companyScale ?? '',
    decisionRole: persona.decisionRole ?? '',
    purchaseTrigger: persona.purchaseTrigger ?? '',
    purchaseBudget: persona.purchaseBudget ?? '',
    purchaseCycle: persona.purchaseCycle ?? '',
    discoveryChannel: persona.infoChannels ?? '',
      commonQuestions: persona.commonQuestions ?? '',
  }))
  marketContext.updateSetupPersonas(personasForEditor)
  marketContext.updateSetupQuestionSelection(questions.filter(question => question.isFirstSelected === 1).map(question => String(question.id)))
  marketContext.updateSetupPlatforms(defaultMonitoringPlatformsForPlan(activePlan.quota.planCode, activePlan.quota.planName))
  marketContext.updateSetupFrequency(frequencyForPlan(activePlan.quota.planCode, activePlan.quota.planName, schedule?.scheduleType))
}

async function savePersonasImmediately(nextPersonas: BuyerPersona[]) {
  const current = new Map(backendPersonas.value.map(persona => [String(persona.id), persona]))
  const next = new Map(nextPersonas.map(persona => [persona.id, persona]))
  let updated = [...backendPersonas.value]
  try {
    for (const [id, persona] of current) {
      if (!next.has(id)) {
        await deletePersona(persona.id)
        updated = updated.filter(item => item.id !== persona.id)
      }
    }
    for (const persona of nextPersonas) {
      const personaName = personaTypeOptions.value.find(option => option.value === persona.type)?.label ?? persona.type
      const payload = {
        personaName,
        personaType: persona.type,
        actualPosition: persona.actualRole || undefined,
        industry: persona.industry || undefined,
        companyScale: persona.companySize || undefined,
        decisionRole: persona.decisionRole || undefined,
        purchaseTrigger: persona.purchaseTrigger || undefined,
        purchaseBudget: persona.purchaseBudget || undefined,
        purchaseCycle: persona.purchaseCycle || undefined,
        infoChannels: persona.discoveryChannel || undefined,
        purchaseStages: persona.purchaseStages ?? (persona.purchaseStage ? [persona.purchaseStage] : []),
      }
      const existing = current.get(persona.id)
      if (existing && (
        existing.personaName !== payload.personaName
        || existing.personaType !== payload.personaType
        || (existing.actualPosition ?? undefined) !== payload.actualPosition
        || (existing.industry ?? undefined) !== payload.industry
        || (existing.companyScale ?? undefined) !== payload.companyScale
        || (existing.decisionRole ?? undefined) !== payload.decisionRole
        || (existing.purchaseTrigger ?? undefined) !== payload.purchaseTrigger
        || (existing.purchaseBudget ?? undefined) !== payload.purchaseBudget
        || (existing.purchaseCycle ?? undefined) !== payload.purchaseCycle
        || (existing.infoChannels ?? undefined) !== payload.infoChannels
        || (existing.purchaseStages ?? []).join('\u0000') !== payload.purchaseStages.join('\u0000')
      )) {
        await updatePersona(existing.id, payload)
        updated = updated.map(item => item.id === existing.id
          ? { ...item, ...payload, actualPosition: payload.actualPosition ?? null, industry: payload.industry ?? null, companyScale: payload.companyScale ?? null, decisionRole: payload.decisionRole ?? null, purchaseTrigger: payload.purchaseTrigger ?? null, purchaseBudget: payload.purchaseBudget ?? null, purchaseCycle: payload.purchaseCycle ?? null, infoChannels: payload.infoChannels ?? null }
          : item)
      }
      else if (!existing) {
        const id = await addPersona(payload)
        updated.push({
          id,
          ...payload,
          actualPosition: payload.actualPosition ?? null,
          industry: payload.industry ?? null,
          companyScale: payload.companyScale ?? null,
          decisionRole: payload.decisionRole ?? null,
          purchaseTrigger: payload.purchaseTrigger ?? null,
          purchaseBudget: payload.purchaseBudget ?? null,
          purchaseCycle: payload.purchaseCycle ?? null,
          infoChannels: payload.infoChannels ?? null,
          description: null,
          focusTopics: null,
          sourceType: 1,
          status: 1,
        })
      }
    }
  }
  catch (cause) {
    await loadBoundMarketConfiguration()
    throw cause
  }
  backendPersonas.value = updated
  const savedPersonas = updated.map(persona => ({
    id: String(persona.id),
    type: persona.personaType,
    purchaseStage: persona.purchaseStages?.[0] ?? '',
    purchaseStages: [...(persona.purchaseStages ?? [])],
    actualRole: persona.actualPosition ?? '',
    industry: persona.industry ?? '',
    companySize: persona.companyScale ?? '',
    decisionRole: persona.decisionRole ?? '',
    purchaseTrigger: persona.purchaseTrigger ?? '',
    purchaseBudget: persona.purchaseBudget ?? '',
    purchaseCycle: persona.purchaseCycle ?? '',
    discoveryChannel: persona.infoChannels ?? '',
      commonQuestions: persona.commonQuestions ?? '',
  }))
  marketContext.updateSetupPersonas(savedPersonas)
  return savedPersonas
}

async function saveQuestionSelectionImmediately(ids: string[]) {
  if (questionSelectionSaving.value)
    return
  const questionIds = ids.map(id => Number(id)).filter(Number.isSafeInteger)
  if (!ids.length || questionIds.length !== ids.length)
    throw new Error('至少选择一条已保存的监测问题。')
  questionSelectionSaving.value = true
  try {
    await updateFirstSelected({ questionIds, candidateIds: [] })
    marketContext.updateSetupQuestionSelection(ids)
    backendQuestions.value = backendQuestions.value.map(question => ({ ...question, isFirstSelected: ids.includes(String(question.id)) ? 1 : 0 }))
  }
  finally {
    questionSelectionSaving.value = false
  }
}

async function saveCustomQuestionImmediately(question: MonitoringQuestion) {
  if (!question.personaId || !question.questionTypeCode || !question.purchaseStageCode || !question.intentCode || !question.focusCode)
    throw new Error(`自定义问题“${question.question}”缺少后端必填编码，请补全后重试。`)
  const id = await addQuestion({
    questionContent: question.question,
    keyword: question.keyword,
    questionType: question.questionTypeCode,
    personaId: question.personaId,
    purchaseStage: question.purchaseStageCode,
    intentType: question.intentCode,
    focusType: question.focusCode,
  })
  backendQuestions.value = [...backendQuestions.value, {
    id,
    questionContent: question.question,
    themeId: null,
    questionType: question.questionTypeCode,
    personaId: question.personaId,
    purchaseStage: question.purchaseStageCode,
    intentType: question.intentCode,
    focusType: question.focusCode,
    isFirstSelected: 0,
    sourceType: 1,
    status: 1,
  }]
  return { ...question, id: String(id) }
}

async function persistPersonas() {
  if (!draft.value!.buyerPersonas.length)
    throw new Error('请至少添加一套买家人设后再继续。')
  await completePersonaStep()
}

async function persistQuestions() {
  if (!draft.value!.selectedMonitoringQuestionIds.length)
    throw new Error('至少选择一条监测问题后才能完成该步骤。')
  await completeQuestionStep()
}

async function persistPlan() {
  await saveSchedule({
    scheduleType: draft.value!.frequency,
    executeTime: serverSchedule.value?.executeTime ?? '05:00',
    repeatCount: serverSchedule.value?.repeatCount ?? 1,
  })
  await completeWizardStep(4)
}

async function removePersonaImmediately(id: string) {
  if (!draft.value || draft.value.buyerPersonas.length <= 1) {
    workflowError.value = '至少保留一套买家人设。'
    return
  }
  if (personaSaving.value)
    return
  personaSaving.value = true
  workflowError.value = ''
  try {
    await savePersonasImmediately(draft.value.buyerPersonas.filter(persona => persona.id !== id))
  }
  catch (cause) {
    workflowError.value = cause instanceof Error ? cause.message : '删除买家人设失败'
  }
  finally {
    personaSaving.value = false
  }
}

async function persistPersonasImmediately(personas: BuyerPersona[]) {
  personaSaving.value = true
  workflowError.value = ''
  try {
    return await savePersonasImmediately(personas)
  }
  catch (cause) {
    workflowError.value = cause instanceof Error ? cause.message : '保存买家人设失败'
    throw cause
  }
  finally {
    personaSaving.value = false
  }
}

async function handleQuestionSelection(ids: string[]) {
  workflowError.value = ''
  try {
    await saveQuestionSelectionImmediately(ids)
  }
  catch (cause) {
    workflowError.value = cause instanceof Error ? cause.message : '更新监测问题失败'
  }
}

async function addCustomQuestion(question: MonitoringQuestion) {
  marketContext.addSetupQuestion(question)
  await handleQuestionSelection([...draft.value!.selectedMonitoringQuestionIds, question.id])
}

async function persistEditedQuestion(question: MonitoringQuestion) {
  const id = Number(question.id)
  if (!Number.isSafeInteger(id) || !question.personaId || !question.questionTypeCode || !question.purchaseStageCode || !question.intentCode || !question.focusCode)
    throw new Error('该监测问题缺少可保存的后端字段，请重新读取后重试。')
  await updateQuestion(id, {
    questionContent: question.question,
    keyword: question.keyword,
    questionType: question.questionTypeCode,
    personaId: question.personaId,
    purchaseStage: question.purchaseStageCode,
    intentType: question.intentCode,
    focusType: question.focusCode,
  })
  backendQuestions.value = backendQuestions.value.map((item) => {
    if (item.id !== id)
      return item
    return {
      ...item,
      questionContent: question.question,
      keyword: question.keyword,
      questionType: question.questionTypeCode!,
      personaId: question.personaId!,
      purchaseStage: question.purchaseStageCode!,
      intentType: question.intentCode!,
      focusType: question.focusCode!,
    }
  })
  return question
}

async function persistCustomQuestion(question: MonitoringQuestion) {
  workflowError.value = ''
  try {
    return await saveCustomQuestionImmediately(question)
  }
  catch (cause) {
    workflowError.value = cause instanceof Error ? cause.message : '添加自定义问题失败'
    throw cause
  }
}

function goPrevious() {
  marketContext.stepSetup(-1)
}

async function goNext() {
  if (!draft.value)
    return
  if (marketContext.setupStep === 0 && (!draft.value.market || !draft.value.language)) {
    errors.value = {
      market: draft.value.market ? '' : '请选择目标市场',
      language: draft.value.language ? '' : '请选择语言',
    }
    return
  }
  workflowError.value = ''
  saving.value = true
  try {
    if (marketContext.setupStep === 0) {
      if (!draft.value.market || !draft.value.language)
        throw new Error('请选择国家 / 地区和监测语言。')
      await createSubMarket({ country: draft.value.market, language: draft.value.language })
      await createWizard()
      await loadBoundMarketConfiguration()
    }
    else if (marketContext.setupStep === 1) {
      await persistPersonas()
    }
    else if (marketContext.setupStep === 2) {
      await persistQuestions()
    }
    else {
      await persistPlan()
      marketContext.cancelMarketSetup()
      await serverMarkets.load()
      await router.push(safeReturnTo.value)
      return
    }
  }
  catch (error) {
    workflowError.value = error instanceof Error ? error.message : '市场配置保存失败'
    return
  }
  finally {
    saving.value = false
  }
  if (marketContext.setupStep === marketSetupSteps.length - 1) {
    void router.push(safeReturnTo.value)
    return
  }
  marketContext.stepSetup(1)
}

function cancel() {
  marketContext.cancelMarketSetup()
  void router.push(safeReturnTo.value)
}
</script>

<template>
  <main v-if="draft" class="onboarding-page market-setup-page">
    <div class="onboarding-page__inner">
      <template v-if="marketContext.setupStep === 0">
        <header class="page-header">
          <div>
            <h1 class="page-header__title">
              新增子市场
            </h1>
          </div>
          <span v-if="serverMarkets.activeMarket.value" class="market-setup-page__reused">当前：{{ serverMarkets.activeMarket.value.country }} · {{ serverMarkets.activeMarket.value.language }}</span>
        </header>
        <OnboardingSteps :current-step="marketContext.setupStep" :steps="marketSetupSteps" />
        <section class="knowledge-panel market-setup-page__panel" aria-labelledby="market-setup-title">
          <header class="knowledge-panel__header">
            <div>
              <h2 id="market-setup-title" class="knowledge-panel__title">选择目标市场</h2>
              <p class="market-setup-page__description">
                为同一品牌配置新的目标市场与监测语言。
              </p>
            </div>
          </header>
          <div class="market-setup-page__body">
            <div class="market-setup-page__form">
              <label class="market-setup-page__field-label" for="new-market-country">国家 / 地区</label>
              <DropdownSelect id="new-market-country" :model-value="draft.market" :options="countryOptions" ariaLabel="国家 / 地区" @update:model-value="updateCountry" />
              <label class="market-setup-page__field-label" for="new-market-language">监测语言</label>
              <DropdownSelect id="new-market-language" :model-value="draft.language" :options="languageOptions" ariaLabel="监测语言" @update:model-value="updateLanguage" />
              <p class="market-setup-page__description">该市场将使用同一网站域名与品牌知识。</p>
            </div>
            <div class="market-setup-page__reuse-note">
              <div class="market-setup-page__reuse-flow"><span>现有品牌知识</span><span aria-hidden="true">→</span><span>{{ draft.market || '新市场' }}</span></div>
              <div><strong>品牌知识自动复用</strong><p>无需再次填写品牌信息</p></div>
            </div>
            <div v-if="serverMarkets.loading.value && !serverMarkets.items.value.length" class="market-setup-page__loading" role="status" aria-label="加载市场">
              <Spinner variant="ring" aria-hidden="true" />
            </div>
            <p v-else-if="!countryOptions.length && !serverMarkets.error.value" class="market-setup-page__description">
              当前没有可新增的市场。
            </p>
            <p v-if="serverMarkets.error.value" class="market-setup-page__error" role="alert">
              市场列表加载失败：{{ serverMarkets.error.value }} <button type="button" @click="serverMarkets.load()">
                重试
              </button>
            </p>
            <p v-if="errors.market" id="new-market-error" class="market-setup-page__error" role="alert">
              {{ errors.market }}
            </p>
          </div>
        </section>
      </template>

      <BuyerPersonaStep
        v-else-if="marketContext.setupStep === 1"
        :current-step="marketContext.setupStep"
        :steps="marketSetupSteps"
        :personas="draft.buyerPersonas"
        :market="currentMarket"
        market-setup
        :type-options="personaTypeOptions"
        :stage-options="purchaseStageOptions"
        :persist-personas="persistPersonasImmediately"
        :saving="personaSaving"
        @saved="marketContext.updateSetupPersonas"
        @remove-requested="removePersonaImmediately"
      />

      <MonitoringQuestionStep
        v-else-if="marketContext.setupStep === 2"
        :current-step="marketContext.setupStep"
        :steps="marketSetupSteps"
        :market="currentMarket"
        :language="currentLanguage"
        market-setup
        :selected-ids="draft.selectedMonitoringQuestionIds"
        :custom-questions="draft.customMonitoringQuestions"
        :candidate-questions="serverQuestionCandidates"
        :persona-options="personaQuestionOptions"
        :type-options="questionTypeOptions"
        :stage-options="purchaseStageOptions"
        :intent-options="intentOptions"
        :focus-options="focusOptions"
        :question-limit="questionLimit"
        :selection-saving="questionSelectionSaving"
        :persist-question="persistCustomQuestion"
        :persist-edited-question="persistEditedQuestion"
        @selection-changed="handleQuestionSelection"
        @custom-question-added="addCustomQuestion"
      />

      <MonitoringPlanStep
        v-else
        :current-step="marketContext.setupStep"
        :steps="marketSetupSteps"
        :frequency="draft.frequency"
        :platforms="draft.platforms"
        market-setup
        :market="currentMarket"
      />
    </div>

    <footer class="market-setup-page__footer">
      <span>{{ marketContext.setupStep + 1 }} / 4 · {{ marketSetupSteps[marketContext.setupStep] }}</span>
      <div>
        <button v-if="marketContext.setupStep === 0" class="market-setup-page__cancel" type="button" @click="cancel">
          取消新增
        </button>
        <button v-else-if="marketContext.setupStep > 1" class="market-setup-page__cancel" type="button" @click="goPrevious">
          上一步
        </button>
        <p v-if="workflowError" class="market-setup-page__error" role="alert">
          {{ workflowError }}
        </p>
        <button class="market-setup-page__next" type="button" :disabled="saving || (marketContext.setupStep === 0 && (!draft.market || !draft.language))" :aria-busy="saving" @click="requestNext">
          <Spinner v-if="saving" variant="ring" aria-hidden="true" />
          {{ marketContext.setupStep === 3 ? '完成并开始首次监测' : marketContext.setupStep === 0 ? '下一步：买家人设' : '下一步' }}
        </button>
      </div>
    </footer>
    <div v-if="showMarketConfirmation" class="market-setup-page__modal-backdrop" @click.self="showMarketConfirmation = false">
      <section class="market-setup-page__modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-market-title" aria-describedby="confirm-market-warning">
        <button class="market-setup-page__modal-close" type="button" aria-label="关闭" @click="showMarketConfirmation = false">×</button>
        <h2 id="confirm-market-title">确认开启{{ draft.market }}市场？</h2>
        <div class="market-setup-page__modal-summary"><span>目标市场</span><strong>{{ draft.market }} · {{ draft.language }}</strong></div>
        <div id="confirm-market-warning" class="market-setup-page__modal-warning"><strong>开启后将占用 1 个市场额度</strong><p>确认后立即扣除 1 个市场额度。该市场额度不可撤回或释放。</p></div>
        <p>确认后将进入买家人设配置。</p>
        <div class="market-setup-page__modal-actions"><button type="button" @click="showMarketConfirmation = false">返回修改</button><button type="button" @click="confirmMarket">确认开启并继续</button></div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.market-setup-page { min-height: 100vh; padding-bottom: 92px; background: var(--background-page); }
.market-setup-page__reused { padding: 2px 8px; border: 1px solid var(--status-success-border); border-radius: var(--radius-tag); color: var(--status-success-foreground); background: var(--status-success-background); font-size: var(--font-size-caption); line-height: var(--line-height-caption); font-weight: 600; white-space: nowrap; }
.market-setup-page__panel { overflow: hidden; }
.market-setup-page__description { margin: 6px 0 0; color: var(--text-muted); font-size: var(--font-size-body); line-height: var(--line-height-body); }
.market-setup-page__loading { display: flex; justify-content: center; padding: 12px; --spinner-color: var(--action-accent); }
.market-setup-page__field-label { color: var(--text-secondary); font-size: var(--font-size-body); line-height: var(--line-height-body); font-weight: 600; }
.market-setup-page__error { margin: -12px 0 0; color: var(--status-error-foreground); font-size: var(--font-size-caption); line-height: var(--line-height-caption); }
.market-setup-page__body { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(280px, .8fr); gap: 28px; padding: 30px; }
.market-setup-page__form { display: grid; gap: 12px; }
.market-setup-page__form .market-setup-page__description { margin-top: 4px; }
.market-setup-page__reuse-flow { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; color: var(--text-primary); font-weight: 600; }
.market-setup-page__reuse-flow span:first-child,.market-setup-page__reuse-flow span:last-child { padding: 10px; border: 1px solid var(--border-default); border-radius: 8px; background: var(--background-primary); }
.market-setup-page__reuse-note { display: block; }
.market-setup-page__modal-backdrop { position: fixed; z-index: 50; inset: 0; display: grid; place-items: center; padding: 20px; background: rgb(23 38 68 / 48%); }
.market-setup-page__modal { position: relative; width: min(100%, 620px); box-sizing: border-box; padding: 30px; border-radius: 16px; background: var(--background-primary); box-shadow: 0 24px 70px rgb(14 30 55 / 22%); }
.market-setup-page__modal h2 { margin: 0 0 24px; color: var(--text-primary); font-size: 24px; }
.market-setup-page__modal-close { position: absolute; top: 18px; right: 22px; border: 0; background: transparent; color: var(--text-muted); font: inherit; font-size: 28px; cursor: pointer; }
.market-setup-page__modal-summary { display: flex; gap: 30px; padding: 16px; border-radius: 9px; background: var(--background-secondary); }
.market-setup-page__modal-warning { margin: 20px 0; padding: 18px; border: 1px solid #f3d28e; border-radius: 9px; background: #fff8e8; color: #74430c; }
.market-setup-page__modal-warning p { margin: 6px 0 0; }
.market-setup-page__modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 30px; }
.market-setup-page__modal-actions button { padding: 10px 16px; border: 1px solid var(--border-default); border-radius: 8px; background: var(--background-primary); color: var(--text-primary); font: inherit; cursor: pointer; }
.market-setup-page__modal-actions button:last-child { border-color: var(--action-accent); background: var(--action-accent); color: white; }
.market-setup-page__reuse-note { padding: 22px; border: 1px solid var(--status-success-border); border-radius: 12px; color: var(--status-success-foreground); background: var(--status-success-background); }
.market-setup-page__reuse-note > span { display: grid; width: 24px; height: 24px; flex: 0 0 24px; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--status-success-foreground) 12%, white); font-weight: 750; }
.market-setup-page__reuse-note strong { font-size: 14px; }
.market-setup-page__reuse-note p { margin: 2px 0 0; color: var(--text-secondary); font-size: var(--font-size-body); line-height: var(--line-height-body); }
.market-setup-page__footer { position: fixed; z-index: 20; right: 0; bottom: 0; left: 0; display: flex; min-height: 72px; align-items: center; justify-content: space-between; gap: 16px; padding: 12px max(24px, calc((100vw - 1480px) / 2)); border-top: 1px solid var(--border-divider); background: var(--background-primary); }
.market-setup-page__footer > span { color: var(--text-muted); font-size: var(--font-size-caption); line-height: var(--line-height-caption); }
.market-setup-page__footer > div { display: flex; align-items: center; gap: 10px; }
.market-setup-page__cancel,.market-setup-page__next { min-height: 36px; padding: 0 12px; border: 1px solid var(--border-default); border-radius: var(--radius-control); background: var(--background-primary); color: var(--text-secondary); font: inherit; font-size: var(--font-size-body); font-weight: 600; cursor: pointer; }
.market-setup-page__next { display: inline-flex; align-items: center; justify-content: center; gap: 8px; --spinner-size: 16px; --spinner-color: currentColor; border-color: var(--action-accent); background: var(--action-accent); color: var(--text-on-accent, #fff); }
.market-setup-page__next:disabled { opacity: .55; cursor: not-allowed; }
.market-setup-page__cancel:focus-visible,.market-setup-page__next:focus-visible { outline: 2px solid var(--action-accent); outline-offset: 2px; }
@media (max-width: 640px) { .market-setup-page__body { grid-template-columns: 1fr; padding: 16px; } .market-setup-page__footer { align-items: stretch; flex-direction: column; padding: 10px 16px; } .market-setup-page__footer > div { justify-content: flex-end; } .market-setup-page__cancel,.market-setup-page__next { min-height: 34px; padding-inline: 10px; } }
</style>
