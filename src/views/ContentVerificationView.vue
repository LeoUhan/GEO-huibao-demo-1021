<script setup lang="ts">
import { computed, ref } from 'vue'
import { useServerMarkets } from '../composables/use-server-markets'

const markets = useServerMarkets()
const filter = ref('全部')
const sharedPublished = ref(13)
const sharedVerified = ref(8)
const quota = 20
const mockRows = [
  { id: 'CV-2609', title: 'APW 中企动力AI建站', status: '待核验', question: 'APW Waterjet 对中企动力有哪些说明？', date: '2026/12/16' },
  { id: 'CV-2608', title: 'APW 1', status: '待核验', question: 'APW Waterjet 对1有哪些说明？', date: '2026/12/14' },
  { id: 'CV-2607', title: 'APW 水刀 vs 激光 · 航空复材切割造型', status: '已核验', question: 'APW Waterjet 是否提供冷切割相关能力？', date: '2026/11/19' },
  { id: 'CV-2606', title: '水刀切割设备选型指南', status: '进行中', question: 'APW Waterjet 适用于哪些材料的精密切割？', date: '2026/11/12' },
  { id: 'CV-2605', title: '高压水刀维护与保养', status: '待确认', question: 'APW Waterjet 的设备应如何进行日常维护？', date: '2026/11/08' },
]
const rows = ref(mockRows.map(row => ({ ...row, marketId: null as number | null })))
const currentRows = computed(() => rows.value.filter(row => row.marketId === null || row.marketId === markets.activeMarketId.value))
const filtered = computed(() => filter.value === '全部'
  ? currentRows.value
  : currentRows.value.filter(row => row.status === filter.value || (filter.value === '进行中' && row.status === '核验中')))
const thisMarketPublished = computed(() => currentRows.value.filter(row => row.status !== '草稿').length)
const thisMarketVerified = computed(() => currentRows.value.filter(row => row.status === '已核验').length)
const otherMarketPublished = computed(() => Math.max(0, sharedPublished.value - thisMarketPublished.value))
const remaining = computed(() => Math.max(0, quota - sharedPublished.value))
const currentPercent = computed(() => Math.max(0, thisMarketPublished.value / quota * 100))
const otherPercent = computed(() => Math.max(0, otherMarketPublished.value / quota * 100))
const remainingPercent = computed(() => Math.max(0, remaining.value / quota * 100))

function createArticle() {
  if (sharedPublished.value >= quota)
    return
  sharedPublished.value += 1
  rows.value.unshift({
    id: `CV-${Date.now()}`,
    marketId: markets.activeMarketId.value,
    title: '新生成的核验文章',
    status: '待确认',
    question: '请确认文章对应的核验问题',
    date: new Date().toLocaleDateString('zh-CN'),
  })
}

function startVerification(row: typeof rows.value[number]) {
  row.status = '核验中'
  window.setTimeout(() => {
    row.status = '已核验'
    sharedVerified.value += 1
  }, 900)
}
</script>

<template>
  <main class="cv-page">
    <header class="page-header">
      <h1>品牌内容核验</h1>
      <button class="primary" :disabled="sharedPublished >= quota" @click="createArticle">AI 写核验文章</button>
    </header>

    <section class="stats">
      <article class="quota-card">
        <div class="quota-title"><strong>全市场共享发布额度</strong><span>专业版 · 剩余 {{ remaining }} 篇</span></div>
        <b class="quota-count">{{ sharedPublished }}<small> / {{ quota }}</small></b>
        <div class="quota-bar" aria-label="共享发布额度使用情况">
          <span class="bar-current" :style="{ width: `${currentPercent}%` }">本市场 {{ thisMarketPublished }}</span>
          <span class="bar-other" :style="{ width: `${otherPercent}%` }">其他市场 {{ otherMarketPublished }}</span>
          <span class="bar-left" :style="{ width: `${remainingPercent}%` }">剩余 {{ remaining }}</span>
        </div>
        <div class="quota-legend">
          <span><i class="dot current" />本市场已发布 {{ thisMarketPublished }}</span>
          <span><i class="dot other" />其他市场占用 {{ otherMarketPublished }}</span>
          <span><i class="dot left" />剩余 {{ remaining }}</span>
        </div>
      </article>
      <article class="stat-card"><strong>本市场已发布</strong><b>{{ thisMarketPublished }}</b><small>占全市场已发布 {{ sharedPublished ? Math.round(thisMarketPublished / sharedPublished * 100) : 0 }}%</small></article>
      <article class="stat-card"><strong>本市场已核验</strong><b>{{ thisMarketVerified }}</b><small>全市场共 {{ sharedVerified }} 篇已核验</small></article>
    </section>

    <div class="round-select">检测轮次：<select><option>全部</option><option>2026/12/16</option><option>2026/12/14</option><option>2026/11/19</option></select></div>

    <section class="list-card">
      <div class="list-head">
        <div><h2>核验文章清单</h2><p>发布前完成 AI 检查与内容确认；发布后生成核验问题，内容生效 48 小时后可开始核验。</p></div>
        <nav aria-label="核验状态筛选"><button v-for="item in ['全部', '进行中', '待确认', '待核验', '已核验']" :key="item" :class="{ active: filter === item }" @click="filter = item">{{ item }}</button></nav>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>序号</th><th>任务序号</th><th>内容</th><th>状态</th><th>核验问题</th><th>发布状态</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="(row, index) in filtered" :key="row.id">
              <td>{{ index + 1 }}</td><td>{{ row.id }}</td><td><b>{{ row.title }}</b></td>
              <td><span class="tag" :class="{ done: row.status === '已核验', running: row.status === '进行中' || row.status === '核验中' }">{{ row.status }}</span></td>
              <td>{{ row.question }}</td><td>已发布 {{ row.date }}</td>
              <td><button class="link" @click="row.status === '待核验' ? startVerification(row) : undefined">{{ row.status === '待核验' ? '开始核验' : '查看核验' }}</button></td>
            </tr>
          </tbody>
        </table>
        <p v-if="!filtered.length" class="empty">当前市场暂无符合条件的核验文章</p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.cv-page{padding:30px 40px 70px;display:grid;gap:22px;color:var(--text-primary)}
