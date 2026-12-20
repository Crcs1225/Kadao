type EmailLink = { label: string; url: string };
export type EmailHero = { path: `/${string}`; alt: string };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

function webLink(link: EmailLink | undefined) {
  if (!link) return undefined;
  try {
    const url = new URL(link.url);
    if (url.protocol === "https:" || url.protocol === "http:") return link;
  } catch {
    return undefined;
  }
}

const AUTH_ACTIONS: Record<string, string> = {
  "/validate-email": "Verify email address",
  "/confirm-email-change": "Confirm email change",
  "/reset-password": "Reset password",
};

export function renderKadaoAuthEmail(siteUrl: string | undefined, subject: string, text: string) {
  const paragraphs = text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
  const site = siteUrl ? webLink({ label: "Kadao", url: siteUrl }) : undefined;
  if (site) {
    const origin = new URL(site.url).origin;
    for (const [index, paragraph] of paragraphs.entries()) {
      const link = webLink({ label: "", url: paragraph });
      if (!link || /\s/.test(paragraph)) continue;
      const url = new URL(link.url);
      const label = AUTH_ACTIONS[url.pathname];
      if (url.origin !== origin || !label || !url.searchParams.get("code")) continue;
      paragraphs.splice(index, 1);
      return renderKadaoEmail(siteUrl, subject, paragraphs, { label, url: link.url }).html;
    }
  }
  return renderKadaoEmail(siteUrl, subject, paragraphs).html;
}

/** Transactional mail layout using Kadao's app icon and the colors from packages/ui/tokens.ts. */
export function renderKadaoEmail(siteUrl: string | undefined, subject: string, paragraphs: readonly string[], action?: EmailLink, preferences?: EmailLink, hero?: EmailHero) {
  const configuredSite = webLink({ label: "Kadao", url: siteUrl ?? "" });
  const homepage = new URL("/", configuredSite?.url ?? "https://kadao.app").href;
  const logo = new URL("kadao-icon.png", homepage).href;
  const heroUrl = hero ? new URL(hero.path, homepage) : undefined;
  const button = webLink(action);
  const footerLink = webLink(preferences);
  const text = [
    ...paragraphs,
    ...[button, footerLink].flatMap((link) => link ? [`${link.label}: ${link.url}`] : []),
    "Kadao",
  ].join("\n\n");

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#FFF4F4;color:#111827;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#FFF4F4">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;border:1px solid #D9E6FA;border-radius:20px;background:#FFFFFF">
        <tr><td bgcolor="#FFFFFF" style="padding:20px 24px;border-bottom:1px solid #D9E6FA;border-radius:19px 19px 0 0">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr><td style="padding-right:10px"><img src="${escapeHtml(logo)}" alt="" width="40" height="40" style="display:block;border-radius:9px"></td>
              <td style="font-size:24px;font-weight:bold;color:#111827"><a href="${escapeHtml(homepage)}" style="color:#111827;text-decoration:none">Kadao</a></td></tr>
          </table>
        </td></tr>
        ${hero && heroUrl?.origin === new URL(homepage).origin ? `<tr><td><img src="${escapeHtml(heroUrl.href)}" alt="${escapeHtml(hero.alt)}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0"></td></tr>` : ""}
        <tr><td style="padding:26px 24px;color:#111827;font-size:16px;line-height:1.6;overflow-wrap:anywhere">
          <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">${escapeHtml(subject)}</h1>
          ${paragraphs.map((paragraph) => `<p style="margin:0 0 14px;white-space:pre-line">${escapeHtml(paragraph)}</p>`).join("")}
          ${button ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:18px"><tr><td bgcolor="#1D4ED8" style="border-radius:10px"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 18px;color:#FFFFFF;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></td></tr></table>` : ""}
        </td></tr>
        <tr><td bgcolor="#EAF2FF" style="padding:18px 24px;border-top:1px solid #D9E6FA;border-radius:0 0 19px 19px;color:#554398;font-size:13px;line-height:1.55">
          <p style="margin:0;font-weight:bold">Kadao · Bolinao, Pangasinan</p>
          ${footerLink ? `<p style="margin:6px 0 0"><a href="${escapeHtml(footerLink.url)}" style="color:#554398;text-decoration:underline">${escapeHtml(footerLink.label)}</a></p>` : ""}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return { text, html };
}
