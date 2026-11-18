import type { NextLeadApi } from '@shared/api'

declare global {
  interface Window {
    api: NextLeadApi
  }
}

export const api: NextLeadApi = window.api
