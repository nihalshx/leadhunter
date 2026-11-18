import { useEffect, useState } from 'react'
import type { JobLogLine, JobView } from '@shared/jobs'
import { api } from './api'

/** All jobs, kept up to date live. */
export function useJobs(): JobView[] {
  const [jobs, setJobs] = useState<JobView[]>([])
  useEffect(() => {
    let alive = true
    api.jobs.list().then((list) => alive && setJobs(list))
    const off = api.jobs.onUpdate((job) =>
      setJobs((prev) => {
        const i = prev.findIndex((j) => j.id === job.id)
        if (i === -1) return [job, ...prev]
        const next = prev.slice()
        next[i] = job
        return next
      })
    )
    return () => {
      alive = false
      off()
    }
  }, [])
  return jobs
}

/** Log lines of one job, live. */
export function useJobLogs(id: number | null): JobLogLine[] {
  const [lines, setLines] = useState<JobLogLine[]>([])
  useEffect(() => {
    if (id == null) return setLines([])
    let alive = true
    api.jobs.logs(id).then((l) => alive && setLines(l))
    const off = api.jobs.onLog((line) => {
      if (line.searchId === id) setLines((prev) => [...prev.slice(-299), line])
    })
    return () => {
      alive = false
      off()
    }
  }, [id])
  return lines
}
