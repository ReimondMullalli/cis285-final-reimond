'use client'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { isGroupClosed } from '@/lib/group-closure'
import { formatDate } from '@/lib/utils'
import { Lock } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { useCurrentGroup } from './current-group-context'

/** The "Closed" banner shown on every page of a closed group (F1). */
export const ClosedGroupNotice = () => {
  const { group } = useCurrentGroup()
  const t = useTranslations('ClosedGroup')
  const locale = useLocale()

  if (!group || !isGroupClosed(group) || !group.closedAt) return null

  return (
    <Alert
      className="border-amber-600 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100 [&>svg]:text-amber-700 dark:[&>svg]:text-amber-300"
      data-testid="closed-group-notice"
    >
      <Lock className="w-4 h-4" />
      <AlertTitle className="font-bold">{t('title')}</AlertTitle>
      <AlertDescription>
        {t('description', {
          date: formatDate(group.closedAt, locale, { dateStyle: 'medium' }),
        })}
      </AlertDescription>
    </Alert>
  )
}
