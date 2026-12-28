# Google ads on the blog

Decided 2026-12-28: ads on `/blog` pages only. Never on listings, booking, payment, sign-in or console pages.

## Turn on

1. Release the code. `kadao.app/ads.txt` and the `google-adsense-account` tag show Google that the site is ours; no ad code runs yet.
2. AdSense > Sites: add `kadao.app`, verify with **Meta tag** (or **Ads.txt snippet**), then **Request review**. It can take days or weeks.
3. When the site says **Ready**: AdSense > Ads > edit `kadao.app`: turn **Auto ads** on, and turn **vignette ads** (full screen) and **anchor ads** off.
4. AdSense > Brand safety > Blocking controls: block competitors such as `agoda.com`, `booking.com`, `airbnb.com`, `klook.com`.
5. AdSense > Privacy & messaging: publish Google's message for Europe, the UK and Switzerland. Google requires its own there.
6. Set `NEXT_PUBLIC_BLOG_ADS = "true"` in `apps/web/netlify.toml` and release.

Never click our own ads or ask others to: Google closes accounts for it.

## Turn off

Set the value back to `"false"` and release.
