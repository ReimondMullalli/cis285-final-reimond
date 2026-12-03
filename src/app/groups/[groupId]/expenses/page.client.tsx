'use client'

import { ActiveUserModal } from '@/app/groups/[groupId]/expenses/active-user-modal'
import { CreateFromReceiptButton } from '@/app/groups/[groupId]/expenses/create-from-receipt-button'
import { ExpenseList } from '@/app/groups/[groupId]/expenses/expense-list'
import ExportButton from '@/app/groups/[groupId]/export-button'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { TrackPage } from '@/lib/analytics/track-page'
import { isGroupClosed } from '@/lib/group-closure'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useCurrentGroup } from '../current-group-context'

export default function GroupExpensesPageClient({
  enableReceiptExtract,
}: {
  enableReceiptExtract: boolean
}) {
  const t = useTranslations('Expenses')
  const tClosed = useTranslations('ClosedGroup')
  const { groupId, group } = useCurrentGroup()
  // F1: no new expenses in a closed group (the server enforces it too).
  const closed = isGroupClosed(group)

  return (
    <>
      <TrackPage path={`/groups/${groupId}/expenses`} />
      <Card className="mb-4 rounded-none -mx-4 border-x-0 sm:border-x sm:rounded-lg sm:mx-0">
        <div className="flex flex-1">
          <CardHeader className="flex-1 p-4 sm:p-6">
            <CardTitle>{t('title')}</CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </CardHeader>
          <CardHeader className="p-4 sm:p-6 flex flex-row space-y-0 gap-2">
            <ExportButton groupId={groupId} />
            {enableReceiptExtract && !closed && <CreateFromReceiptButton />}
            {closed ? (
              <Button
                size="icon"
                disabled
                title={tClosed('createDisabled')}
                data-testid="create-expense-disabled"
              >
                <Plus className="w-4 h-4" />
              </Button>
            ) : (
              <Button asChild size="icon">
                <Link
                  href={`/groups/${groupId}/expenses/create`}
                  title={t('create')}
                >
                  <Plus className="w-4 h-4" />
                </Link>
              </Button>
            )}
          </CardHeader>
        </div>

        <CardContent className="p-0 pt-2 pb-4 sm:pb-6 flex flex-col gap-4 relative">
          <ExpenseList />
        </CardContent>
      </Card>

      <ActiveUserModal groupId={groupId} />
    </>
  )
}
