<script setup lang="ts">
import type { DataListColumn } from '../../ui/ce/data-list/types'
import type { TagTone } from '../../ui/ce/tag/types'
import type { MonitoringQuestion } from './monitoring-question-data'
import { computed, shallowRef } from 'vue'
import { Button, DataList, Tag } from '../../ui/ce'
import AppIcon from '../../ui/icons/AppIcon.vue'
import OnboardingHelp from '../shared/OnboardingHelp.vue'
import OnboardingSteps from '../shared/OnboardingSteps.vue'
import CustomMonitoringQuestionDialog from './CustomMonitoringQuestionDialog.vue'
import { canSelectMonitoringQuestion, limitSelectedQuestionIds, maxMonitoringQuestions } from './monitoring-question-selection'
import { sharedQuestionQuota } from '../../../mock/shared-question-quota'

const props = defineProps<{
  currentStep: number
  steps: string[]
  market: string
  language: string
  marketSetup?: boolean
  selectedIds: string[]
  customQuestions: MonitoringQuestion[]
  candidateQuestions?: MonitoringQuestion[]
  personaOptions?: readonly import('../../ui/ce/dropdown-select/types').DropdownSelectOption[]
  typeOptions?: readonly import('../../ui/ce/dropdown-select/types').DropdownSelectOption[]
  stageOptions?: readonly import('../../ui/ce/dropdown-select/types').DropdownSelectOption[]
  intentOptions?: readonly import('../../ui/ce/dropdown-select/types').DropdownSelectOption[]
  focusOptions?: readonly import('../../ui/ce/dropdown-select/types').DropdownSelectOption[]
  questionLimit?: number
  selectionSaving?: boolean
  persistQuestion?: (question: MonitoringQuestion) => Promise<MonitoringQuestion>
  persistEditedQuestion?: (question: MonitoringQuestion) => Promise<MonitoringQuestion>
}>()

const emit = defineEmits<{
  selectionChanged: [ids: string[]]
  customQuestionAdded: [question: MonitoringQuestion]
  questionEdited: [question: MonitoringQuestion]
}>()

const removedQuestionIds = shallowRef<string[]>([])
const candidates = computed(() => {
  const unique = new Map((props.candidateQuestions ?? []).map(question => [question.id, question]))
  props.customQuestions.forEach((question) => {
    if (!unique.has(question.id))
      unique.set(question.id, question)
  })
  return [...unique.values()].filter(question => !removedQuestionIds.value.includes(question.id))
})
const selectedCount = computed(() => props.selectedIds.length)
const quota = computed(() => sharedQuestionQuota(selectedCount.value, props.questionLimit ?? maxMonitoringQuestions))
const selectionLimit = computed(() => Math.max(selectedCount.value, quota.value.limit - quota.value.other))
const customDialogOpen = shallowRef(false)
const editingQuestion = shallowRef<MonitoringQuestion | null>(null)

const baseColumns: DataListColumn<unknown>[] = [
  { key: 'select', title: '选择', width: 64, minWidth: 64, className: 'monitoring-question-table__nowrap' },
  { key: 'question', title: '问题', width: 'auto', minWidth: 440 },
  { key: 'keyword', title: '关键词', width: 220, minWidth: 220, className: 'monitoring-question-table__wrap' },
  { key: 'type', title: '类型', width: 96, minWidth: 96, className: 'monitoring-question-table__nowrap' },
  { key: 'persona', title: '买家人设', width: 120, minWidth: 120, className: 'monitoring-question-table__nowrap' },
  { key: 'purchaseStage', title: '采购阶段', width: 100, minWidth: 100, className: 'monitoring-question-table__nowrap' },
  { key: 'intent', title: '意图', width: 160, minWidth: 160, className: 'monitoring-question-table__nowrap' },
  { key: 'mainConcern', title: '主要关注问题', width: 130, minWidth: 130, className: 'monitoring-question-table__nowrap' },
]
const columns = computed<DataListColumn<unknown>[]>(() => props.marketSetup
  ? [...baseColumns, { key: 'actions', title: '操作', width: 120, minWidth: 120, className: 'monitoring-question-table__nowrap' }]
  : baseColumns)

