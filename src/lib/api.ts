import type { LeadHunterApi } from '@shared/api'

declare global {
  interface Window {
    api: LeadHunterApi
  }
}

export const api: LeadHunterApi = window.api
