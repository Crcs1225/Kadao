import { PHOTO, PHOTO_TOO_BIG, PHOTO_UNREADABLE, sentSize } from "@kadao/core";

import { UserFacingError } from "./errors";

/**
 * A chosen photo, ready to send: a JPEG of at most 1920 px. Drawing it again leaves out its hidden details, such as
 * where it was taken. Use it for every photo; documents (permits, papers) are sent as they are.
 */
export async function preparePhoto(file: File): Promise<{ mime: string; bytes: ArrayBuffer }> {
  if (file.size > PHOTO.maxChosenBytes) throw new UserFacingError(PHOTO_TOO_BIG);
  const image = await createImageBitmap(file).catch(() => { throw new UserFacingError(PHOTO_UNREADABLE); });
  const { width, height } = sentSize(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UserFacingError(PHOTO_UNREADABLE);
  // A JPEG has no transparent parts: they become white, not black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  image.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", PHOTO.jpegQuality));
  if (!blob) throw new UserFacingError(PHOTO_UNREADABLE);
  return { mime: "image/jpeg", bytes: await blob.arrayBuffer() };
}

/** The photos of a file field, ready to send. */
export async function preparePhotos(files: FileList | null, limit: number) {
  const chosen = Array.from(files ?? []);
  if (chosen.length > limit) throw new UserFacingError(`Choose up to ${limit} photos.`);
  // One at a time: several full-size photos at once can fill the memory of a phone's browser.
  const ready: { mime: string; bytes: ArrayBuffer }[] = [];
  for (const file of chosen) ready.push(await preparePhoto(file));
  return ready;
}