const labels = {
  bulkActions: '候选问题批量操作',
  selectedCount: (count: number) => `已选择 ${count} 条问题`,
  clearSelection: '清除选择',
  table: (label: string) => `${label}表格`,
  selectAll: '选择全部监测问题',
  loading: '正在加载候选问题…',
  retry: '重试',
  selectRow: (question: string) => `选择问题：${question}`,
}

function asQuestion(item: unknown) {
  return item as MonitoringQuestion
}

function getRowId(item: unknown) {
  return asQuestion(item).id
}

function isSelected(item: unknown) {
  return props.selectedIds.includes(asQuestion(item).id)
}

function canSelect(item: unknown) {
  return canSelectMonitoringQuestion(asQuestion(item).id, props.selectedIds, selectionLimit.value)
}

function toggleQuestion(item: unknown, event: Event) {
  const question = asQuestion(item)
  const checked = (event.currentTarget as HTMLInputElement).checked
  const next = checked
    ? [...props.selectedIds, question.id]
    : props.selectedIds.filter(id => id !== question.id)
  emit('selectionChanged', limitSelectedQuestionIds(next, props.selectedIds, selectionLimit.value))
}

function addMonitoringQuestion() {
  editingQuestion.value = null
  customDialogOpen.value = true
}

function editMonitoringQuestion(item: unknown) {
  editingQuestion.value = asQuestion(item)
  customDialogOpen.value = true
}

function removeMonitoringQuestion(item: unknown) {
  const questionId = asQuestion(item).id
  removedQuestionIds.value = [...removedQuestionIds.value, questionId]
  if (props.selectedIds.includes(questionId))
    emit('selectionChanged', props.selectedIds.filter(id => id !== questionId))
}

function typeTone(type: MonitoringQuestion['type']): TagTone {
  if (type === '产品词')
    return 'orange'
  if (type === '品牌词')
    return 'purple'
  return 'green'
}
</script>

