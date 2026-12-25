<script setup lang="ts">
import type { DropdownSelectOption } from '../components/ui/ce/dropdown-select/types'
import type { AuditCheck, AuditFinding, GeoPage, GeoTask, Priority, ServiceMode, Strategy, StrategyLayer, TaskFilter, UserRole } from '../data/geo-data'
import { computed, onUnmounted, provide, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '../components/ui/ce/button/Button.vue'
import ActionCard from '../components/ui/ce/card/ActionCard.vue'
import DropdownSelect from '../components/ui/ce/dropdown-select/DropdownSelect.vue'
import Tag from '../components/ui/ce/tag/Tag.vue'
import AppIcon from '../components/ui/icons/AppIcon.vue'
import Textarea from '../components/ui/Textarea.vue'
import GeoDrawer from '../components/workbench/shared/GeoDrawer.vue'
import PrioritySelect from '../components/workbench/shared/PrioritySelect.vue'
import GeoWorkbenchToolbar from '../components/workbench/shared/GeoWorkbenchToolbar.vue'
import { geoWorkbenchRouteContextKey } from '../composables/workbench-route-context'
import { auditChecks, auditFindings, clientContentReviewFindings, supplementalBriefFindings, baselineMetrics, cloneGeoTask, displayObjectCodes, filterTasks, initialTasks, officialContentSnapshot, personas, prototypeTasks, strategies } from '../data/geo-data'
import { createRepairTask, orchestrateStrategy } from '../services/geo-orchestration'
import { useWorkbenchTasksStore } from '../stores/workbench-tasks'
import { pendingReviewLabel, strategyReviewStatus } from '../workflows/review-status'
import { findingHasTask, findingRouteLabel, isAdviceFinding, isKnowledgeFinding, isReadOnlyFinding } from '../workflows/finding-treatment'
import { directRepairStatus, isDirectRepairFinding, isDirectRepairTask } from '../workflows/direct-repair'
import { advanceAutomatic, ensureWorkflow, knowledgeLibrary } from '../workflows/task-workflow'
import { normalizeClientFindings, createClientFindingTask, strategyGapEvidence, platformGapBreakdown, clientStrategyPlan, createVerificationTask } from '../workflows/client-diagnosis'
import { type ProcessingPage, updateDataProcessing, useDataProcessing } from '../workflows/data-processing'
import '../styles/geo-workbench.css'

interface ReviewNote { role: UserRole | 'agent', name: string, time: string, text: string }
type DrawerType = 'strategy' | 'audit-finding' | 'audit-check' | 'baseline' | 'pending' | 'flow' | null
type FlowType = 'diagnosis' | 'optimization'
interface Snapshot { contentReviewReset?: number, findings: AuditFinding[], strategies: Strategy[], tasks: GeoTask[], reviews: Record<string, ReviewNote[]> }
const route = useRoute()
const router = useRouter()
const isOnboardingPage = computed(() => route.name === 'onboarding')
const activePage = computed<GeoPage | 'overview' | 'visibility-monitoring' | 'report-center' | 'operations-review' | 'content-verification'>(() => route.name === 'content-verification' ? 'content-verification' : route.name === 'overview' ? 'overview' : route.name === 'visibility-monitoring' ? 'visibility-monitoring' : route.name === 'report-center' ? 'report-center' : route.name === 'operations-review' ? 'operations-review' : ['optimization', 'task-detail'].includes(String(route.name)) ? 'optimization' : 'diagnosis')
const sidebarSections = [
  { heading: '', items: [{ label: '网站建设', icon: 'globe', route: 'overview' }] },
  { heading: '整合视图', items: [{ label: '增长驾驶舱', icon: 'dashboard', route: 'overview' }] },
  { heading: '增长入口', items: [{ label: '网站智能体', icon: 'dashboard', route: 'overview', children: [
    { label: '网站概览', route: 'overview' },
    { label: '网站审查', route: 'diagnosis' },
    { label: '内容运营', route: 'optimization' },
    { label: '智能落地页', route: 'optimization' },
    { label: '留资线索', route: 'overview' },
    { label: '数据分析', route: 'report-center' },
    { label: '运维与设置', route: 'visibility-monitoring' },
  ] }] },
  { heading: '企业数字资产', items: [{ label: '企业知识库', icon: 'report', route: 'onboarding' }] },
  { heading: '营销智能体', items: [
    { label: 'SEO 智能体', icon: 'search', route: 'diagnosis', tier: '基础版' },
    { label: 'GEO 智能体', icon: 'globe', route: 'overview', tier: '基础版', selected: true },
    { label: 'SDR 智能体', icon: 'circle', route: 'overview', tier: '基础版' },
  ] },
  { heading: '客户经营', items: [{ label: 'AI CRM', icon: 'circle', route: 'report-center', tier: '专业版' }] },
  { heading: '账号', items: [{ label: '账号与权益', icon: 'dashboard', route: 'onboarding' }] },
] as const
const inReviewModules = computed(() => ['diagnosis', 'optimization', 'task-detail'].includes(String(route.name)))
function initialProductMode(): ServiceMode {
  if (route.query.version === 'client') return 'agent'
  if (route.query.version === 'managed') return 'managed'
  try { return localStorage.getItem('geo-review-product') === 'agent' ? 'agent' : 'managed' }
  catch { return 'managed' }
}
const productMode = shallowRef<ServiceMode>(initialProductMode())
watch(productMode, value => {
  try { localStorage.setItem('geo-review-product', value) } catch { /* The selection still works in this session. */ }
}, { immediate: true })
watch(() => [inReviewModules.value, route.query.version] as const, ([active, version]) => {
  if (active && (version === 'client' || version === 'managed'))
    productMode.value = version === 'client' ? 'agent' : 'managed'
}, { immediate: true })
const managedRole = shallowRef<UserRole>('ops')
const serviceMode = computed<ServiceMode>(() => inReviewModules.value ? productMode.value : 'managed')
const role = computed<UserRole>({
  get: () => serviceMode.value === 'agent' ? 'client' : managedRole.value,
  set: value => { if (serviceMode.value === 'managed') managedRole.value = value },
})
const canReview = computed(() => role.value === (serviceMode.value === 'agent' ? 'client' : 'ops'))
const activePersona = shallowRef('engineering')
const strategyLayer = shallowRef<StrategyLayer>('全部')
const taskFilter = shallowRef<TaskFilter>('all')
const highlightedStrategy = shallowRef<string>()
const reviewText = ref('')
const reviewCategory = ref('')
const deferMode = ref(false)
const strategyIgnoreMode = ref(false)
const deferReason = ref('')
const reviewCategoryOptions: DropdownSelectOption[] = [
  { value: '优先级判断错误', label: '优先级判断错误' },
  { value: '标题生成不准确', label: '标题生成不准确' },
]
const deferReasonOptions: DropdownSelectOption[] = [
  { value: 'Agent 判断错误 / 策略不适用', label: 'Agent 判断错误 / 策略不适用' },
  { value: '事实 / 证据不足', label: '事实 / 证据不足' },
  { value: '重复策略 / 已有其他方案', label: '重复策略 / 已有其他方案' },
  { value: '时机不合适', label: '时机不合适' },
  { value: '执行成本过高', label: '执行成本过高' },
  { value: '不符合当前业务目标', label: '不符合当前业务目标' },
  { value: '其他', label: '其他' },
]
const drawer = reactive<{ type: DrawerType, item: Strategy | AuditFinding | AuditCheck | 'scope' | 'rounds' | 'diagnosis' | 'optimization' | null }>({ type: null, item: null })
const selectedStrategyGapEvidence = computed(() => drawer.type === 'strategy' && drawer.item ? strategyGapEvidence(drawer.item as Strategy, personas) : null)
const selectedStrategyPlatformGaps = computed(() => {
  const selected = selectedStrategyGapEvidence.value
  const persona = personas.find(item => item.name === selected?.persona)
  return selected && persona ? platformGapBreakdown(persona, selected.topic.name) : []
})
const toast = shallowRef('')
const toastTask = shallowRef<GeoTask | null>(null)
const dataProcessing = useDataProcessing()
const processingPage = computed<ProcessingPage | null>(() => ['overview', 'visibility-monitoring', 'diagnosis', 'optimization', 'report-center'].includes(String(route.name)) ? route.name as ProcessingPage : null)
const processingNotice = shallowRef<'monitoring' | 'strategy' | 'report' | null>(null)
const processingTimer = setInterval(() => {
  const completed = updateDataProcessing()
  if (completed.includes('visibility-monitoring')) processingNotice.value = 'monitoring'
  if (completed.includes('optimization')) processingNotice.value = 'strategy'
  if (completed.includes('report-center')) processingNotice.value = 'report'
}, 250)
onUnmounted(() => clearInterval(processingTimer))
function openProcessedPage(page: ProcessingPage) {
  processingNotice.value = null
  void router.push({ name: page, query: page === 'visibility-monitoring' || page === 'overview' || page === 'report-center' ? {} : { version: productMode.value === 'agent' ? 'client' : 'managed' } })
}
const findings = reactive<AuditFinding[]>(auditFindings.map(finding => ({ ...finding })))
const strategyState = reactive<Strategy[]>(strategies.map(strategy => ({ ...strategy, methods: [...strategy.methods] })))
const taskStore = useWorkbenchTasksStore()
const tasks = taskStore.tasks
const reviewNotes = reactive<Record<string, ReviewNote[]>>({
  GS1: [{ role: 'agent', name: 'Agent', time: '刚刚', text: '已依据监测、诊断、人设与 GEO 规则生成候选策略。' }],
})
const visibleTasks = computed(() => filterTasks(tasks, taskFilter.value))
const pendingItems = computed(() => [
  ...findings.filter(finding => !isReadOnlyFinding(finding) && (serviceMode.value === 'managed' ? role.value === 'client' ? finding.status === '待客户审核' : finding.status === '待处理' : finding.status === '待处理')).map(finding => ({ kind: 'audit' as const, id: finding.id, title: finding.title, status: findingStatusLabel(finding), priority: finding.priority, source: finding.check, summary: finding.detail, finding })),
  ...strategyState.filter(strategy => canReviewStrategy(strategy)).map(strategy => ({ kind: 'strategy' as const, id: strategy.id, title: strategy.title, status: strategyStatusLabel(strategy), priority: strategy.priority, source: strategy.source, summary: strategy.evidence, strategy })),
  ...tasks.filter(task => ['brief', 'human', 'client_review', 'publish', 'site_submit', 'site_failed', 'site_publish'].includes(task.progress)).map(task => ({ kind: 'task' as const, id: task.id, title: task.name, status: task.progress === 'brief' ? 'Brief 待确认' : task.progress === 'human' ? '待结果审核' : task.progress === 'site_submit' ? '待提交 AI 建站' : task.progress === 'site_failed' ? '验证未通过' : task.progress === 'site_publish' || task.progress === 'publish' ? '待发布确认' : '待客户审核', priority: 'P1', source: task.source, summary: '进入任务处理当前阶段。', task })),
])
const managedFlowSteps: Record<FlowType, Array<{ title: string, description: string }>> = {
  diagnosis: [
    { title: '监测形成诊断', description: 'Agent 根据监测、官网体检与买家 Gap 形成 Finding。' },
    { title: '判断处理出口', description: '确定性问题直接生成修复 Task；策略型问题生成候选策略；仅提供建议项无需审核或执行。' },
    { title: '完成两级审核', description: '运营审核诊断问题与候选策略，通过后交客户审核。' },
    { title: '进入优化中心', description: '客户审核通过后，Agent 去重并创建或关联 Task 草稿。' },
    { title: '执行与效果回流', description: '任务发布后 Re-check，结果回写诊断与 Agent 学习。' },
  ],
  optimization: [
    { title: 'Brief确认', description: '确认目标、范围与关键业务事实。' },
    { title: '内容生成', description: 'Agent生成文章并运行自动质检。' },
    { title: '文章审核', description: '客户或运营审核文章内容。' },
    { title: '最终稿确认', description: '确认官网内容版本。' },
    { title: '官网核验', description: '官网返回处理结果。' },
    { title: '完成', description: '流程完成。' },
  ],
}
const flowSteps = computed(() => serviceMode.value === 'managed' ? managedFlowSteps : {
  diagnosis: [
    { title: '查看诊断证据', description: '客户选择问题并确认处理、忽略或暂缓。' },
    { title: '审核候选策略', description: '客户采纳策略，系统自动编排任务；忽略须填写原因。' },
    { title: '进入优化中心', description: 'AI 生成 Brief，客户补充资料并确认执行。' },
  ],
  optimization:…12014 tokens truncated…     <th scope="row">
                  客户
                </th><td>确认关键业务事实、重要执行范围和发布上线</td>
              </tr>
              <tr>
                <th scope="row">
                  AI 建站
                </th><td>执行官网页面与技术配置修改，返回预览稿和 Diff</td>
              </tr>
            </tbody>
          </table>
        </section>
      </template>
      <template v-else-if="drawer.type === 'baseline'">
        <div class="geo-detail-note">
          正式策略只纳入已完成且达到可信度要求的监测轮次；进行中的监测不会实时改写正式策略。
        </div><div class="geo-detail-section">
          <div class="geo-detail-heading">
            <strong>本周策略分析基线 · 09/14–09/20</strong><Tag tone="green" variant="soft" size="sm">
              决策级可信度
            </Tag>
          </div><div class="geo-baseline-detail-grid">
            <div v-for="metric in baselineMetrics" :key="metric.label">
              <span>{{ metric.label }}</span><strong>{{ metric.value }}</strong><small>{{ metric.note }}</small>
            </div>
          </div>
        </div><div class="geo-detail-section">
          <strong>{{ drawer.item === 'scope' ? '配置变更记录' : '轮次状态' }}</strong><p class="geo-detail-copy">
            {{ drawer.item === 'scope' ? 'V2 于 09/17 10:20 生效，Query 从 59 增至 67；新增问题仅参与变更后的监测，不与变更前数据直接计算趋势。' : '已完成 4 轮，当前第 5 轮正在监测，剩余 2 轮达到可信度要求后纳入正式策略。' }}
          </p>
        </div>
      </template>
      <template #footer>
        <Button v-if="drawer.type === 'flow'" class="geo-flow-ack" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="closeDrawer">
          知道了
        </Button><Button v-else-if="!(drawer.type === 'audit-finding' && deferMode)" @click="closeDrawer">
          关闭
        </Button><template v-if="drawer.type === 'audit-finding' && canApproveFinding(drawer.item as AuditFinding) && !isDirectRepairFinding(drawer.item as AuditFinding)">
          <Button v-if="deferMode" @click="closeDrawer">
            取消
          </Button><Button v-if="deferMode" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="deferFinding(drawer.item as AuditFinding)">
            {{ serviceMode === 'agent' ? '确认不处理' : '确认暂不修复' }}
          </Button><template v-else>
            <Button @click="startDeferFinding">
              {{ serviceMode === 'agent' ? '不处理' : '暂不修复' }}
            </Button>
          </template>
        </template><Button v-if="drawer.type === 'audit-finding' && canIgnoreFinding(drawer.item as AuditFinding) && !deferMode" @click="ignoreFinding(drawer.item as AuditFinding)">
          忽略
        </Button><Button v-if="drawer.type === 'audit-finding' && canApproveFinding(drawer.item as AuditFinding) && !deferMode" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="processFinding(drawer.item as AuditFinding)">
          {{ serviceMode === 'managed' && role === 'ops' ? '审核通过，交客户审核' : '审核通过并生成任务' }}
        </Button><Button v-if="drawer.type === 'audit-finding' && !canApproveFinding(drawer.item as AuditFinding) && (drawer.item as AuditFinding).status !== '待处理' && (taskForFinding(drawer.item as AuditFinding) || strategyForFinding(drawer.item as AuditFinding))" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="openFindingDestination(drawer.item as AuditFinding)">
          {{ serviceMode === 'agent' && taskForFinding(drawer.item as AuditFinding)?.progress === 'brief' ? '去确认 Brief' : taskForFinding(drawer.item as AuditFinding) ? '进入任务' : '进入策略' }}
        </Button><template v-if="drawer.type === 'strategy' && canReviewStrategy(drawer.item as Strategy)">
          <Button v-if="strategyIgnoreMode" @click="strategyIgnoreMode = false">
            取消
          </Button><Button v-else @click="startIgnoreStrategy">
            {{ serviceMode === 'agent' ? '不处理' : '忽略' }}
          </Button><Button v-if="strategyIgnoreMode" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="ignoreStrategy(drawer.item as Strategy)">
            {{ serviceMode === 'agent' ? '确认不处理' : '确认忽略' }}
          </Button><Button v-else variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="confirmStrategy(drawer.item as Strategy)">
            {{ serviceMode === 'managed' && role === 'ops' ? '审核通过，交客户审核' : '审核通过并生成任务' }}
          </Button>
        </template><Button v-if="drawer.type === 'strategy' && ((drawer.item as Strategy).confirmed || (serviceMode === 'agent' && tasks.some(task => task.strategy === (drawer.item as Strategy).id || task.relatedStrategies.includes((drawer.item as Strategy).id))))" variant="primary" color="var(--geo-brand)" color-text="var(--primitive-white)" @click="confirmStrategy(drawer.item as Strategy)">
          {{ serviceMode === 'agent' && tasks.some(task => (task.strategy === (drawer.item as Strategy).id || task.relatedStrategies.includes((drawer.item as Strategy).id)) && task.progress === 'brief') ? '去确认 Brief' : '查看关联任务' }}
        </Button>
      </template>
    </GeoDrawer>
    <Transition name="geo-toast">
      <div v-if="toast" class="geo-toast" role="status">
        {{ toast }}
        <button v-if="toastTask" type="button" @click="openTask(toastTask)">{{ serviceMode === 'agent' ? '去确认 Brief' : '查看任务' }} →</button>
      </div>
    </Transition>
    <Transition name="geo-toast">
      <div v-if="processingNotice" class="geo-processing-notice" role="status">
        <span>{{ processingNotice === 'monitoring' ? '本轮概览与可见性监测结果已生成' : processingNotice === 'strategy' ? '诊断分析与优化策略已生成' : '本期周期报告已生成' }}</span>
        <button type="button" @click="openProcessedPage(processingNotice === 'monitoring' ? 'overview' : processingNotice === 'strategy' ? 'diagnosis' : 'report-center')">查看结果 →</button>
        <button type="button" class="geo-processing-notice__close" aria-label="关闭提示" @click="processingNotice = null">×</button>
      </div>
    </Transition>
  </div>
</template>
