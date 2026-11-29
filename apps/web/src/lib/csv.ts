/**
 * CSV for admin exports. Cells starting with = + - @ (or a tab / carriage return) are prefixed with
 * an apostrophe so a spreadsheet never runs them as formulas (CSV injection).
 */
function cell(value: unknown): string {
  let s = value === null || value === undefined ? "" : typeof value === "string" ? value : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}

/** Save text as a file in the browser. */
export function downloadText(filename: string, content: string, type = "text/csv;charset=utf-8") {
  // The BOM makes Excel read the file as UTF-8 (₱ and accented names).
  const url = URL.createObjectURL(new Blob(["﻿", content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
