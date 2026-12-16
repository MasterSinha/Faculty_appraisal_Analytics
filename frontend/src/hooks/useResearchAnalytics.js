import { useCallback, useEffect, useMemo, useState } from 'react'
import { researchAnalyticsApi } from '../services/researchAnalyticsApi'
import { sanitizeFilters } from '../utils/filterUtils'

const initialFilters = {
  page: 1,
  page_size: 10,
  search: '',
  school: '',
  department: '',
  indexing: '',
  year: '',
  sort_by: 'total_research_papers',
  sort_order: 'desc',
}

function emptyOverview() {
  return {
    total_faculty: 0,
    total_active_faculty: 0,
    faculty_with_research: 0,
    faculty_with_journal_publication: 0,
    faculty_with_book_publication: 0,
    total_research_papers: 0,
    total_journal_publications: 0,
    total_books: 0,
    total_book_publications: 0,
    total_projects: 0,
    total_research_projects: 0,
    total_patents: 0,
    total_conferences: 0,
    total_funding: 0,
    total_sanctioned_funding: 0,
    publication_participation_rate: 0,
  }
}

function emptyFaculty() {
  return { items: [], page: 1, page_size: 10, total: 0, total_pages: 0 }
}

function emptyDepartments() {
  return { items: [], page: 1, page_size: 100, total: 0, total_pages: 0 }
}

function emptyFilterOptions() {
  return { schools: [], departments: [], years: [], indexing_categories: [], project_statuses: [], funding_agencies: [] }
}

function emptyDashboardData() {
  return {
    overview: emptyOverview(),
    indexing: [],
    faculty: emptyFaculty(),
    trend: [],
    projects: [],
    scores: null,
    topFaculty: [],
    topJournals: [],
    departments: emptyDepartments(),
    insights: [],
    attentionAlerts: [],
    dataQuality: {},
    filterOptions: emptyFilterOptions(),
    schoolSummary: [],
    meta: {},
  }
}

function fulfilled(result, fallback = null) {
  return result.status === 'fulfilled' ? result.value : fallback
}

function firstFailureMessage(results) {
  return results.find((result) => result.status === 'rejected')?.reason?.message || ''
}

function hasLiveCoreData({ overview, faculty, trend, departments }) {
  return Boolean(
    overview
    || Number(faculty?.total || 0) > 0
    || Number(departments?.total || 0) > 0
    || (trend || []).length > 0,
  )
}

function indexingFromOverview(overview) {
  if (!overview) return []
  return [
    { indexing: 'Journals', total_papers: overview.total_journal_publications || overview.total_research_papers || 0, total_faculty: overview.faculty_with_journal_publication || 0, vc_score: 0 },
    { indexing: 'Books', total_papers: overview.total_book_publications || overview.total_books || 0, total_faculty: overview.faculty_with_book_publication || 0, vc_score: 0 },
    { indexing: 'Patents', total_papers: overview.total_patents || 0, total_faculty: 0, vc_score: 0 },
    { indexing: 'Projects', total_papers: overview.total_research_projects || overview.total_projects || 0, total_faculty: 0, vc_score: 0 },
  ]
}

