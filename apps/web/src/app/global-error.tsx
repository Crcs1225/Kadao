"use client";

/** Last resort when the root layout itself fails: plain markup, no app styles or providers. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "64px 16px", textAlign: "center", color: "#0f172a", background: "#ffffff" }}>
        <h1 style={{ fontSize: 24 }}>Kadao could not load</h1>
        <p style={{ color: "#475569" }}>Check your connection and try again.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 20px", borderRadius: 999, border: 0, background: "#3a86ff", color: "#fff", fontWeight: 700 }}>Try again</button>
      </body>
    </html>
  );
}
