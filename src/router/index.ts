import { createRouter, createWebHistory } from 'vue-router'
import GeoWorkbenchLayout from '../layouts/GeoWorkbenchLayout.vue'
import { useGeoContextStore } from '../stores/geo-context'

declare module 'vue-router' {
  interface RouteMeta {
    /** 页面标题，afterEach 里拼接 document.title */
    title?: string
    /** 标记后，未完成引导（含跳过）访问该页会被守卫重定向回 /onboarding */
    requiresOnboarding?: boolean
  }
}

export function createAppRouter() {
  const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
      {
        path: '/',
        component: GeoWorkbenchLayout,
        children: [
          {
            path: '',
            redirect: (to) => {
              const { reportId, view, ...query } = to.query
              if (typeof reportId === 'string' && reportId)
                return { name: 'report-detail', params: { reportId }, query }
              if (view === 'report-center')
                return { name: 'report-center', query }
              if (view === 'overview')
                return { name: 'overview', query }
              return { name: 'diagnosis' }
            },
          },
          {
            path: 'overview',
            name: 'overview',
            component: () => import('../views/OverviewView.vue'),
            meta: { title: '概览', requiresOnboarding: true },
          },
          {
            path: 'diagnosis',
            name: 'diagnosis',
            component: () => import('../views/DiagnosisView.vue'),
            meta: { title: '诊断与策略', requiresOnboarding: true },
          },
          {
            path: 'optimization',
            name: 'optimization',
            component: () => import('../views/OptimizationView.vue'),
            meta: { title: '优化中心', requiresOnboarding: true },
          },
          {
            path: 'operations-review',
            name: 'operations-review',
            component: () => import('../views/OperationsReviewView.vue'),
            meta: { title: '运营复盘与 Agent 升级', requiresOnboarding: true },
          },
          {
            path: 'optimization/tasks/:taskId',
            name: 'task-detail',
            component: () => import('../views/TaskDetailView.vue'),
            meta: { title: '任务详情', requiresOnboarding: true },
          },
          {
            path: 'visibility-monitoring',
            name: 'visibility-monitoring',
            component: () => import('../views/VisibilityMonitoringView.vue'),
            meta: { title: '可见性监测', requiresOnboarding: true },
          },
          {
            path: 'report-center',
            name: 'report-center',
            component: () => import('../views/ReportCenterView.vue'),
            meta: { title: '报告中心', requiresOnboarding: true },
          },
          { path: 'content-verification', name: 'content-verification', component: () => import('../views/ContentVerificationView.vue'), meta: { title: '品牌内容核验', requiresOnboarding: true } },
          {
            path: 'onboarding',
            name: 'onboarding',
            component: () => import('../views/OnboardingView.vue'),
            meta: { title: '品牌知识引导' },
          },
          {
            path: 'geo-entry-check',
            name: 'geo-entry-check',
            redirect: to => ({ name: 'onboarding', query: { ...to.query, preview: '1', entryCheck: to.query.entryCheck ?? 'website' } }),
            meta: { title: 'GEO 启动检查' },
          },
        ],
      },
      {
        path: '/market-setup',
        name: 'market-setup',
        component: () => import('../views/MarketSetupView.vue'),
        meta: { title: '新增市场配置', requiresOnboarding: true },
      },
      {
        path: '/reports/:reportId',
        name: 'report-detail',
        component: () => import('../views/ReportDetailView.vue'),
        meta: { title: '报告详情', requiresOnboarding: true },
      },
      { path: '/:pathMatch(.*)*', redirect: '/' },
    ],
    scrollBehavior: () => ({ top: 0 }),
  })

  router.beforeEach(async (to) => {
    const geoContext = useGeoContextStore()
    let entryStatus = geoContext.entryStatus?.entryStatus
    if (['overview', 'market-setup'].includes(String(to.name)) && ['starter', 'growth', 'pro'].includes(String(to.query.marketPlanPreview)))
      return true
    if (to.name === 'market-setup' && typeof to.query.resumeMarketId === 'string')
      return true
    if (to.name === 'onboarding') {
      if (to.query.preview === '1' || to.query.preflight === 'passed')
        return true
      return entryStatus === 'CONFIGURED'
        ? { name: 'overview' }
        : { name: 'onboarding', query: { ...to.query, preview: '1', entryCheck: to.query.entryCheck ?? 'service' } }
    }
    if (!to.meta.requiresOnboarding || entryStatus === 'CONFIGURED')
      return true

    if (!entryStatus) {
      try {
        entryStatus = (await geoContext.refreshEntryStatus()).entryStatus
      }
      catch {
        return { name: 'onboarding', query: { preview: '1', entryCheck: 'service', returnTo: to.fullPath } }
      }
    }

    if (entryStatus === 'CONFIGURED')
      return true
    return { name: 'onboarding', query: { preview: '1', entryCheck: 'service', returnTo: to.fullPath } }
  })

  router.afterEach((to) => {
    const title = to.meta.title
    document.title = title ? `${title} · GEO Agent` : 'GEO Agent'
  })

  return router
}

export default createAppRouter()
