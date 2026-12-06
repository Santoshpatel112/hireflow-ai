import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#F3ECF5] text-[#280B27] dark:bg-[#2F1A33] dark:text-[#F3E8F5]',
        crimson: 'bg-rose-50 text-[#D32A43] border border-rose-200/70 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
        success: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
        warning: 'bg-amber-50 text-amber-800 border border-amber-200/70 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
        danger: 'bg-red-50 text-red-700 border border-red-200/70 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900',
        info: 'bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-900',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
