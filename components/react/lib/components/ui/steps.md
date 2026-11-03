# Steps

Stepper indicator that shows progress through a sequence of steps.

shadcn/ui does not ship a stepper primitive, so this is a custom primitive
that follows the same conventions (Radix-style composition, semantic Tailwind
tokens, `data-status` attribute for state styling).

## Composition

```tsx
<Steps
    current={number}
    orientation="horizontal" | "vertical"
    mode="progress" | "selection"
    endAlignment="side" | "center"
>
    <Step title description? status? loading? />
    ...
</Steps>
```

`<Step>` must be a direct child of `<Steps>` — it reads `orientation`,
`current`, `mode`, and its own `index` from context. Rendering `<Step>`
outside `<Steps>` throws.

## Modes

`mode` controls the semantics of `current`. Default is `"progress"`.

### `progress` (default)

`current` is interpreted as how far the user has advanced. Earlier indices
render `completed` (check icon, primary fill, primary connector), the equal
index renders `current`, later indices are `upcoming`. Use for wizards or
checkout flows.

### `selection`

`current` is interpreted as which step is active. There is no notion of
completion — every step shows its number (no check icons), the active step's
circle is filled with the primary color, and all others are neutral.
Connectors stay muted. Use when the stepper is a step picker, not a progress
bar.

```tsx
<Steps current={selected} mode="selection">
    <Step title="Account" onClick={() => setSelected(0)} />
    <Step title="Profile" onClick={() => setSelected(1)} />
    <Step title="Done" onClick={() => setSelected(2)} />
</Steps>
```

A `<Step>` with an `onClick` renders its indicator and label inside a real
`<button type="button">`, so each clickable step is focusable and
keyboard-operable (Enter / Space) with a visible focus-visible ring — you get
this for free, no `role`/`tabIndex`/key-handler wiring on your side. The click
bubbles from the button to the `<li>`, so your `onClick` still fires.

## Status resolution

For each `<Step>`, the status is derived from its index relative to `current`:

| mode          | condition           | status      | visual                                  |
| ------------- | ------------------- | ----------- | --------------------------------------- |
| `progress`    | `index < current`   | `completed` | filled circle, check icon, primary line |
| `progress`    | `index === current` | `current`   | outlined circle, primary border         |
| `progress`    | `index > current`   | `upcoming`  | outlined circle, muted text             |
| `selection`   | `index === current` | `current`   | filled circle with number, primary fill |
| `selection`   | otherwise           | `upcoming`  | outlined circle with number, muted text |

Pass `status` on `<Step>` to override the derived value (e.g. to force an
`error`-like presentation by setting `current` on a step that index-wise is
`upcoming`).

### Connector coloring

In `progress` mode a connector is painted with the primary color only when
**both** steps it joins are completed (a fully-traversed segment). This keeps
every line a single color end-to-end:

- The line between two completed steps is fully primary.
- The line leading into the current step, and the current step's marker
  itself, are muted — the primary run ends cleanly at the last completed
  step, so the active marker never sits on a half-primary / half-muted line.
- In `selection` mode connectors are always muted (there is no progress run).

The transition from primary to muted therefore happens at the last *completed*
marker, never at the current/active one.

The current step gets `aria-current="step"`. Orientation is exposed only as a
`data-orientation` styling hook on the `<ol>` — never as `aria-orientation`,
which is not a valid attribute for the implicit `list` role and would fail the
accessibility gate.

## Orientation

- `horizontal` (default): steps are flex columns; the connector is a
  horizontal line between adjacent indicators, with label below.
- `vertical`: steps stack; the connector is a vertical line under each
  indicator, with label to the right. Add `pb-*` per-step via `className` if
  you need more breathing room between labels.

## Loading state (`loading` on `<Step>`)

Each step can render a loading ring around its indicator:

- `loading={true}` — indeterminate spinner (continuous rotation). Use while
  the step is waiting for an external result with no progress to report.
- `loading={n}` where `n` is `0..100` — determinate progress ring. Values are
  clamped to the valid range.
- `loading={false}` or omitted — no ring.

The loading state is exposed to screen readers via `role="progressbar"` on the
visible indicator wrapper (the spinning SVG itself stays `aria-hidden`, so its
semantics would never be announced). The determinate variant adds
`aria-valuenow` / `aria-valuemin` / `aria-valuemax`. Pass `loadingLabel` (e.g. a
translated `"Loading"`) to set the announced accessible name; it defaults to
`"Loading"`.

```tsx
// Indeterminate
<Step title="Saving" loading />

// Determinate, driven by your own state
<Step title="Upload" description={`${progress}% uploaded`} loading={progress} />
```

The 28×28 indicator sits centered inside a 36×36 marker slot, and the ring
fills that slot. Because the slot reserves the ring's full footprint in
layout (rather than hugging the 28px indicator and letting the ring bleed
past it), an ancestor with `overflow: hidden` / `auto` — e.g. a horizontally
scrollable rail — cannot clip the ring's top or bottom. The primary-colored
ring stays outside the numeric badge / check icon, so the label underneath
remains readable.

## End alignment (`endAlignment`)

Horizontal-only. Controls how the first and last steps anchor along the row.

- `side` (default): the first step's indicator and label hug the left edge
  of the row, the last step's hug the right edge, middle steps stay centered.
  The first and last `<li>` get half the flex weight of middle steps so
  indicators remain evenly spaced across the full row.
- `center`: every step (including first and last) is centered within its
  equal-width column, so labels never overhang the row edges. Indicators
  are still evenly spaced.

```tsx
<Steps current={1} endAlignment="center">
    <Step title="Account" />
    <Step title="Profile" />
    <Step title="Review" />
    <Step title="Done" />
</Steps>
```

## Examples

### Horizontal

```tsx
<Steps current={1}>
    <Step title="Account" description="Sign up" />
    <Step title="Profile" description="Tell us about yourself" />
    <Step title="Done" />
</Steps>
```

### Vertical

```tsx
<Steps orientation="vertical" current={2}>
    <Step title="Pick a plan" />
    <Step title="Add payment" />
    <Step title="Confirm" />
</Steps>
```

### Controlled wizard

```tsx
const [step, setStep] = useState(0);
return (
    <>
        <Steps current={step}>
            <Step title="One" />
            <Step title="Two" />
            <Step title="Three" />
        </Steps>
        <Button onClick={() => setStep((s) => s + 1)}>Next</Button>
    </>
);
```

### Per-step status override

```tsx
<Steps current={1}>
    <Step title="Upload" />
    <Step title="Process" status="current" />
    <Step title="Publish" status="upcoming" />
</Steps>
```

## Notes

- `<Steps>` is purely an indicator — it does not render panel/content slots.
  Pair it with your own panel switching (state, router, `<Tabs>` content) for
  a full wizard.
- Indices on `<Step>` are injected by `<Steps>` via `React.cloneElement`. The
  `index` and `isLast` props are reserved — do not pass them manually.
- `<Step>` must be a **direct** child of `<Steps>`. Index/first/last injection
  only reaches direct `<Step>` elements; a `<Step>` nested inside a wrapper
  component would be misnumbered (index 0, connectors on both ends). `<Steps>`
  emits a `console.warn` in development when it receives a non-`<Step>` child so
  the contract fails loudly rather than silently.
- Demos: `src/examples/steps/StepsDocPage.tsx` — Horizontal / Vertical /
  Selection / Wizard / Icons / RTL / Disabled / StatusOverride examples
  registered via `src/examples/steps/index.ts` and mounted at
  `/Steps` in the docs harness.
