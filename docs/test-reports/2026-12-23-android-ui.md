# Android and web interface test, 23 December 2026

Tested Kadao Test build 20 on a vivo 1919 (Android 12, 360 dp wide, 1.12 font scale) with gestures and with the Back, Home and Recents buttons, and kadao.vercel.app at 360 px. Staging demo accounts and simulated payments only.

## Journeys that passed

- Food: ₱230 paid on the phone, accepted on the website, tracked live, cancelled by the restaurant and refunded.
- Private ride: a failed payment charged nothing, the second try paid ₱332, a driver accepted and the phone showed it.
- Guide: requested on the phone, accepted on the website, ₱20 fee paid, cancelled.
- Stay: requested and confirmed on the website, ₱460 paid on the phone, refund requested.
- Restaurant event: requested on the phone, accepted with a ₱500 deposit, paid, cancelled by the restaurant and refunded.
- Live ride: arrival told the passenger; a wrong QR, an end without a scan and a cash claim on a prepaid ride were refused; the right QR started and ended it.
- Every tourist, driver, guide, resort and restaurant screen opened without an error. Admin was not tested on the phone (no staff password).

## Findings and changes

| Finding | Change |
| --- | --- |
| The dispatcher board called prepaid rides cash and made the dispatcher confirm cash the driver never received. | It uses the server's `cashDue`; a prepaid ride says there is no cash to collect. |
| The website told guests to pay the property directly. | It says what is paid online and what at check-in. |
| Notices said the booking fee is paid when the whole ride was. | "Your ride is paid." |
| A guide tour said Confirmed while Kadao's fee was unpaid. | "Fee to pay", on the phone and the website. |
| The restaurant's order total on the phone included Kadao's fee. | "For you", the same amount as on the website. |
| "Order placed!" stayed after the restaurant accepted. | It shows only until the restaurant answers. |
| Drivers, guides and admins signed out with one tap. | They are asked first, as tourists are. |
| Scrolled text showed through the page headers. | The headers are solid. |
| Buttons touched the phone's own buttons, on a gray sheet. | A gap, and no gray sheet with dark icons. |
| Prices left their card; dish names, greetings, guest names and search hints were cut; filters filled several rows. | Shared rows that fit, filters on one sliding line. |
| Loose text and menus without a card; one flat pink background; almost no lavender. | Cards, and lavender boxes and icons: services on Home, card headings, notes, neutral menu rows, back buttons and empty lists. The background stays plain cream. |
| Inputs, search bars and notes used the phone's own font. | Plus Jakarta Sans everywhere. |
| After the driver arrived, the ride still said "on the way" and "Driver not here by…". | It says the driver has arrived, on the phone and the website. |
| An empty band above the title on work screens; the menu list was cut off above Add dish; wallet lines and menu names took two rows. | A shorter bar, a floating button, shorter words. |
| Driver, guide and admin accounts kept the old blue and purple wave and long lists of links. | The same profile card and menus as the traveller's Profile, with rating and earnings. |
| The sign-in and interests pages had a colored glow. | The plain page color. |
| Build 22 on the phone: the open tab turned square with the phone's buttons shown, the last line of Sign in sat under those buttons, the "No connection" bar covered titles and back buttons, and disabled buttons could not be read. | Fixed; the bar has its own row. |
| Build 24 on the phone: disabled buttons were still too pale (the base button faded them a second time), and the cart's order methods took two rows. | Faded once; one row. |

Build 22 also passed: every role's pages with the phone's buttons, and logging out with Wi-Fi off.

Checked on the phone in builds 24 and 25: the open tab and the date keep their round shape when opened again, the cart floats only when it holds a dish, the "No connection" bar has its own row, and disabled buttons can be read.
