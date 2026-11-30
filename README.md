# SALT Log dashboard — setup (about 10 minutes)

The dashboard is a small Google Apps Script project. It **reads** the SALT Completion Log and shows it as a live dashboard (desktop and phone). It never writes to the log, so it can't break the route app. It never reads the **Info** tab (PINs and phone numbers).

**Who can open it:** only people the SALT Completion Log is shared with. Each person opens the link with their own Google account.

## 1. Create the project

1. Go to **script.google.com** while signed in as the account that owns the sheet. Click **New project**.
   - Use a *new, separate* project. Don't add this to any script already attached to the sheet. That keeps it completely apart from whatever writes the log.
2. Rename the project (top left) to **SALT Log dashboard**.
3. In `Code.gs`, delete what's there and paste in all of **Code.gs** from this folder.
4. Click **+** next to *Files* → **HTML**, name it exactly `Dashboard` (Apps Script adds `.html`). Delete what's there and paste in all of **Dashboard.html**.
5. Click **Save** (disk icon).

## 2. Test it once

1. In the function dropdown at the top, pick **testFeed** and click **Run**.
2. Google asks you to authorize the project the first time. Review the permissions: it asks to see your spreadsheets and to use Google Maps for address lookups. Approve them.
3. Open **Execution log**. You should see a line like `Day: 2026-11-29 (Sun) · entries: 31 · runs: …`, followed by the first entry.

## 3. Publish it as a web app

1. Click **Deploy** → **New deployment** → gear icon → **Web app**.
2. Set:
   - **Description:** SALT Log dashboard
   - **Execute as:** *User accessing the web app*
   - **Who has access:** *Anyone with a Google account*
3. Click **Deploy** and copy the **Web app URL**. That's the dashboard link.

With *User accessing the web app*, each viewer only sees data if the sheet is shared with them. To give someone access, share the SALT Completion Log with them (Viewer is enough). To take it away, unshare the sheet.

The first time each person opens the link, Google asks them to approve the project, the same way you did in step 2.

## 4. Updating later

Paste the new code, then go to **Deploy → Manage deployments → pencil icon → Version: New version → Deploy**. The link stays the same.

## How it works

- **Day picker:** opens on today's tab, or the newest tab if today has none. Today's view refreshes every 60 seconds.
- **Property locations:** looked up from each address with Google Maps the first time it's seen, then saved in the project's Script Properties. They're never written to the sheet.
- **GPS limit:** each viewer sets their own; it's saved in their browser.
- **Photos:** shown when the Photo column holds image links or Google Drive links. Drive photos must be shared with the viewer.

## Optional: hosting the page somewhere else

`?key=` returns the raw data as JSON for a page hosted elsewhere, such as the GitHub site. Set `ACCESS_KEY` in Code.gs and the same `API_URL` / `ACCESS_KEY` at the top of the page.

Only do this if the page is private: anyone who can open the page can read the key in its code and then read the log. Your GitHub Pages site is public, so this isn't recommended there.
