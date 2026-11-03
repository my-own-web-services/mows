import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

// Two visual styles for the tab strip. `default` is the original pill/segmented
// look (a `bg-muted` container with a raised active pill) and stays byte-for-byte
// unchanged so existing consumers do not shift. `flat` is the quiet text-only
// look: a transparent list (no container box, no background, no rounding) whose
// triggers are flat text labels — muted when inactive, brighter on hover, and
// simply `text-foreground` when active. There is deliberately NO active accent
// bar / coloured underline and NO per-list separator: the only differentiator is
// text brightness, and any hairline (e.g. a header separator that should run
// continuously across neighbouring columns) is owned by the surrounding layout,
// not the list. This keeps the variant reusable and lets a consumer draw one
// truly continuous separator. The variant is shared between `TabsList` and
// `TabsTrigger` via React context so a single `variant` on the list styles every
// trigger.
type TabsVariant = `default` | `flat`;
const TabsVariantContext = React.createContext<TabsVariant>(`default`);

const tabsListVariants = cva(`items-center text-muted-foreground`, {
    variants: {
        variant: {
            default: `inline-flex h-9 justify-center rounded-lg bg-muted p-1`,
            // Transparent strip: no bg box, no rounding, no border. Any separator
            // is the surrounding layout's responsibility (see comment above).
            flat: `inline-flex h-9 justify-center`,
        },
    },
    defaultVariants: {
        variant: `default`,
    },
});

const tabsTriggerVariants = cva(
    `inline-flex cursor-pointer items-center justify-center gap-1 text-sm font-medium whitespace-nowrap ring-offset-background transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
    {
        variants: {
            variant: {
                default: `rounded-md px-3 py-1 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow`,
                // Quiet flat label: muted when inactive, brighter on hover, plain
                // `text-foreground` when active. No box, no shadow, no coloured
                // underline — brightness alone marks the active tab.
                flat: `rounded-none px-3 py-1 text-muted-foreground hover:text-foreground/80 data-[state=active]:text-foreground`,
            },
        },
        defaultVariants: {
            variant: `default`,
        },
    }
);

const TabsList = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.List>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> &
        VariantProps<typeof tabsListVariants>
>(({ className, variant, ...props }, ref) => {
    const resolved = variant ?? `default`;
    return (
        <TabsVariantContext.Provider value={resolved}>
            <TabsPrimitive.List
                ref={ref}
                className={cn(tabsListVariants({ variant: resolved }), className)}
                {...props}
            />
        </TabsVariantContext.Provider>
    );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Trigger>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> &
        VariantProps<typeof tabsTriggerVariants>
>(({ className, variant, ...props }, ref) => {
    // A trigger inherits the list's variant by default so callers only set it
    // once (on `TabsList`); an explicit `variant` on the trigger still wins.
    const listVariant = React.useContext(TabsVariantContext);
    return (
        <TabsPrimitive.Trigger
            ref={ref}
            className={cn(tabsTriggerVariants({ variant: variant ?? listVariant }), className)}
            {...props}
        />
    );
});
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
    React.ElementRef<typeof TabsPrimitive.Content>,
    React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
    <TabsPrimitive.Content
        ref={ref}
        className={cn(
            `mt-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none`,
            className
        )}
        {...props}
    />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants, tabsTriggerVariants };
