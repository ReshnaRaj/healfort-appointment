'use client';

import { cn } from "@/lib/utils";

/**
 * Optimized Logo component with lazy-friendly SVG.
 */
export function Logo({ className, isTransparent }: { className?: string, isTransparent?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn(isTransparent ? 'text-white' : 'text-primary')}
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="15" stroke="currentColor" strokeWidth="2" />
        <g className={cn(isTransparent ? 'text-white' : 'text-destructive')}>
            <rect x="9" y="10" width="4" height="12" rx="2" fill="currentColor" />
            <rect x="19" y="10" width="4" height="12" rx="2" fill="currentColor" />
        </g>
        <g className={cn(isTransparent ? 'text-white' : 'text-secondary')}>
            <rect x="14" y="7" width="4" height="8" rx="2" fill="currentColor" />
            <rect x="14" y="17" width="4" height="8" rx="2" fill="currentColor" />
        </g>
      </svg>
      <div className="flex flex-col">
        <div className={cn(
            "font-headline text-xl font-bold leading-none flex items-center",
            isTransparent ? "text-white" : "text-primary"
        )}>
            <span>HEALFORT</span>
        </div>
        <span className={cn(
            "text-xs font-medium tracking-[0.25em] pl-px",
            isTransparent ? "text-white/80" : "text-secondary"
        )}>HOSPITAL</span>
      </div>
    </div>
  );
}
