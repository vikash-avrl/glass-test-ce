# Graph Logic Reference

## Overview

This document explains two graph behaviors used by Glass:

1. how x-axis ticks are chosen
2. how WinCache historical bar width is calculated

These rules are used to keep the graph readable while keeping the graph geometry tied to the actual value range.

## Tick Selection Logic

The graph does not use a fixed tick size.

Instead, it chooses ticks dynamically based on:

- the value range being displayed
- the available graph width
- the visual size of formatted labels

## Main functions

- `getAdaptiveAxisScale(...)`
- `getNiceAxisStep(...)`
- `getAxisStepCandidates(...)`
- `estimateAxisLabelFootprintPx(...)`

## How tick selection works

### 1. Collect graph values

The graph first collects all relevant values that may affect the visible range, such as:

- DAT low
- DAT rate
- DAT high
- base rate
- AVRL rate / bid submission
- WinCache values

### 2. Find raw min and max

From those values, the graph determines:

- raw minimum value
- raw maximum value

### 3. Add padding

The graph adds left and right padding using a configured `padRatio`, so markers and bars do not sit directly on the graph edge.

### 4. Build candidate tick steps

The graph tries clean dollar intervals, for example:

- 25
- 50
- 100
- 250
- 500
- 1000
- 2000

### 5. Test each candidate

For each candidate step, the graph:

- snaps the axis start and end to that step
- calculates how many labels will appear
- estimates whether the labels will fit visually

### 6. Pick the smallest step that fits

The selected tick interval is the smallest clean step whose labels do not visually jam.

This means:

- if `250` fits, it uses `250`
- if `250` is too crowded, it moves to `500`
- if `500` is still too crowded, it moves to `1000`

## What “fit” means

The fit check uses:

- graph width
- label font size
- dollar formatting such as `$5,000`
- label rotation
- additional spacing between labels

So tick selection depends on both:

- numeric spread
- available screen space

## Short summary

The graph tests clean dollar intervals and selects the smallest interval whose labels fit in the available width without overlapping.

---

## WinCache Bar Width Logic

WinCache historical markers in the guest graph are rendered as thin vertical bars.

Their width is defined in **dollar space first**, then converted into pixels.

This keeps the width tied to the graph scale instead of using arbitrary CSS width.

## Main functions

- `getResolvedWincacheDollarWidth(...)`
- `getWincacheBarConfig(...)`
- `renderWincacheMarkers(...)`

## Two modes of width calculation

### 1. Explicit width override

If a value is passed from the template:

```js
graphData.wincacheBarConfig = {
  dollarWidth: 50
};
```

then Glass uses that value directly as the WinCache business width.

That means each historical bar is treated as a `50-dollar` wide band on the x-axis.

### 2. Automatic width mode

If no explicit `dollarWidth` is passed, Glass derives a default width from the current major tick step.

Current default rule:

```js
axisStep * 0.18
```

with bounds applied in code.

This means WinCache bar width scales naturally with the graph’s x-axis spacing.

## Dollar width to pixel width conversion

Once a dollar width is known, Glass converts it into pixels using:

```js
pixelWidth = (resolvedDollarWidth / range) * graphWidth
```

Where:

- `resolvedDollarWidth` = the width in dollars
- `range` = axis max minus axis min
- `graphWidth` = available rendered graph width

## Example

If:

- graph range = `1000`
- graph width = `800px`
- WinCache dollar width = `50`

then:

```js
(50 / 1000) * 800 = 40px
```

So the WinCache bar will render at about `40px` width.

## Why this approach is used

This approach makes the historical bar width:

- consistent with the graph scale
- easier to reason about in business terms
- tunable from the template

Instead of saying:

- “make it 8px wide”

you can say:

- “represent a 50-dollar neighborhood”

## Configurable options

WinCache bar behavior can be controlled through:

```js
graphData.wincacheBarConfig = {
  dollarWidth: 50,
  color: 'rgba(34, 94, 45, 0.20)',
  height: 196,
  enableKeyboardNudge: true,
  selectedColor: 'rgb(30, 85, 45)'
};
```

## Important behavior note

If `dollarWidth` is explicitly passed, Glass now respects it directly.

If it is not passed, Glass falls back to the automatic width rule based on the axis step.

## Short summary

WinCache bar width is defined in dollars first. If no override is provided, the width is derived from the graph tick step. That dollar width is then converted to pixels using the current graph range and width.

---

## WinCache Week Bucket Logic

WinCache week grouping is currently derived from `pickup_date`.

## Where it is calculated

The week bucket is prepared in the template before WinCache records are passed into the graph layer.

The logic uses `pickup_date` and compares it with the current calendar week.

## How the week bucket is calculated

### 1. Parse the pickup date

Each WinCache record contains a `pickup_date`.

That date is parsed into a JavaScript date object.

### 2. Find the start of the current week

The code normalizes the current date to the start of the current calendar week.

Current implementation uses a Monday-based week start.

### 3. Find the start of the pickup week

The pickup date is also normalized to the Monday of its week.

### 4. Compute week difference

The code subtracts:

- pickup week start
from
- current week start

This gives the difference in milliseconds.

### 5. Convert to week bucket

The logic converts the difference into week units:

```js
weekBucket = Math.floor(diffMs / (7 * 86400000)) + 1;
```

So:

- current week becomes bucket `1`
- one week back becomes bucket `2`
- two weeks back becomes bucket `3`
- and so on

### 6. Clamp the bucket

If the computed bucket is:

- less than `1`, it is ignored
- greater than `8`, it is clamped to `8`

That means the current implementation keeps WinCache week buckets in the range:

- `1` to `8`

## Meaning of the bucket

Current meaning:

- `1` = current calendar week
- `2` = one week back
- `3` = two weeks back
- ...
- `7` = six weeks back
- `8` = seven or more weeks back within the clamped window

## Filter behavior in the guest graph

The guest graph uses exact bucket filtering with multi-select controls.

That means:

- selecting `Week 1` shows only bucket `1`
- selecting `Week 2` shows only bucket `2`
- selecting `Week 1` and `Week 2` shows buckets `1` and `2`
- selecting `All` shows all buckets available in the graph controls

The default guest graph selection is:

- `Week 1`
- `Week 2`
- `Week 3`
- `Week 4`

Users can select or deselect individual week buckets without forcing a cumulative range.

## Why this matters

This distinction is important because:

- exact bucket filtering makes `Week 7` mean only that calendar-week bucket
- multi-select lets users compare arbitrary buckets without forcing `Week 1..Week 7`

The current guest graph filter uses exact multi-select matching.

## Short summary

WinCache week buckets are derived from `pickup_date` by comparing the pickup week start with the current week start. The guest graph then applies cumulative filtering, so selecting a week value shows all data from the current week back through that selected week window.
