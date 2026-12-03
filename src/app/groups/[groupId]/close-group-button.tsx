'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { isGroupClosed } from '@/lib/group-closure'
import { useActiveUser } from '@/lib/hooks'
import { trpc } from '@/trpc/client'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { useCurrentGroup } from './current-group-context'

/** "Close group" / "Reopen group" button in the group header (F1). */
export function CloseGroupButton() {
  const { group, groupId } = useCurrentGroup()
  const t = useTranslations('ClosedGroup')
  const { toast } = useToast()
  const activeUserId = useActiveUser(groupId)
  const utils = trpc.useUtils()
  const close = trpc.groups.close.useMutation()
  const reopen = trpc.groups.reopen.useMutation()
  const [dialogOpen, setDialogOpen] = useState(false)

  if (!group) return null

  const closed = isGroupClosed(group)
  const isPending = close.isPending || reopen.isPending

  const run = async (mutation: typeof close | typeof reopen) => {
    try {
      await mutation.mutateAsync({
        groupId,
        participantId: activeUserId ?? undefined,
      })
    } catch {
      toast({
        title: t('ErrorToast.title'),
        description: t('ErrorToast.description'),
        variant: 'destructive',
      })
    } finally {
      // Refresh in both cases: on a conflict, the group changed elsewhere.
      await Promise.all([
        utils.groups.invalidate(),
        utils.groups.activities.invalidate(),
      ])
      setDialogOpen(false)
    }
  }

  if (closed) {
    return (
      <Button
        variant="secondary"
        className="flex-shrink-0"
        title={t('reopen')}
        disabled={isPending}
        onClick={() => run(reopen)}
        data-testid="reopen-group-button"
      >
        {isPending ? (
          <Loader2 className="w-4 h-4 sm:mr-2 animate-spin" />
        ) : (
          <LockOpen className="w-4 h-4 sm:mr-2" />
        )}
        <span className="hidden sm:inline">{t('reopen')}</span>
      </Button>
    )
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogTrigger asChild>
        <Button
          variant="secondary"
          className="flex-shrink-0"
          title={t('close')}
          data-testid="close-group-button"
        >
          <Lock className="w-4 h-4 sm:mr-2" />
          <span className="hidden sm:inline">{t('close')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t('ConfirmDialog.title')}</DialogTitle>
        <DialogDescription>{t('ConfirmDialog.description')}</DialogDescription>
        <DialogFooter className="flex flex-col gap-2">
          <Button disabled={isPending} onClick={() => run(close)}>
            {isPending ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Lock className="w-4 h-4 mr-2" />
            )}
            {t('ConfirmDialog.confirm')}
          </Button>
          <DialogClose asChild>
            <Button variant="secondary">{t('ConfirmDialog.cancel')}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
