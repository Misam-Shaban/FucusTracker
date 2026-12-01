'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import type { Role } from '@/lib/db/schema';

import { NavLinks } from './nav-links';

/** Hamburger + left drawer with the same role-filtered nav as the sidebar (below md). */
export function MobileNav({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="md:hidden"
        aria-label="Open navigation"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu className="size-5" aria-hidden />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="bg-sidebar p-0 text-sidebar-foreground">
          <div className="flex h-14 items-center border-b px-4">
            <SheetTitle asChild>
              <Link href="/" onClick={close} className="text-base font-semibold tracking-tight">
                FocusTracker
              </Link>
            </SheetTitle>
            <SheetDescription className="sr-only">Main navigation</SheetDescription>
          </div>
          <NavLinks role={role} onNavigate={close} />
        </SheetContent>
      </Sheet>
    </>
  );
}
