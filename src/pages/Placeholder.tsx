import type { ReactNode } from 'react'
import { EmptyState, PageHeader } from '@/components/ui'

export function PlaceholderPage({
  title,
  description,
  icon,
  heading,
  phase,
  children
}: {
  title: string
  description: string
  icon: ReactNode
  heading: string
  phase: number
  children?: ReactNode
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <EmptyState icon={icon} title={heading}>
        {children}
        <p className="mt-3 text-xs">This screen is built in phase {phase}.</p>
      </EmptyState>
    </>
  )
}
