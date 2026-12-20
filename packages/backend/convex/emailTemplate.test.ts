import { expect, it } from "vitest";

import { renderKadaoEmail } from "./lib/emailTemplate";

it("brands transactional emails and preserves the action and preferences in plain text", () => {
  const { html, text } = renderKadaoEmail("https://kadao.app", "Your guide", ["Here is your itinerary."],
    { label: "Open guide", url: "https://kadao.app/weekend-guide/read" },
    { label: "Email preferences", url: "https://kadao.app/weekend-guide/email" },
    { path: "/landing/hero-beach.jpg", alt: "Waves at sunset" });
  expect(html).toContain('src="https://kadao.app/kadao-icon.png"');
  expect(html).toContain('href="https://kadao.app/weekend-guide/email"');
  expect(html).toContain('src="https://kadao.app/landing/hero-beach.jpg" alt="Waves at sunset"');
  expect(text).toContain("Open guide: https://kadao.app/weekend-guide/read");
  expect(text).toContain("Email preferences: https://kadao.app/weekend-guide/email");
});

it("escapes user-provided copy and drops unsafe links", () => {
  const { html, text } = renderKadaoEmail(undefined, "<script>test</script>", ["Hello <Marc> & Kadao"],
    { label: "Unsafe", url: "javascript:alert(1)" });
  expect(html).not.toContain("<script>");
  expect(html).toContain("Hello &#60;Marc&#62; &#38; Kadao");
  expect(html).not.toContain("javascript:");
  expect(text).toContain("Hello <Marc> & Kadao");
  expect(text).not.toContain("Unsafe");
});
