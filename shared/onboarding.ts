// The first-run guide and the Getting started checklist on Home.

export interface ChecklistItem {
  key: 'profile' | 'prices' | 'ai' | 'instagram' | 'google' | 'search' | 'review' | 'call' | 'buddy' | 'backup'
  label: string
  done: boolean
  /** Optional steps don't block "all done". */
  optional: boolean
  hint: string
  /** Where to fix it. */
  to: string
}

export interface OnboardingStatus {
  items: ChecklistItem[]
  done: number
  total: number
  leads: number
}
