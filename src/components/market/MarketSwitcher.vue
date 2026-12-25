<script setup lang="ts">
import type { ActivePlanRecord } from '../../api/geo-config'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getActivePlan } from '../../api/geo-config'
import { useServerMarkets } from '../../composables/use-server-markets'
import { resetMockState, updateMockState } from '../../mock/repository'
import AppIcon from '../ui/icons/AppIcon.vue'

const props = withDefaults(defineProps<{
  popoverOnly?: boolean
}>(), {
  popoverOnly: false,
})

const emit = defineEmits<{
  selected: [marketId: number]
  dismissed: []
}>()
const router = useRouter()
const route = useRoute()
const marketContext = useServerMarkets()
const activePlan = ref<ActivePlanRecord | null>(null)
const occupiedCount = computed(() => marketContext.items.value.filter(market => market.enabled || market.configuring).length)
const marketLimit = computed(() => {
  // Preview links let the prototype show finite tiers without changing its demo account.
  if (route.query.marketPlanPreview === 'starter')
    return 1
  if (route.query.marketPlanPreview === 'growth')
    return 4
  if (!activePlan.value || activePlan.value.quota.planCode === 'pro')
    return null
  return activePlan.value.quota.marketCountLimit
})
const quotaReached = computed(() => marketLimit.value !== null && occupiedCount.value >= marketLimit.value)
const open = ref(props.popoverOnly || !!route.query.marketPlanPreview)
const resetConfirmOpen = ref(false)
const root = ref<HTMLElement | null>(null)

