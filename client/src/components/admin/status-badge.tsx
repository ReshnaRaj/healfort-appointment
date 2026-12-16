import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const TONES: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-800', CONFIRMED: 'bg-blue-100 text-blue-800', CHECKED_IN: 'bg-cyan-100 text-cyan-800',
  IN_CONSULTATION: 'bg-indigo-100 text-indigo-800', COMPLETED: 'bg-emerald-100 text-emerald-800', CANCELLED: 'bg-red-100 text-red-800', NO_SHOW: 'bg-slate-200 text-slate-700',
  ACTIVE: 'bg-emerald-100 text-emerald-800', INACTIVE: 'bg-slate-200 text-slate-700', AVAILABLE: 'bg-emerald-100 text-emerald-800',
  ON_LEAVE: 'bg-amber-100 text-amber-800', UNAVAILABLE: 'bg-red-100 text-red-800', PUBLISHED: 'bg-emerald-100 text-emerald-800', DRAFT: 'bg-slate-200 text-slate-700',
  ONLINE: 'bg-emerald-100 text-emerald-800', OFFLINE: 'bg-slate-200 text-slate-700', ERROR: 'bg-red-100 text-red-800', UNCONFIGURED: 'bg-amber-100 text-amber-800',
};
export const labelize = (s: string) => s.toLowerCase().split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return <Badge variant="outline" className={cn('border-transparent font-medium', TONES[status] ?? 'bg-muted', className)}>{labelize(status)}</Badge>;
}
