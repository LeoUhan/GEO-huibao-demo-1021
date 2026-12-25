import type { GenerateLatestReportRequest, GenerateLatestReportResponse, ReportDetailBundle, ReportListItem, ReportListParams, ReportListResponse, ReportQuotaResponse } from '../api/reports'
import type { ReportRecord } from '../data/report-center-data'
import { createDemoReport } from '../data/report-center-data'
import { getActivePlan } from './config-service'
import { readMockState, updateMockState } from './repository'

const reportTypeCode = { weekly: 1, monthly: 2, quarterly: 3, adhoc: 4, expert: 5 } as const
export function mockReportId(report: ReportRecord): number {
  const dateDigits = report.date.replaceAll('-', '').slice(-8)
  return Number(`${reportTypeCode[report.type]}${dateDigits}${report.marketId ?? 0}`)
}
export function findMockReportById(id: string | number): ReportRecord | undefined {
  return readMockState().reports.items.find(item => item.id === id || mockReportId(item) === Number(id))
}
function toListItem(report: ReportRecord): ReportListItem {
  const date = `${report.date}T00:00:00`
  const type = report.type === 'adhoc' || report.type === 'expert' ? 'latest' : report.type
  const status = report.status === 'generated' ? 1 : report.status === 'failed' ? 2 : report.status === 'archived' ? 3 : 0
  return { reportId: mockReportId(report), marketId: report.marketId, reportNo: report.id, reportType: type, reportName: report.title, reportFocus: report.summary, reportTags: JSON.stringify(report.tags), periodStart: date, periodEnd: date, scopeSummary: report.scopeSummary ?? '德国 · 德语', status, empty: report.empty ?? false, createTime: date }
}
export async function getReportList(params: ReportListParams): Promise<ReportListResponse> {
  const records = [...readMockState().reports.items].sort((left, right) => right.date.localeCompare(left.date)).map(toListItem)
  const filtered = records.filter(item => !params.reportType || params.reportType === 'all' || item.reportType === params.reportType)
  const pageNum = params.pageNum ?? 1
  const pageSize = params.pageSize ?? 10
  const count = (type: string) => records.filter(item => type === 'all' || item.reportType === type).length
  return { counts: { all: records.length, weekly: count('weekly'), monthly: count('monthly'), quarterly: count('quarterly'), latest: count('latest') }, page: { total: filtered.length, pageNum, pageSize, records: filtered.slice((pageNum - 1) * pageSize, pageNum * pageSize) } }
}
export async function getReportQuota(_siteId: string): Promise<ReportQuotaResponse> {
  const plan = await getActivePlan()
  const monthlyLimit = plan.quota.monthlyReportLimit
  let state = readMockState()
  if (state.reports.quotaPlanLimit !== monthlyLimit) {
    updateMockState((draft) => {
      draft.reports.quota = monthlyLimit
      draft.reports.quotaPlanLimit = monthlyLimit
    })
    state = readMockState()
  }
  const residueCount = monthlyLimit === 0 ? null : Math.max(0, Math.min(monthlyLimit, state.reports.quota))
  const usedCount = monthlyLimit === 0 ? 0 : monthlyLimit - (residueCount ?? 0)
  return { monthlyLimit, usedCount, residueCount, exhausted: monthlyLimit > 0 && residueCount === 0, billingMonth: new Date().toISOString().slice(0, 7) }
}
export async function generateLatestReport(request: GenerateLatestReportRequest): Promise<GenerateLatestReportResponse> {
  await getReportQuota(request.siteId)
  const state = readMockState()
  const plan = await getActivePlan()
  const enabledMarkets = state.config.markets.filter(market => market.status === 1)
  if (!enabledMarkets.length)
    throw new Error('当前没有已启用市场，无法生成报告')
  if (plan.quota.monthlyReportLimit > 0 && state.reports.quota <= 0)
    throw new Error('本月全市场共享报告额度已用完')

  let reports = [...state.reports.items]
  for (const market of enabledMarkets) {
    const latestRound = state.monitoring.rounds.find(round => (round.marketId ?? state.config.activeMarketId) === market.id)
    const snapshotRoundId = latestRound ? latestRound.apiId ?? Number(latestRound.date.replaceAll('-', '')) : undefined
    const country = state.config.dictionaries.country?.find(item => item.dictValue === market.marketCountry)?.dictLabel ?? market.marketCountry ?? '德国'
    const language = state.config.dictionaries.language?.find(item => item.dictValue === market.marketLanguage)?.dictLabel ?? market.marketLanguage ?? '德语'
    const result = createDemoReport(reports, 1, new Date(), snapshotRoundId, market.id, `${country} · ${language}`)
    if (!result.report)
      throw new Error('报告生成失败')
    reports = result.reports
  }

  updateMockState((draft) => {
    draft.reports.items = reports
    if (plan.quota.monthlyReportLimit > 0)
      draft.reports.quota = Math.max(0, state.reports.quota - 1)
    draft.reports.quotaPlanLimit = plan.quota.monthlyReportLimit
  })
  return { taskNo: `MOCK-${mockReportId(reports[0])}`, status: 2 }
}

export async function getReportDetailBundle(reportId: number): Promise<ReportDetailBundle> {
  const report = findMockReportById(reportId)
  if (!report)
    throw new Error('找不到这份本地演示报告')
  // The detail screen renders its local report profile directly; this empty contract keeps legacy callers local too.
  return { detail: { header: { reportId, reportName: report.title, reportType: report.type === 'adhoc' || report.type === 'expert' ? 'latest' : report.type, periodStart: report.date, periodEnd: report.date, scopeSummary: report.scopeSummary ?? '德国 · 德语', monitorCadence: '每周', personaCount: 3, intentCount: 4, keywordCount: 5, questionCount: 67, platformCount: 5, status: 1, summary: report.summary }, narratives: [], trendPoints: [], ribbon: { sovRate: 31, competitorGap: { label: '与领先品牌差距', applicable: true, headCompetitor: 'Flow', ownRank: 2, mentionGap: '14pp', recommendGap: '13pp' }, soaBottom: { label: '品牌提及率', value: 42 } } }, metrics: [], platforms: [], questions: { records: [], total: 0, size: 10, current: 1, pages: 0 }, sources: {}, sourcePages: {}, evidence: { credibility: { totalSample: 1200, validSample: 1169, validReturnRate: 97.4, dualSourceRate: 91, manualReviewRate: 96, manualReviewCount: 62, repeatablePp: 3.1, overallCiPp: 2.8, personaCiJson: '{}', iabCheckJson: '{}' }, total: 0, pageNum: 1, pageSize: 10, evidences: [] }, competitors: { summaryText: '', positioning: '', bullets: [], nextPeriod: '', narrative: { compInsight: '', gapPlatform: '', gapPersonaIntent: '', gapSource: '' }, overallRanks: [], platformMatrix: [], personaIntentMatrix: [], sourceCooccurrence: [] } } as ReportDetailBundle
}