function onDocumentPointerDown(event: PointerEvent) {
  // In the workbench toolbar the parent owns the shared popover lifecycle.
  if (props.popoverOnly)
    return
  if (open.value && root.value && !root.value.contains(event.target as Node)) {
    open.value = false
    emit('dismissed')
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (props.popoverOnly)
    return
  if (event.key === 'Escape' && open.value) {
    open.value = false
    emit('dismissed')
  }
}

async function selectMarket(id: number) {
  if (marketContext.switching.value)
    return
  const market = marketContext.items.value.find(item => item.id === id)
  if (market?.configuring) {
    try {
      await marketContext.activate(id)
      open.value = false
      void router.push({ name: 'market-setup', query: { ...marketSetupQuery(), resumeMarketId: String(id) } })
    }
    catch {
      // Keep the market list open so the backend error remains visible.
    }
    return
  }
  if (id === marketContext.activeMarketId.value) {
    open.value = false
    return
  }
  try {
    await marketContext.activate(id)
    open.value = false
    emit('selected', id)
    // All subsequent business endpoints use the backend session's active market context.
    router.go(0)
  }
  catch {
    // The composable exposes the backend error in the popover; keep it open for retry.
  }
}

function retryLoad() {
  void marketContext.load()
}

function marketSetupQuery() {
  const returnMarket = marketContext.items.value.find(market => market.id === marketContext.activeMarketId.value && market.enabled)
    ?? marketContext.items.value.find(market => market.enabled)
  return {
    returnTo: router.currentRoute.value.fullPath,
    ...(returnMarket ? { returnMarketId: String(returnMarket.id) } : {}),
    ...(route.query.marketPlanPreview ? { marketPlanPreview: route.query.marketPlanPreview } : {}),
  }
}

function addMarket() {
  open.value = false
  void router.push({ name: 'market-setup', query: marketSetupQuery() })
}

function restoreDefaultConfiguration() {
  resetMockState()
  updateMockState((draft) => {
    draft.config.wizard.entryStatus = 'CONFIGURED'
    draft.config.wizard.currentStep = 4
    draft.config.wizard.maxReachedStep = 4
  })
  try {
    window.localStorage.removeItem('geo-market-context:v1')
  }
  catch {
    // The mock repository has already been reset.
  }
  void router.replace({ name: 'overview', query: route.query.marketPlanPreview ? { marketPlanPreview: route.query.marketPlanPreview } : {} }).then(() => router.go(0))
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
  void marketContext.load()
  void getActivePlan().then(plan => { activePlan.value = plan }).catch(() => {})
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <div ref="root" class="market-switcher" :class="{ 'market-switcher--popover-only': props.popoverOnly }">
    <button
      v-if="!props.popoverOnly"
      class="market-switcher__trigger"
      type="button"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="market-switcher__label">市场 / 语言</span>
      <span class="market-switcher__divider" aria-hidden="true" />
      <strong>{{ marketContext.activeMarket.value?.title ?? (marketContext.loading.value ? '加载市场中…' : '未选择市场') }}</strong>
      <AppIcon name="chevronDown" :size="14" class="market-switcher__chevron" :class="{ 'is-open': open }" />
    </button>

    <div v-if="open" class="market-switcher__popover" :class="{ 'market-switcher__popover--embedded': props.popoverOnly }" role="menu" aria-label="市场列表">
      <div class="market-switcher__heading">
        <p class="market-switcher__caption">市场列表</p>
        <span v-if="!marketContext.loading.value && !marketContext.error.value && activePlan" class="market-switcher__quota">
          {{ marketLimit === null ? `已开启 ${occupiedCount} 个` : `已占用 ${occupiedCount} / ${marketLimit}` }}
        </span>
      </div>
      <div v-if="marketContext.error.value" class="market-switcher__error" role="alert">
        <span>{{ marketContext.error.value }}</span>
        <button type="button" @click="retryLoad">
          重试
        </button>
      </div>
      <p v-else-if="marketContext.loading.value && !marketContext.items.value.length" class="market-switcher__empty" aria-live="polite">
        正在加载市场…
      </p>
      <p v-else-if="!marketContext.items.value.length" class="market-switcher__empty">
        暂无可用市场
      </p>
      <button
        v-for="market in marketContext.items.value"
        :key="market.id"
        class="market-switcher__option"
        :class="{ 'is-current': market.id === marketContext.activeMarketId.value }"
        type="button"
        role="menuitemradio"
        :aria-checked="market.id === marketContext.activeMarketId.value"
        :disabled="marketContext.switching.value || (!market.enabled && !market.configuring)"
        @click="selectMarket(market.id)"
      >
        <span class="market-switcher__flag" aria-hidden="true">🌐</span>
        <span class="market-switcher__market">{{ market.title }}</span>
        <span v-if="market.configuring" class="market-switcher__status is-configuring">配置中</span>
        <span v-else-if="market.id === marketContext.activeMarketId.value" class="market-switcher__status is-current">当前</span>
        <span v-else class="market-switcher__status" :class="{ 'is-pending': !market.enabled }">{{ market.enabled ? '已启用' : '未启用' }}</span>
      </button>
      <button class="market-switcher__add" type="button" :disabled="quotaReached" @click="addMarket">{{ quotaReached ? '市场额度已用完' : '＋ 新增子市场' }}</button>
      <div class="market-switcher__reset">
        <template v-if="resetConfirmOpen">
          <p>清除本地演示数据，恢复默认市场和配置？</p>
          <div class="market-switcher__reset-actions">
            <button type="button" @click="resetConfirmOpen = false">取消</button>
            <button type="button" class="is-confirm" @click="restoreDefaultConfiguration">确认恢复</button>
          </div>
        </template>
        <button v-else type="button" class="market-switcher__reset-trigger" @click="resetConfirmOpen = true">恢复默认配置</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.market-switcher__reset { margin-top: 10px; padding: 10px 4px 0; border-top: 1px solid var(--border-default); }
.market-switcher__reset p { margin: 0 0 10px; color: var(--text-secondary); font-size: 12px; line-height: 1.5; }
.market-switcher__reset button { border: 0; background: transparent; color: var(--text-secondary); font: inherit; font-size: 12px; cursor: pointer; }
.market-switcher__reset-trigger { padding: 5px 8px; }
.market-switcher__reset-actions { display: flex; justify-content: flex-end; gap: 8px; }
.market-switcher__reset-actions button { padding: 6px 10px; border-radius: 7px; }
.market-switcher__reset-actions .is-confirm { background: var(--action-accent); color: white; }
.market-switcher { position: relative; z-index: 30; width: min(320px, 100%); }
.market-switcher--popover-only { width: 100%; }
.market-switcher__trigger { display: flex; width: 100%; min-height: 40px; align-items: center; gap: 8px; padding: 0 12px; border: 1px solid var(--border-default); border-radius: 11px; background: var(--background-primary); color: var(--text-primary); text-align: left; cursor: pointer; }
.market-switcher__trigger:focus-visible,.market-switcher__option:focus-visible,.market-switcher__error button:focus-visible { outline: 2px solid var(--action-accent); outline-offset: 2px; }
.market-switcher__label { color: var(--text-muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.market-switcher__divider { width: 1px; height: 16px; background: var(--border-divider); }
.market-switcher__trigger strong { min-width: 0; overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.market-switcher__chevron { flex: 0 0 auto; margin-left: auto; color: var(--text-muted); transition: transform 140ms ease; }
.market-switcher__chevron.is-open { transform: rotate(180deg); }
.market-switcher__popover { position: absolute; top: calc(100% + 8px); right: 0; box-sizing: border-box; width: min(380px, calc(100vw - 24px)); max-height: min(380px, calc(100vh - 110px)); overflow-y: auto; padding: 12px; border: 1px solid color-mix(in srgb, var(--action-accent) 20%, var(--border-default)); border-radius: 16px; background: radial-gradient(ellipse at 0% 0%, color-mix(in srgb, var(--action-accent) 7%, transparent), transparent 60%), var(--background-primary); box-shadow: 0 20px 52px rgb(25 43 70 / 18%), 0 4px 14px color-mix(in srgb, var(--action-accent) 10%, transparent); }
.market-switcher__popover--embedded { position: static; width: 100%; max-height: min(420px, calc(100vh - 140px)); padding: 2px; border: 0; border-radius: 0; box-shadow: none; }
.market-switcher__heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 4px 10px; }
.market-switcher__caption { margin: 0; color: var(--text-secondary); font-size: 13px; font-weight: 650; }
.market-switcher__quota { color: var(--text-muted); font-size: 12px; font-weight: 600; white-space: nowrap; }
.market-switcher__option { display: flex; width: 100%; min-height: 42px; align-items: center; gap: 10px; padding: 7px 10px; border: 1px solid transparent; border-radius: 11px; background: transparent; color: var(--text-primary); text-align: left; cursor: pointer; transition: background 140ms ease, border-color 140ms ease, transform 140ms ease; }
.market-switcher__option:hover { background: var(--action-subtle-background); }
.market-switcher__option.is-current { border-color: color-mix(in srgb, var(--action-accent) 18%, transparent); background: linear-gradient(105deg, color-mix(in srgb, var(--action-accent) 10%, var(--background-primary)), color-mix(in srgb, var(--action-accent) 4%, var(--background-primary))); }
.market-switcher__option:hover:not(:disabled) { transform: translateY(-1px); }
.market-switcher__option:disabled { cursor: wait; opacity: .65; }
.market-switcher__flag { font-size: 16px; line-height: 1; }
.market-switcher__market { flex: 1; min-width: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
.market-switcher__status { padding: 3px 8px; border-radius: 999px; background: var(--status-success-background); color: var(--status-success-foreground); font-size: 11px; font-weight: 650; white-space: nowrap; }
.market-switcher__status.is-current { color: var(--action-accent); background: var(--background-primary); }
.market-switcher__status.is-pending { color: var(--text-muted); background: var(--background-secondary); }
.market-switcher__status.is-configuring { color: var(--status-warning-foreground); background: var(--status-warning-background); }
.market-switcher__error { display: grid; gap: 8px; margin: 8px; padding: 10px; border-radius: 8px; background: var(--status-error-background); color: var(--status-error-foreground); font-size: var(--font-size-caption); }
.market-switcher__error button { justify-self: start; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; font-weight: 700; cursor: pointer; }
.market-switcher__empty { margin: 8px; color: var(--text-muted); font-size: var(--font-size-caption); }
.market-switcher__add { width: 100%; margin-top: 10px; padding: 10px; border: 1px solid var(--action-accent); border-radius: 9px; background: var(--action-subtle-background); color: var(--action-accent); font: inherit; font-weight: 650; cursor: pointer; }
.market-switcher__add:disabled { border-color: var(--border-default); background: var(--background-secondary); color: var(--text-muted); cursor: not-allowed; }
@media (max-width: 680px) { .market-switcher { width: min(100%, 320px); } .market-switcher__trigger { gap: 7px; padding-inline: 10px; } .market-switcher__trigger strong { font-size: 13px; } .market-switcher__popover { width: min(360px, calc(100vw - 24px)); } }
</style>
