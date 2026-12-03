'use client'

import { useToast } from '@/components/ui/use-toast'
import { useTranslations } from 'next-intl'

/**
 * Returns a callback that shows a toast for an expense create/update/delete
 * the server rejected. A FORBIDDEN error from these procedures means the group
 * is closed (F1, see src/trpc/routers/groups/closure-errors.ts).
 */
export function useExpenseErrorToast() {
  const t = useTranslations('ClosedGroup')
  const { toast } = useToast()

  return (error: unknown) => {
    const code = (error as { data?: { code?: string } } | null)?.data?.code
    const key = code === 'FORBIDDEN' ? 'RejectedToast' : 'SaveErrorToast'
    toast({
      title: t(`${key}.title`),
      description: t(`${key}.description`),
      variant: 'destructive',
    })
  }
}
