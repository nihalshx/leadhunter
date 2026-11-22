import { AgentPage } from './pages/Agent'
import { NotesPage } from './pages/Notes'
import { CalendarPage } from './pages/CalendarPage'
import { ReviewPage } from './pages/Review'
import { StrictMode } from 'react'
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
import { NewSearchPage } from '@/pages/NewSearch'
import { JobsPage } from '@/pages/Jobs'
import { SchedulesPage } from '@/pages/Schedules'
import { AskPage } from '@/pages/Ask'
import { MeetingsPage } from './pages/MeetingsPage'
import { LeadsPage } from '@/pages/Leads'
import { LeadDetailPage } from '@/pages/LeadDetail'
import { PipelinePage } from '@/pages/Pipeline'
import { CallTrackerPage } from '@/pages/CallTracker'
import { ExportPage } from '@/pages/Export'
import { SettingsPage } from '@/pages/Settings'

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
