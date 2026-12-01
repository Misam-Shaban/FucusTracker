'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { deactivateUser, reactivateUser } from '@/lib/actions/user.actions';
import { qk } from '@/lib/query-keys';

/** Confirm deactivate (blocks sign-in, keeps data) or reactivate. */
export function DeactivateUserDialog({
  user,
  open,
  onOpenChange,
}: {
  user: { id: string; name: string; isActive: boolean };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const deactivating = user.isActive;

  async function confirm() {
    setPending(true);
    const result = deactivating ? await deactivateUser(user.id) : await reactivateUser(user.id);
    setPending(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(deactivating ? `${user.name} deactivated` : `${user.name} reactivated`);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.users() }),
      queryClient.invalidateQueries({ queryKey: qk.user(user.id) }),
    ]);
    onOpenChange(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {deactivating ? `Deactivate ${user.name}?` : `Reactivate ${user.name}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {deactivating
              ? 'They will be signed out and unable to sign in. Their timesheets and time entries are kept, and pending approvals can still be processed.'
              : 'They will be able to sign in again with their existing account.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending}
            className={deactivating ? buttonVariants({ variant: 'destructive' }) : undefined}
            onClick={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            {pending ? 'Working…' : deactivating ? 'Deactivate' : 'Reactivate'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
