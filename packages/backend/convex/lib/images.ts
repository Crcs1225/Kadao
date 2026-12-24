/** Whether the bytes really are the photo their type claims (JPEG, PNG or WebP). */
export function isPhoto(mime: string, bytes: ArrayBuffer) {
  const data = new Uint8Array(bytes);
  if (mime === "image/jpeg") return data[0] === 255 && data[1] === 216 && data[2] === 255;
  if (mime === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => data[index] === byte);
  if (mime !== "image/webp") return false;
  const head = String.fromCharCode(...data.slice(0, 12));
  return head.startsWith("RIFF") && head.endsWith("WEBP");
}
