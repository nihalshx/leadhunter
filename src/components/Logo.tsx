// NextLead brand marks (from the Codifykit brand kit — don't redraw).
import logoBlack from '@/assets/brand/nextlead-logo-black.svg'
import logoWhite from '@/assets/brand/nextlead-logo-white.svg'
import iconBlack from '@/assets/brand/nextlead-icon-black.svg'
import iconWhite from '@/assets/brand/nextlead-icon-white.svg'
import { useTheme } from '@/lib/theme'

/** Full logo (icon + "NextLead"): black in light mode, white in dark mode. */
export function Logo({ className }: { className?: string }) {
  const { isDark } = useTheme()
  return <img src={isDark ? logoWhite : logoBlack} alt="NextLead" className={className} draggable={false} />
}

/** Icon only. */
export function LogoIcon({ className }: { className?: string }) {
  const { isDark } = useTheme()
  return <img src={isDark ? iconWhite : iconBlack} alt="" className={className} draggable={false} />
}
