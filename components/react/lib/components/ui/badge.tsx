import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  `inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2`,
  {
    variants: {
      variant: {
        default:
          `border-transparent bg-primary text-primary-foreground shadow hover:bg-primary/80`,
        secondary:
          `border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80`,
        destructive:
          `border-transparent bg-destructive text-destructive-foreground shadow hover:bg-destructive/80`,
        outline: `text-foreground`,
        // Semantic status variants — used by `mows vms`, `filez jobs`, etc. to
        // render resource state badges without each app reinventing colours.
        // Text shades are theme-split for WCAG AA on the /20 tint: a dark
        // -800 shade for light mode, a bright -400/-300 shade for dark mode.
        // A single -500 literal does NOT flip with the theme and fails the
        // contrast gate on the near-white light-mode tint (~2.5:1).
        success: `border-transparent bg-emerald-500/20 text-emerald-800 dark:text-emerald-400`,
        warning: `border-transparent bg-amber-500/20 text-amber-800 dark:text-amber-400`,
        info: `border-transparent bg-sky-500/20 text-sky-800 dark:text-sky-300`,
        muted: `border-transparent bg-muted text-muted-foreground`,
      },
    },
    defaultVariants: {
      variant: `default`,
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

const Badge = ({ className, variant, ...props }: BadgeProps) => {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