export function useResearchAnalytics() {
  const [filters, setFilters] = useState(initialFilters)
  const [data, setData] = useState(emptyDashboardData)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const demoMode = false

  const updateFilters = useCallback((nextFilters) => {
    setFilters((current) => {
      const nextCleanFilters = sanitizeFilters(nextFilters)
      return { ...current, ...nextCleanFilters, page: nextFilters.page || 1 }
    })
  }, [])

  const refresh = useCallback(async () => {
    setError('')

    try {
      const cleanFilters = sanitizeFilters(filters)

      try {
        const dashboard = await researchAnalyticsApi.dashboard(cleanFilters)
        setData((current) => ({
          ...current,
          overview: dashboard.overview || emptyOverview(),
          indexing: dashboard.indexing?.length ? dashboard.indexing : indexingFromOverview(dashboard.overview),
          faculty: dashboard.faculty || emptyFaculty(),
          trend: dashboard.trend || [],
          projects: dashboard.projects || [],
          scores: dashboard.scores || null,
          topFaculty: dashboard.topFaculty || [],
          topJournals: dashboard.topJournals || [],
          departments: dashboard.departments || emptyDepartments(),
          schoolSummary: dashboard.schoolSummary || [],
          insights: dashboard.insights || [],
          attentionAlerts: dashboard.attentionAlerts || [],
          dataQuality: dashboard.dataQuality || {},
          filterOptions: dashboard.filterOptions || current.filterOptions || emptyFilterOptions(),
          meta: dashboard.meta || {},
        }))
        setLoading(false)
        return
      } catch (dashboardError) {
        if (!String(dashboardError.message || '').includes('[HTTP 404]')) {
          setError(`Dashboard summary unavailable, loading live sections separately. ${dashboardError.message}`)
        }
      }

      const coreResults = await Promise.allSettled([
        researchAnalyticsApi.overview(cleanFilters),
        researchAnalyticsApi.faculty(cleanFilters),
        researchAnalyticsApi.trend(cleanFilters),
      ])

      const [overviewRes, facultyRes, trendRes] = coreResults

      const overview = fulfilled(overviewRes)
      const faculty = fulfilled(facultyRes, emptyFaculty())
      const trend = fulfilled(trendRes)?.data || []
      const departments = emptyDepartments()

      if (hasLiveCoreData({ overview, faculty, trend, departments })) {
        setData((current) => ({
          ...current,
          overview: overview || emptyOverview(),
          indexing: indexingFromOverview(overview),
          faculty,
          trend,
          departments,
          filterOptions: current.filterOptions || emptyFilterOptions(),
        }))
        setLoading(false)

        const secondaryResults = await Promise.allSettled([
          researchAnalyticsApi.indexing(cleanFilters),
          researchAnalyticsApi.projects(cleanFilters),
          researchAnalyticsApi.scores(cleanFilters),
          researchAnalyticsApi.topFaculty(10, cleanFilters),
          researchAnalyticsApi.topJournals(10),
          researchAnalyticsApi.filters(),
          researchAnalyticsApi.departments(cleanFilters),
          researchAnalyticsApi.insights(cleanFilters),
          researchAnalyticsApi.dataQuality(cleanFilters),
        ])

        const [indexingRes, projectsRes, scoresRes, topFacultyRes, topJournalsRes, filterOptionsRes, departmentsRes, insightsRes, dataQualityRes] = secondaryResults
        const indexing = fulfilled(indexingRes)?.data || indexingFromOverview(overview)
        const projects = fulfilled(projectsRes)?.data || []
        const scores = fulfilled(scoresRes)
        const topFaculty = fulfilled(topFacultyRes)?.data || []
        const topJournals = fulfilled(topJournalsRes)?.data || []
        const filterOptions = fulfilled(filterOptionsRes)
        const liveDepartments = fulfilled(departmentsRes, emptyDepartments())
        const insights = fulfilled(insightsRes)?.insights || []
        const dataQuality = fulfilled(dataQualityRes) || {}

        setData((current) => ({
          ...current,
          indexing,
          projects,
          scores: scores || null,
          topFaculty,
          topJournals,
          filterOptions: filterOptions || current.filterOptions || emptyFilterOptions(),
          departments: liveDepartments,
          insights,
          dataQuality,
        }))

        const failedCount = [...coreResults, ...secondaryResults].filter((result) => result.status === 'rejected').length
        if (failedCount > 0) {
          setError(`Live data loaded partially. ${firstFailureMessage([...coreResults, ...secondaryResults])}`)
        }
      } else {
        setData(emptyDashboardData())
        const firstErr = firstFailureMessage(coreResults) || 'Unable to connect to the live Research Analytics API.'
        setError(firstErr)
        setLoading(false)
      }
    } catch (requestError) {
      setData(emptyDashboardData())
      setError(requestError.message || 'Unable to load live research analytics.')
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      refresh()
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [refresh])

  const exportCsv = useCallback(async () => {
    try {
      setError('')
      await researchAnalyticsApi.downloadExport({ ...sanitizeFilters(filters), format: 'csv' })
    } catch (err) {
      setError(err.message || 'CSV export failed.')
    }
  }, [filters])

  const exportXlsx = useCallback(async () => {
    try {
      setError('')
      await researchAnalyticsApi.downloadExport({ ...sanitizeFilters(filters), format: 'xlsx' })
    } catch (err) {
      setError(err.message || 'Excel export failed.')
    }
  }, [filters])

  return useMemo(
    () => ({ data, filters, updateFilters, loading, error, demoMode, refresh, exportCsv, exportXlsx }),
    [data, filters, updateFilters, loading, error, demoMode, refresh, exportCsv, exportXlsx],
  )
}
