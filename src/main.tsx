import { StrictMode, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import '@fontsource/plus-jakarta-sans/400.css'
import '@fontsource/plus-jakarta-sans/500.css'
import '@fontsource/plus-jakarta-sans/600.css'
import '@fontsource/plus-jakarta-sans/700.css'
import './index.css'
import { ThemeProvider } from '@/lib/theme'
import { AiModeProvider } from '@/lib/aiMode'
import { ToastProvider } from '@/components/Toast'
import { Layout } from '@/components/Layout'
import { HomePage } from '@/pages/Home'

// Screens load the first time they are opened (smaller start-up).
const AgentPage = lazy(() => import('./pages/Agent').then((m) => ({ default: m.AgentPage })))
const NotesPage = lazy(() => import('./pages/Notes').then((m) => ({ default: m.NotesPage })))
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })))
const ReviewPage = lazy(() => import('./pages/Review').then((m) => ({ default: m.ReviewPage })))
const NewSearchPage = lazy(() => import('@/pages/NewSearch').then((m) => ({ default: m.NewSearchPage })))
const JobsPage = lazy(() => import('@/pages/Jobs').then((m) => ({ default: m.JobsPage })))
const SchedulesPage = lazy(() => import('@/pages/Schedules').then((m) => ({ default: m.SchedulesPage })))
const AskPage = lazy(() => import('@/pages/Ask').then((m) => ({ default: m.AskPage })))
const MeetingsPage = lazy(() => import('./pages/MeetingsPage').then((m) => ({ default: m.MeetingsPage })))
const LeadsPage = lazy(() => import('@/pages/Leads').then((m) => ({ default: m.LeadsPage })))
const LeadDetailPage = lazy(() => import('@/pages/LeadDetail').then((m) => ({ default: m.LeadDetailPage })))
const PipelinePage = lazy(() => import('@/pages/Pipeline').then((m) => ({ default: m.PipelinePage })))
const CallTrackerPage = lazy(() => import('@/pages/CallTracker').then((m) => ({ default: m.CallTrackerPage })))
const ExportPage = lazy(() => import('@/pages/Export').then((m) => ({ default: m.ExportPage })))
const SettingsPage = lazy(() => import('@/pages/Settings').then((m) => ({ default: m.SettingsPage })))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AiModeProvider>
        <HashRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="search" element={<NewSearchPage />} />
              <Route path="jobs" element={<JobsPage />} />
              <Route path="schedules" element={<SchedulesPage />} />
              <Route path="ask" element={<AgentPage />} />
              <Route path="ask-classic" element={<AskPage />} />
              <Route path="leads" element={<LeadsPage />} />
              <Route path="leads/:id" element={<LeadDetailPage />} />
              <Route path="pipeline" element={<PipelinePage />} />
              <Route path="calls" element={<CallTrackerPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="calendar" element={<CalendarPage />} />
              <Route path="notes" element={<NotesPage />} />
              <Route path="meetings" element={<MeetingsPage />} />
              <Route path="export" element={<ExportPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </HashRouter>
        </AiModeProvider>
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>
)
