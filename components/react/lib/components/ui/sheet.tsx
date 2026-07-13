"use client"

import * as React from "react"
import * as SheetPrimitive from "@radix-ui/react-dialog"
import { cva, type VariantProps } from "class-variance-authority"
import { X } from "lucide-react"

import { MowsContext } from "@/lib/mowsContext/MowsContext"
import { cn } from "@/lib/utils"

const Sheet = ({ ...props }: React.ComponentPropsWithoutRef<typeof SheetPrimitive.Root>) => (
  <SheetPrimitive.Root data-slot={`sheet`} {...props} />
)

const SheetTrigger = ({
  ...props
}: React.ComponentPropsWithoutRef<typeof SheetPrimitive.Trigger>) => (
  <SheetPrimitive.Trigger data-slot={`sheet-trigger`} {...props} />
)

const SheetClose = ({
  ...props
}: React.ComponentPropsWithoutRef<typeof SheetPrimitive.Close>) => (
  <SheetPrimitive.Close data-slot={`sheet-close`} {...props} />
)

const SheetPortal = ({
  ...props
}: React.ComponentPropsWithoutRef<typeof SheetPrimitive.Portal>) => (
  <SheetPrimitive.Portal data-slot={`sheet-portal`} {...props} />
)

const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Overlay
    data-slot={`sheet-overlay`}
    className={cn(
      // Scrim opacity is aligned with DialogOverlay (`bg-black/50`) so opening
      // a Sheet dims the app by the same amount as opening a Dialog — the two
      // are sibling overlays and must not use different scrim generations.
      `fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0`,
      className
    )}
    {...props}
    ref={ref}
  />
))
SheetOverlay.displayName = SheetPrimitive.Overlay.displayName

const sheetVariants = cva(
  `fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out`,
  {
    variants: {
      side: {
        top: `inset-x-0 top-0 border-b data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top`,
        bottom:
          `inset-x-0 bottom-0 border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom`,
        left: `inset-y-0 left-0 h-full w-3/4 border-r data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm`,
        right:
          `inset-y-0 right-0 h-full w-3/4 border-l data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm`,
      },
    },
    defaultVariants: {
      side: `right`,
    },
  }
)

interface SheetContentProps
  extends React.ComponentPropsWithoutRef<typeof SheetPrimitive.Content>,
    VariantProps<typeof sheetVariants> {}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Content>,
  SheetContentProps
>(({ side = `right`, className, children, ...props }, ref) => {
  // Optional lib translation; provider-free fallback for unit tests.
  const mows = React.useContext(MowsContext)
  const closeLabel = mows?.t?.ui.close ?? `Close`
  return (
  <SheetPortal>
    <SheetOverlay />
    <SheetPrimitive.Content
      ref={ref}
      data-slot={`sheet-content`}
      className={cn(sheetVariants({ side }), className)}
      {...props}
    >
      {/* Close-button styling mirrors DialogContent's close button so the two
          sibling overlays present the same affordance (rounded-xs, ring-ring,
          `[&_svg]` sizing) instead of diverging shadcn generations. */}
      <SheetPrimitive.Close
        data-slot={`sheet-close`}
        className={`ring-offset-background focus:ring-ring data-[state=open]:bg-secondary absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`}
      >
        <X />
        <span className={`sr-only`}>{closeLabel}</span>
      </SheetPrimitive.Close>
      {children}
    </SheetPrimitive.Content>
  </SheetPortal>
  )
})
SheetContent.displayName = SheetPrimitive.Content.displayName

const SheetHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot={`sheet-header`}
    className={cn(
      `flex flex-col space-y-2 text-center sm:text-left`,
      className
    )}
    {...props}
  />
)
SheetHeader.displayName = `SheetHeader`

const SheetFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot={`sheet-footer`}
    className={cn(
      `flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2`,
      className
    )}
    {...props}
  />
)
SheetFooter.displayName = `SheetFooter`

const SheetTitle = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Title>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Title
    ref={ref}
    data-slot={`sheet-title`}
    className={cn(`text-lg font-semibold text-foreground`, className)}
    {...props}
  />
))
SheetTitle.displayName = SheetPrimitive.Title.displayName

const SheetDescription = React.forwardRef<
  React.ElementRef<typeof SheetPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof SheetPrimitive.Description>
>(({ className, ...props }, ref) => (
  <SheetPrimitive.Description
    ref={ref}
    data-slot={`sheet-description`}
    className={cn(`text-sm text-muted-foreground`, className)}
    {...props}
  />
))
SheetDescription.displayName = SheetPrimitive.Description.displayName

export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
