// Phone numbers: normalise to E.164, detect mobile vs landline, build tel: / WhatsApp links.

import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max'
import type { PhoneType } from '@shared/leads'
import { DEFAULT_COUNTRY } from '@shared/money'

export interface NormalisedPhone {
  raw: string
  e164: string
  display: string
  type: PhoneType
}

export function normalisePhone(raw: string | null | undefined, defaultRegion: string = DEFAULT_COUNTRY): NormalisedPhone | null {
  if (!raw || !raw.trim()) return null
  const cleaned = raw.trim()
  const parsed = parsePhoneNumberFromString(cleaned, (defaultRegion || DEFAULT_COUNTRY).toUpperCase() as CountryCode)
  if (!parsed || !parsed.isPossible()) return null
  const numberType = parsed.getType()
  let type: PhoneType = 'unknown'
  if (numberType === 'MOBILE') type = 'mobile'
  else if (numberType === 'FIXED_LINE') type = 'landline'
  else if (numberType === 'FIXED_LINE_OR_MOBILE') type = 'unknown'
  // India: every 10-digit number starting 6–9 is a mobile, even when the library is unsure.
  if (type === 'unknown' && parsed.countryCallingCode === '91' && /^[6-9]\d{9}$/.test(parsed.nationalNumber)) type = 'mobile'
  return { raw: cleaned, e164: parsed.number, display: parsed.formatInternational(), type }
}

export function telLink(e164: string): string {
  return `tel:${e164}`
}

export function whatsAppLink(e164: string, text?: string): string {
  const base = `https://wa.me/${e164.replace(/^\+/, '')}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}
