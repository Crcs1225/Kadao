# Public site launch and search checklist

- [ ] Confirm `https://kadao.app` points to the production web deployment. This is the default production origin; set `NEXT_PUBLIC_SITE_URL` only if the canonical origin changes. Do not use a localhost address for production.
- [ ] Open `/robots.txt` and `/sitemap.xml` on the deployed site, verify the origin and public routes, and submit the sitemap in Google Search Console. Search indexing and AI discovery are not guaranteed.
- [ ] Add publicly crawlable, server-rendered listing content, individual metadata, canonical URLs and a dynamic sitemap for approved resorts, restaurants and guides. The current individual pages load listing content in the browser and are not included in the sitemap.
- [ ] Verify the legal entity, privacy contact, data retention, payment-provider statements, cookie and third-party services, terms, refunds and consent practices with the operator and qualified Philippine counsel before public launch. Existing legal pages are drafts, not evidence of compliance.
- [ ] Confirm that payment, maps, hosting, authentication and any future analytics providers match the public privacy and cookie notices. Obtain any required consent before enabling optional tracking.
- [ ] Verify production HTTPS, Search Console ownership, public HTTP responses, mobile layout and social previews after deployment.