<template>
  <div class="monitoring-question-step">
    <header class="page-header">
      <div class="page-header__title-row">
        <h1 class="page-header__title">
          确认监测问题
        </h1>
        <OnboardingHelp label="监测问题说明" message="候选问题按当前市场语言生成；已选问题占用所有市场共享的监测问题额度。" />
      </div>
    </header>

    <OnboardingSteps :current-step="currentStep" :steps="marketSetup ? steps.map((step, index) => index === 0 ? '品牌知识（已继承）' : step) : steps" />

    <p class="monitoring-question-panel__description">
      当前市场：{{ market || '尚未设置' }} · {{ language || '尚未设置' }}。候选问题按当前市场语言生成，与其他市场共享额度。
    </p>

    <section class="knowledge-panel monitoring-question-panel" aria-labelledby="monitoring-question-title">
      <div class="knowledge-panel__header monitoring-question-panel__header">
        <div>
          <div class="monitoring-question-panel__title-row">
            <h2 id="monitoring-question-title" class="knowledge-panel__title">
              AI 生成的候选问题
            </h2>
            <OnboardingHelp label="监测问题列表说明" message="问题 · 关键词 · 类型 · 买家人设 · 采购阶段 · 意图 · 主要关注问题" />
          </div>
        </div>
        <div class="monitoring-question-panel__header-actions">
          <div class="monitoring-question-panel__counts" aria-live="polite">
            <Tag tone="blue" variant="soft" size="sm">
              本市场已选 {{ selectedCount }}
            </Tag>
            <Tag tone="neutral" variant="soft" size="sm">
              剩余可选 {{ quota.remaining }}
            </Tag>
            <Tag tone="neutral" variant="soft" size="sm">
              {{ candidates.length }} 条候选
            </Tag>
          </div>
          <Button variant="primary" :disabled="selectionSaving || quota.remaining === 0" @click="addMonitoringQuestion">
            <AppIcon name="add" :size="16" aria-hidden="true" />
            添加监测问题
          </Button>
        </div>
      </div>
      <div class="monitoring-question-shared-quota" aria-label="全市场共享监测问题额度">
        <div class="quota-track" aria-hidden="true">
          <span class="current" :style="{ flexGrow: quota.current }" />
          <span class="other" :style="{ flexGrow: quota.other }" />
          <span class="remaining" :style="{ flexGrow: quota.remaining }" />
        </div>
        <div class="quota-details">
          <span>套餐共 {{ quota.limit }} 条（全市场共享），其他市场已用 {{ quota.other }} 条，本市场最多可选 {{ Math.max(0, quota.limit - quota.other) }} 条</span>
          <div class="quota-legend">
            <span><i class="current" />本市场 {{ quota.current }}</span>
            <span><i class="other" />其他市场 {{ quota.other }}</span>
            <span><i class="remaining" />剩余 {{ quota.remaining }}</span>
          </div>
        </div>
      </div>

      <div class="monitoring-question-panel__table">
        <DataList
          :items="candidates"
          :columns="columns"
          :get-row-id="getRowId"
          :labels="labels"
          label="监测问题列表"
          empty-message="暂无监测问题"
          error-message="候选问题加载失败"
          density="compact"
          :is-row-activatable="() => false"
        >
          <template #cell-select="{ item }">
            <input
              type="checkbox"
              :checked="isSelected(item)"
              :disabled="selectionSaving || (!canSelect(item) && !isSelected(item))"
              :aria-label="`选择问题：${asQuestion(item).question}`"
              @change="toggleQuestion(item, $event)"
            >
          </template>
          <template #cell-question="{ item }">
            <span class="monitoring-question-panel__question">{{ asQuestion(item).question }}</span>
          </template>
          <template #cell-keyword="{ item }">
            {{ asQuestion(item).keyword }}
          </template>
          <template #cell-type="{ item }">
            <Tag :tone="typeTone(asQuestion(item).type)" variant="soft" size="sm">
              {{ asQuestion(item).type }}
            </Tag>
          </template>
          <template #cell-persona="{ item }">
            {{ asQuestion(item).persona }}
          </template>
          <template #cell-purchaseStage="{ item }">
            {{ asQuestion(item).purchaseStage }}
          </template>
          <template #cell-intent="{ item }">
            <Tag tone="neutral" variant="soft" size="sm">
              {{ asQuestion(item).intent }}
            </Tag>
          </template>
          <template #cell-mainConcern="{ item }">
            {{ asQuestion(item).mainConcern }}
          </template>
          <template #cell-actions="{ item }">
            <div class="monitoring-question-panel__row-actions">
              <Button variant="text" size="sm" :disabled="selectionSaving" @click="editMonitoringQuestion(item)">
                编辑
              </Button>
              <Button class="is-remove" variant="text" size="sm" :disabled="selectionSaving" @click="removeMonitoringQuestion(item)">
                移除
              </Button>
            </div>
          </template>
        </DataList>
      </div>
    </section>

    <CustomMonitoringQuestionDialog
      v-model:open="customDialogOpen"
      :initial-question="editingQuestion"
      :persona-options="personaOptions"
      :type-options="typeOptions"
      :stage-options="stageOptions"
      :intent-options="intentOptions"
      :focus-options="focusOptions"
      :persist-question="persistQuestion"
      :persist-edited-question="persistEditedQuestion"
      @added="emit('customQuestionAdded', $event)"
      @edited="emit('questionEdited', $event)"
    />
  </div>
</template>

