// Lead (business) data as shown in the Leads table.

export const CRM_STATUSES = [
  'New',
  'No answer',
  'Call back',
  'Interested',
  'Not interested',
  'Meeting set',
  'Won',
  'Lost'
] as const
export type CrmStatus = (typeof CRM_STATUSES)[number]

export type PhoneType = 'mobile' | 'landline' | 'unknown'

export interface LeadRow {
  id: number
  name: string
  category: string | null
  area: string | null
  city: string | null
  address: string | null
  phoneDisplay: string | null
  phoneE164: string | null
  phoneType: PhoneType | null
  websiteUrl: string | null
  rating: number | null
  reviewCount: number | null
  mapsUrl: string | null
  status: string
  followUpDate: string | null
  score: number | null
  /** Searches (ids) this business was found in. */
  searchIds: number[]
  niches: string
  createdAt: string
}
