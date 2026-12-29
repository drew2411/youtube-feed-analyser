# Tubeceipt

Turn your YouTube taste into a shareable, receipt-style image (like Receiptify, but for YouTube).

Everything runs **in the browser**. Your data never leaves your device.

## Two ways to use it

1. **Quick mode (instant):** sign in with Google (`youtube.readonly`) to generate a receipt from your **liked videos & subscriptions**, including categories and runtime. Access is revoked right after fetching.
2. **Full history mode:** upload `watch-history.json` (or `.html`) from Google Takeout for your complete watch history, rewatches, streaks, and viewing hours.

## Run it locally

For Quick mode (Google sign-in requires `http://localhost`, not `file://`):

```sh
node scripts/serve.js
```

Then open `http://localhost:8080`.

If you only want the Takeout upload or **Try with sample data**, you can also just double-click `index.html`.

## Quick mode setup (Google OAuth)

Google sign-in needs an OAuth 2.0 Client ID from Google Cloud (free):

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Open **APIs & Services → Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Open **Google Auth Platform → Audience** (or **OAuth consent screen**):
   - Choose **External**.
   - Add the scope `https://www.googleapis.com/auth/youtube.readonly`.
   - Under **Test users**, add your own Google email (while in Testing mode, up to 100 test users can sign in without Google app verification).
4. Open **Clients → Create client → Web application**:
   - Under **Authorized JavaScript origins**, add `http://localhost:8080` (and your production domain later).
   - Leave Authorized redirect URIs empty (Google Identity Services uses a popup token flow).
5. Copy the **Client ID** and paste it into `config.js`:

```js
globalThis.TUBECEIPT_CONFIG = {
  googleClientId: 'YOUR_CLIENT_ID.apps.googleusercontent.com',
};
```

> **Note on going public:** Before strangers can sign in, Google requires OAuth verification for the `youtube.readonly` scope. Also, the default YouTube Data API quota is 10,000 units/day (~60 units per Quick mode user).

## Getting your full watch history (Google Takeout)

YouTube's API doesn't expose watch history, so full history comes from Takeout. Selecting **only history** makes the export arrive in minutes instead of days:

1. Go to https://takeout.google.com and click **Deselect all**.
2. Tick **YouTube and YouTube Music**.
3. Click **All YouTube data included** → **Deselect all** → tick only **history**.
4. Click **Multiple formats** and set History to **JSON** (HTML also works).
5. Upload `Takeout/YouTube and YouTube Music/history/watch-history.json`.

## Project layout

| File | Purpose |
| --- | --- |
| `config.js` | Google OAuth Client ID for Quick mode |
| `js/quick.js` | Google sign-in flow + liked videos / subscriptions fetch |
| `js/parser.js` | Parses Takeout JSON/HTML into `{videoId, title, channel, time}` entries |
| `js/stats.js` | Range filtering, aggregation, and personality rules |
| `js/enrich.js` | YouTube Data API v3 helpers (durations and categories) |
| `js/receipt.js` | Draws the receipt on a canvas (shown on screen and exported as PNG) |
| `js/sample.js` | Generates fake Takeout data |
| `js/app.js` | UI wiring |

## Scripts

```sh
node scripts/serve.js        # local server on http://localhost:8080
node scripts/test.js         # parser and stats tests
node scripts/make-sample.js  # writes sample/watch-history.json for upload testing
```

## Deploy

It's a static site — drop the folder onto GitHub Pages, Netlify, or Vercel, and add your live URL to **Authorized JavaScript origins** in Google Cloud Console.