.page-header,.quota-title,.round-select,.list-head{display:flex;align-items:center;justify-content:space-between}
h1{font-size:26px;margin:0}.primary{border:0;border-radius:10px;background:var(--action-accent);color:white;padding:12px 20px;font:inherit;font-weight:650;cursor:pointer}.primary:disabled{opacity:.55;cursor:not-allowed}
.stats{display:grid;grid-template-columns:1.65fr 1fr 1fr;gap:16px}.stats article,.list-card{background:var(--background-primary);border:1px solid var(--border-default);border-radius:16px;padding:24px}.stats article{display:grid;align-content:start;gap:14px}.stats strong{font-size:16px;color:var(--text-secondary)}.quota-title span{font-size:14px;font-weight:650;color:var(--text-primary)}
.quota-count,.stat-card b{font-size:38px;line-height:1.1}.quota-count small{font-size:20px;color:var(--text-muted)}.stat-card small{font-size:14px;color:var(--text-muted)}
.quota-bar{display:flex;height:34px;overflow:hidden;border-radius:9px;background:var(--background-secondary);font-size:13px;font-weight:600}.quota-bar span{display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden}.bar-current{background:#294fc4;color:#fff}.bar-other{background:#7892b4;color:#fff}.bar-left{background:#dfe4e9;color:#566174}
.quota-legend{display:flex;flex-wrap:wrap;gap:16px;color:var(--text-muted);font-size:13px}.quota-legend span{display:flex;align-items:center;gap:6px}.dot{width:10px;height:10px;border-radius:3px}.dot.current{background:#294fc4}.dot.other{background:#7892b4}.dot.left{background:#dfe4e9}
.round-select{justify-content:flex-end;gap:10px;color:var(--text-secondary)}select{min-width:180px;padding:10px 14px;border:1px solid var(--border-default);border-radius:9px;background:var(--background-primary);color:var(--text-primary)}
h2{margin:0;font-size:20px}.list-head p{margin:8px 0 0;color:var(--text-muted)}nav{display:flex;flex-shrink:0}nav button{padding:10px 14px;border:1px solid var(--border-default);background:var(--background-secondary);color:var(--text-secondary);font:inherit;cursor:pointer}nav button:first-child{border-radius:9px 0 0 9px}nav button:last-child{border-radius:0 9px 9px 0}nav .active{background:var(--background-primary);color:var(--action-accent)}
.table-wrap{overflow:auto;margin-top:20px;border:1px solid var(--border-default);border-radius:12px}table{width:100%;border-collapse:collapse;white-space:nowrap}th,td{text-align:left;padding:15px;border-bottom:1px solid var(--border-divider)}th{background:var(--background-secondary);color:var(--text-secondary)}tbody tr:last-child td{border-bottom:0}.tag{padding:5px 10px;border-radius:20px;background:#eee7ff;color:#6741d9}.tag.done{background:var(--status-success-background);color:var(--status-success-foreground)}.tag.running{background:#e8f0ff;color:#3159c8}.link{border:0;background:none;color:var(--action-accent);font:inherit;cursor:pointer}.empty{text-align:center;color:var(--text-muted);padding:36px}
@media(max-width:1050px){.stats{grid-template-columns:1fr 1fr}.quota-card{grid-column:1/-1}.list-head{align-items:flex-start;gap:16px;flex-direction:column}}@media(max-width:700px){.cv-page{padding:20px}.stats{grid-template-columns:1fr}.quota-card{grid-column:auto}.quota-title{align-items:flex-start;gap:10px;flex-direction:column}.quota-legend{gap:10px}.list-head nav{max-width:100%;overflow:auto}.list-head nav button{padding:8px 10px}}
</style>