<style scoped>
.monitoring-question-shared-quota { padding: 0 20px 18px; border-bottom: 1px solid var(--border-default); }
.quota-track { display: flex; height: 25px; overflow: hidden; border-radius: 6px; background: var(--background-control-subtle); }
.quota-track span { flex-basis: 0; transition: flex-grow .18s ease; }
.current { background: #173694; }
.other { background: #697eab; }
.remaining { background: #e4e6ea; }
.quota-details, .quota-legend, .quota-legend span { display: flex; align-items: center; }
.quota-details { justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-top: 16px; color: var(--text-secondary); font-size: 14px; }
.quota-legend { flex-wrap: wrap; gap: 20px; color: var(--text-primary); }
.quota-legend span { gap: 7px; }
.quota-legend i { width: 10px; height: 10px; border-radius: 50%; }
.monitoring-question-step { display: grid; gap: var(--space-5); min-width: 0; }
.monitoring-question-step .page-header { margin-bottom: 0; }
.monitoring-question-step :deep(.onboarding-steps) { margin-bottom: 0; }
.monitoring-question-panel { min-width: 0; }
.monitoring-question-panel__table input[type="checkbox"] { width: 16px; height: 16px; accent-color: #3451c7; }
.monitoring-question-panel__table :deep(.data-list td), .monitoring-question-panel__table :deep(.data-list th) { padding-inline: 14px; }
.monitoring-question-panel__table :deep(.data-list td:nth-child(5)) { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
@media (min-width: 1120px) {
  .monitoring-question-step { width: min(100%, 1080px); margin-inline: auto; }
}

.monitoring-question-panel__header { align-items: center; padding: 20px; border-bottom: 0; }
.monitoring-question-panel__title-row { display: flex; align-items: center; gap: var(--space-2); }
.monitoring-question-panel__description { margin: 0; color: var(--text-primary); font-size: 15px; line-height: 22px; }
.monitoring-question-panel__header-actions, .monitoring-question-panel__counts { display: flex; flex: 0 0 auto; align-items: center; gap: 7px; }
.monitoring-question-panel__header-actions { flex-wrap: wrap; justify-content: flex-end; }
.monitoring-question-panel__table { padding: var(--space-4) var(--space-surface-content) 0; }
.monitoring-question-panel__table :deep(.data-list__scroll) { border: 0; }
.monitoring-question-panel__table :deep(.data-list td:nth-child(2)) { white-space: normal; }


.monitoring-question-panel__table :deep(.data-list th) { font-size: 13px; }


.monitoring-question-panel__table :deep(.data-list__panel) { border: 0; border-radius: 0; box-shadow: none; }
.monitoring-question-panel__table :deep(.data-list th) { background: var(--background-control-subtle); }
.monitoring-question-panel__table :deep(.data-list td) { vertical-align: middle; padding-block: 9px; font-size: 14px; line-height: 21px; }
.monitoring-question-panel__table :deep(.data-list .monitoring-question-table__nowrap) { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; overflow-wrap: normal; }
.monitoring-question-panel__table :deep(.data-list .monitoring-question-table__wrap) { white-space: normal; overflow-wrap: anywhere; }
.monitoring-question-panel__question { display: block; font-weight: var(--weight-medium); line-height: var(--line-height-body); }
.monitoring-question-panel__header-actions :deep(.ce-button) { display: inline-flex; align-items: center; gap: var(--space-icon-text); }
.monitoring-question-panel__row-actions { display: flex; align-items: center; gap: 8px; }
.monitoring-question-panel__row-actions :deep(.is-remove) { color: var(--status-error-foreground); }
.monitoring-question-panel__header-actions svg { display: block; flex: 0 0 16px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-width: 1.8; }
@media (max-width: 760px) {
  .monitoring-question-panel__header { align-items: flex-start; flex-direction: column; }
  .monitoring-question-panel__header-actions, .monitoring-question-panel__counts { flex-wrap: wrap; }
  .monitoring-question-panel__header-actions { justify-content: flex-start; }
  .monitoring-question-panel__table { padding-inline: var(--space-3); }
  .monitoring-question-shared-quota { padding-inline: var(--space-3); }
}
</style>
