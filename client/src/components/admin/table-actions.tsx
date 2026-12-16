'use client';

import Link from 'next/link';
import { Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TableCell, TableHead } from '@/components/ui/table';
import { cn } from '@/lib/utils';

/**
 * One Actions column for every admin table: always the last column, labelled "Actions", sized to its content,
 * right-aligned and never wrapping, so the buttons line up row after row and page after page.
 */
export function ActionsHead({ className, label = 'Actions' }: { className?: string; label?: string }) {
  return <TableHead className={cn('w-px whitespace-nowrap text-right', className)}>{label}</TableHead>;
}

export function ActionsCell({ children, className, stopRowClick }: { children: React.ReactNode; className?: string; stopRowClick?: boolean }) {
  return (
    <TableCell className={cn('w-px whitespace-nowrap text-right', className)} onClick={stopRowClick ? (e) => e.stopPropagation() : undefined}>
      <div className="flex items-center justify-end gap-1">{children}</div>
    </TableCell>
  );
}

/** Standard "open this record" icon button. */
export function ViewAction({ href, label }: { href: string; label: string }) {
  return (
    <Button asChild size="icon" variant="ghost">
      <Link href={href} aria-label={label} title={label}><Eye className="h-4 w-4" /></Link>
    </Button>
  );
}
