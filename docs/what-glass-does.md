# What Glass Does

## Overview

Glass is a Chrome extension workflow for lane pricing. It collects shipment details, sends them to the pricing stack, receives rate results, and renders those results inside the extension UI and graph views.

At a high level, Glass does four things:

1. gathers shipment input
2. identifies the active account and session
3. fetches pricing and WinCache data
4. displays the results in panel and graph form

## Main User Outcome

Glass allows a user to:

- enter or copy shipment details
- fetch a rate for a lane
- see the resulting rate and rate composition
- compare the result against DAT benchmark values
- inspect historical WinCache data for the same lane when available
- switch the view between All-In and LineHaul

## Account and Session Logic

Glass depends on an active selected account and user session.

### Account selection

If no account is selected:

- the extension sends the user to
  [https://glass.1avrl.com/render_page_to_user](https://glass.1avrl.com/render_page_to_user)
- the user selects an account from the accounts available to them
- the selected account is stored locally

### Session usage

Glass also reads the active session key from extension storage. That session is reused for API calls that need authenticated access.

## Input Collection Logic

Glass supports multiple ways to populate the shipment form:

- manual typing
- paste from clipboard
- selecting data on the webpage and clicking the corresponding Glass input

The extension also supports account-specific field configuration, so different accounts can expose different visible, hidden, extra, or location-related fields.

## Main API Calls

## 1. AVRL pricing request

The main pricing request is sent from the template to:

- `https://glass.1avrl.com/avrls_forwarder`

This is triggered by the **Fetch Rate** action.

The request uses:

- shipment form data
- the active selected account
- the active user session key

The response can include:

- AVRL rate output
- base rate
- fuel rate
- total premium amount
- DAT benchmark data
- graph-related values
- `wincache_url` for the WinCache follow-up request

## 2. WinCache  request

If the pricing response contains `wincache_url`, Glass makes a second request for historical lane data.

That request:

- is built from a smaller derived request object
- uses origin and destination 3-digit ZIP data
- uses equipment type
- uses the active user session key
- goes through the extension bridge for consistency

If WinCache is missing, fails, or is not returned, the graph still renders using the pricing response alone.

## Why Both Calls Exist

The pricing response provides the current pricing output and benchmark context.

The WinCache response adds historical submitted-rate data for the lane, which is used only when available.

So the system separates:

- current rate evaluation
- historical lane contribution / submission context

## Display Logic

## Small graph

After a successful fetch, Glass shows a compact graph inside the panel. This graph summarizes:

- AVRL Glass rate
- base rate
- premium augments
- bid submission
- DAT low / DAT rate / DAT high

The small graph is intended for immediate review without leaving the panel.

## Bigger graph

The larger graph is opened through the zoom icon.

The larger graph adds:

- expanded marker layout
- WinCache historical density layer
- lane information
- rate mode toggle
- richer tooltip behavior

## All-In and LineHaul logic

Glass supports switching between **All-In** and **LineHaul** in the larger graph.

The transformation logic is:

- if the original rate is All-In and the user switches to LineHaul, fuel is subtracted
- if the original rate is LineHaul and the user switches to All-In, fuel is added

This rerenders the graph using the adjusted values.

## WinCache logic

WinCache data is prepared from historical lane records.

Each record can include data such as:

- system name
- pickup date
- stops information
- all-in broker amount
- linehaul broker amount
- FSC broker amount
- shipper-side amounts when present

### Week grouping

WinCache week grouping is currently derived in the template from `pickup_date`.

The code:

- computes the current calendar week start
- computes the pickup-date week start
- calculates how many weeks back the pickup falls
- assigns a week bucket

### WinCache graph rendering

In the guest-page graph, WinCache is rendered as a historical density layer rather than individual circles.

Current design:

- thin vertical bars
- fixed color and opacity by config
- bar width defined in dollars, then converted to pixels
- overlap allowed to show density
- optional keyboard selection behavior

### WinCache filter logic

The filter buttons are cumulative:

- `1` means records from week `1`
- `2` means records from weeks `1..2`
- `3` means records from weeks `1..3`
- ...
- `7` means records from weeks `1..7`
- `All` means all returned historical records

## Tooltip logic

Glass displays different tooltip types depending on what is being hovered or selected.

Examples:

- DAT markers
- bid submission marker
- WinCache historical entry
- premium augment segment
- base-rate transformation segment

WinCache tooltips are richer and can include:

- origin
- destination
- pickup date
- broker cost all-in
- linehaul
- FSC

## Error handling

If the pricing request or the follow-up historical request fails, Glass surfaces the result in the UI rather than silently failing.


The current behavior is designed so the loader stays visible until the required API work is complete, failed, or intentionally skipped.

## Data Flow Summary

1. User opens Glass on a valid webpage.
2. Glass checks account and session state.
3. User fills shipment details.
4. User clicks **Fetch Rate**.
5. Glass sends pricing request to `avrls_forwarder`.
6. Glass receives pricing output and graph inputs.
7. If `wincache_url` exists, Glass sends the historical request.
8. Glass prepares display data and graph state.
9. Glass renders the panel, small graph, and optional bigger graph.

## Why This Structure Exists

This design keeps pricing, account selection, historical context, and graph rendering loosely separated.

That separation allows:

- account-aware configuration
- authenticated requests through the extension
- fallback rendering when WinCache is absent
- graph behavior changes without rewriting the pricing flow
- historical data controls that can evolve independently from rate fetch logic
