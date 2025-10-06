# How to Test the Shopify Admin + App Scraper

## Setup

1. **Load the extension**:
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode" (toggle in top right)
   - Click "Load unpacked" and select this directory
   - The extension should appear in your extensions list

2. **Verify installation**:
   - Look for "Shopify Admin + App Scraper" in your extensions
   - The extension icon should appear in your browser toolbar

## Testing Steps

### 1. Test on Shopify Admin Page

1. **Navigate to a Shopify admin page**:
   - Go to `https://admin.shopify.com/`
   - Log in to your Shopify store
   - Navigate to Apps → Evey Event Management → Settings → Email

2. **Open the extension popup**:
   - Click the extension icon in your browser toolbar
   - You should see the "Evey SMTP Slash Builder" popup

3. **Test the scraper**:
   - Click the "Test Scraper" button
   - Check the browser console (F12 → Console) for logs like:
     ```
     [SCRAPER] origin=https://admin.shopify.com frameId=main
     [SCRAPER] Running in Shopify Admin origin
     [SCRAPER] admin data {navItems: [...], appFrameSrc: "..."}
     [BACKGROUND] Received scrape result from frame 0 in tab 123: {...}
     ```

4. **Test scraping settings**:
   - Click "Scrape Settings" button
   - The popup should populate with any detected SMTP settings
   - Check console for detailed logs

### 2. Test on Embedded App Page

1. **Navigate to the embedded app**:
   - If the Shopify admin page has an embedded app iframe, it should load automatically
   - The content script will run in both the admin page and the iframe

2. **Check for dual origin scraping**:
   - Open browser console (F12 → Console)
   - Look for logs from both origins:
     ```
     [SCRAPER] origin=https://admin.shopify.com frameId=main
     [SCRAPER] origin=https://eveyapp.eveyevents.com frameId=0
     [SCRAPER] Running in Evey app origin
     [SCRAPER] app data {pageHeading: "...", senderEmail: "...", ...}
     ```

3. **Test merged results**:
   - Click "Test Scraper" in the popup
   - You should see results from both the admin page and the embedded app
   - Results should include data from both origins

## Success Criteria

### ✅ Manifest Validation
- Extension loads without errors
- Host permissions include both `https://admin.shopify.com/*` and your app domains
- Content scripts are configured with `all_frames: true`

### ✅ Content Script Validation
- Script runs in both admin and app origins
- Logs show `[SCRAPER] origin=<origin> frameId=<frameId>` for each frame
- Scrapes different data based on origin:
  - **Admin origin**: Navigation items, app iframe source
  - **App origin**: Form fields, SMTP settings, page heading

### ✅ Background Script Validation
- Collects results from all frames via `chrome.runtime.sendMessage`
- Stores results keyed by tab ID in `chrome.storage.session`
- Provides merged results via `getScrapeResults` message

### ✅ Popup Integration
- "Test Scraper" button shows merged results from all frames
- "Scrape Settings" button populates form with detected data
- Console shows detailed logging for debugging

## Troubleshooting

### No logs appearing
- Check that the page URL matches the manifest permissions
- Verify the extension is loaded and enabled
- Check browser console for any JavaScript errors

### No data scraped
- Ensure you're on a page with the expected form elements
- Check that the content script is running (look for `[SCRAPER]` logs)
- Try refreshing the page and testing again

### Extension not loading
- Check `chrome://extensions/` for any error messages
- Verify all files are present in the extension directory
- Check that `manifest.json` is valid JSON

## Expected Console Output

When working correctly, you should see logs like:

```
[SCRAPER] origin=https://admin.shopify.com frameId=main
[SCRAPER] Running in Shopify Admin origin
[SCRAPER] admin data {navItems: ["Dashboard", "Orders", ...], appFrameSrc: "https://eveyapp.eveyevents.com/..."}
[SCRAPER] Sent scrape result to background

[SCRAPER] origin=https://eveyapp.eveyevents.com frameId=0
[SCRAPER] Running in Evey app origin
[SCRAPER] app data {pageHeading: "Email Settings", senderEmail: "test@example.com", ...}
[SCRAPER] Sent scrape result to background

[BACKGROUND] Received scrape result from frame 0 in tab 123: {...}
[BACKGROUND] Stored result. Total results for tab 123: 1
[BACKGROUND] Received scrape result from frame 0 in tab 123: {...}
[BACKGROUND] Stored result. Total results for tab 123: 2
```

This indicates the extension is successfully:
- Running in both origins
- Scraping appropriate data from each
- Sending results to the background script
- Storing and merging results properly
