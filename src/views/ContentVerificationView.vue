<script setup lang="ts">
import { computed, ref } from 'vue'
import { useServerMarkets } from '../composables/use-server-markets'
const markets = useServerMarkets()
const filter = ref('全部')
const rows = ref([
  { id:'CV-2609', marketId:1, title:'APW 中企动力AI建站', status:'待核验', question:'APW Waterjet 对中企动力有哪些说明？', date:'2026/12/16' },
  { id:'CV-2608', marketId:1, title:'APW 1', status:'待核验', question:'APW Waterjet 对1有哪些说明？', date:'2026/12/14' },
  { id:'CV-2607', marketId:1, title:'APW 水刀 vs 激光 · 航空复材切割造型', status:'已核验', question:'APW Waterjet 是否因提供冷切割相关能力？', date:'2026/11/19' },
])
const currentRows = computed(() => rows.value.filter(row => row.marketId === markets.activeMarketId.value))
const filtered = computed(() => filter.value === '全部' ? currentRows.value : currentRows.value.filter(row => row.status === filter.value))
const verified = computed(() => rows.value.filter(row => row.status === '已核验').length)
function start(row: typeof rows.value[number]) { row.status = '核验中'; window.setTimeout(() => { row.status = '已核验' }, 900) }
</script>
<template>
  <main class="cv-page">
    <header><h1>品牌内容核验</h1><button class="primary" @click="rows.unshift({id:`CV-${Date.now()}`,marketId:markets.activeMarketId.value ?? 1,title:'新生成的核验文章',status:'待确认',question:'请选择或确认核验问题',date:new Date().toLocaleDateString()})">AI 写核验文章</button></header>
    <section class="stats">
      <article class="quota"><div class="row"><strong>全市场共享发布额度</strong><span>专业版 · 剩余 {{ Math.max(0,20-rows.length) }} 篇</span></div><b>{{ rows.length }} <small>/ 20</small></b><div class="bar"><i :style="{width:`${Math.min(100,rows.length/20*100)}%`}"/></div><footer>所有市场共用发布额度</footer></article>
      <article><strong>本市场已发布</strong><b>{{ currentRows.length }}</b><small>占全市场已发布 {{ rows.length ? Math.round(currentRows.length/rows.length*100) : 0 }}%</small></article>
      <article><strong>本市场已核验</strong><b>{{ currentRows.filter(row=>row.status==='已核验').length }}</b><small>全市场共 {{ verified }} 篇已核验</small></article>
    </section>
    <div class="round">检测轮次：<select><option>全部</option><option>2026/12/16</option><option>2026/12/14</option></select></div>
    <section class="list"><div class="list-head"><div><h2>核验文章清单</h2><p>发布前完成 AI 检查与内容确认；发布后生成核验问题，内容生效 48 小时后可开始核验。</p></div><nav><button v-for="item in ['全部','进行中','待确认','待核验','已核验']" :key="item" :class="{active:filter===item}" @click="filter=item">{{ item }}</button></nav></div>
      <div class="table-wrap"><table><thead><tr><th>任务序号</th><th>内容</th><th>状态</th><th>核验问题</th><th>发布状态</th><th>操作</th></tr></thead><tbody><tr v-for="row in filtered" :key="row.id"><td>{{ row.id }}</td><td><b>{{ row.title }}</b></td><td><span class="tag" :class="{done:row.status==='已核验'}">{{ row.status }}</span></td><td>{{ row.question }}</td><td>已发布 {{ row.date }}</td><td><button class="link" @click="row.status==='待核验' ? start(row) : row.status='已核验'">{{ row.status==='待核验'?'开始核验':'查看核验' }}</button></td></tr></tbody></table><p v-if="!filtered.length" class="empty">当前市场暂无符合条件的核验文章</p></div>
    </section>
  </main>
</template>
<style scoped>
.cv-page{padding:30px 40px 70px;display:grid;gap:22px;color:var(--text-primary)}header,.row,.list-head,.round{display:flex;align-items:center;justify-content:space-between}h1{font-size:26px;margin:0}.primary{border:0;border-radius:10px;background:var(--action-accent);color:white;padding:12px 20px;font:inherit;font-weight:650}.stats{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:16px}.stats article,.list{background:var(--background-primary);border:1px solid var(--border-default);border-radius:14px;padding:22px}.stats article{display:grid;align-content:start;gap:12px}.stats strong{color:var(--text-secondary)}.stats b{font-size:36px}.stats small,.stats footer{font-size:14px;color:var(--text-muted)}.stats b small{font-size:20px}.bar{height:10px;background:var(--background-secondary);border-radius:8px;overflow:hidden}.bar i{display:block;height:100%;background:var(--action-accent)}.round{justify-content:flex-end;gap:10px;color:var(--text-secondary)}select{padding:9px 14px;border:1px solid var(--border-default);border-radius:8px;background:var(--background-primary);color:var(--text-primary)}h2{margin:0;font-size:20px}.list-head p{margin:8px 0 0;color:var(--text-muted)}nav{display:flex}nav button{padding:10px 14px;border:1px solid var(--border-default);background:var(--background-secondary);color:var(--text-secondary)}nav .active{background:var(--background-primary);color:var(--action-accent)}.table-wrap{overflow:auto;margin-top:20px}table{width:100%;border-collapse:collapse;white-space:nowrap}th,td{text-align:left;padding:15px;border-bottom:1px solid var(--border-divider)}th{background:var(--background-secondary);color:var(--text-secondary)}.tag{padding:5px 10px;border-radius:20px;background:#eee7ff;color:#6741d9}.tag.done{background:var(--status-success-background);color:var(--status-success-foreground)}.link{border:0;background:none;color:var(--action-accent);font:inherit;cursor:pointer}.empty{text-align:center;color:var(--text-muted);padding:36px}@media(max-width:850px){.cv-page{padding:20px}.stats{grid-template-columns:1fr}.list-head{align-items:flex-start;gap:16px;flex-direction:column}}
</style>
