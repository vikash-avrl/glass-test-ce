# How to Use Glass

## Prerequisites

- Open Glass on a valid webpage.
- Make sure you are signed in.
- If no account is selected, Glass redirects you to:
  [https://glass.1avrl.com/render_page_to_user](https://glass.1avrl.com/render_page_to_user)

On that page, after login, you can see all accounts you have access to and select one. After selecting the account, open the Glass extension again by clicking the popup icon.

## Open Glass

1. Open any webpage.
2. Click the Glass popup icon.
3. If account configuration is available, the Glass panel opens.
4. If account configuration is missing, you are redirected to the account selection page.

## Select an Account

If account selection is required:

1. Go to [https://glass.1avrl.com/render_page_to_user](https://glass.1avrl.com/render_page_to_user).
2. Sign in if needed.
3. Select one of the accounts available to you.
4. Return to the original page.
5. Open Glass again from the popup icon.

## Fill Shipment Details

Glass supports two common input methods.

### Option 1: Copy from the webpage

If shipment details are already visible on the webpage:

1. Select the value on the page.
2. Click the matching input field inside Glass.
3. The selected value is copied into the Glass field.

### Option 2: Paste manually

If the values are coming from files, emails, other applications, or another browser tab:

1. Copy the value.
2. Paste it into the matching field in Glass.

## Required Fields

Fill the required shipment fields for the lane and load details. Depending on account configuration, this can include items such as:

- origin
- destination
- ZIP or location details
- shipper code
- pickup date
- equipment
- weight
- additional account-specific fields

## Fetch Rate

Once all required fields are filled:

1. Click **Fetch Rate**.
2. Glass sends the rate request.
3. A loader is shown while required API work completes.

## What You Will See After Fetch

### If the request succeeds

You will see:

- the fetched AVRL Glass rate
- DAT-based benchmark information
- base, fuel, margin, and premium information
- a small graph inside the Glass panel

### If the request fails

You will see an error message

## Use the Small Graph

After a successful fetch, the small graph shows the rate composition and benchmark context for the lane.

You can use it to quickly inspect:

- base rate
- premium augments
- bid submission
- DAT low / DAT rate / DAT high

## Open the Bigger Graph

Click the zoom icon on the small graph to open the larger graph view.

The larger graph gives more detail, including:

- expanded rate visualization
- WinCache data if available for that lane
- lane information
- DAT benchmark markers
- bid submission marker

## Use the Bigger Graph

In the bigger graph you can:

- inspect WinCache historical density if present
- switch between **All-In** and **LineHaul**
- hover over markers and historical bars to see more detail
- filter WinCache historical data by week window
- click the displayed Glass rate to copy it

## Copy the Rate

If you need to use the rate elsewhere:

1. Click the displayed Glass rate.
2. It is copied to the clipboard.
3. Paste it wherever required.

## Notes

- If WinCache data is available for the lane, it appears in the bigger graph.
- If WinCache data is not available, the bigger graph still renders using AVRL and DAT information.
- If the extension context becomes invalid, reload the page and open Glass again.
