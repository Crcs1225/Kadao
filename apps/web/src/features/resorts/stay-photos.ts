export async function selectedPhotos(files: FileList | null, limit: number) {
  const photos = Array.from(files ?? []);
  if (photos.length > limit || photos.some((file) => file.size > 900_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
    throw new Error(`Choose up to ${limit} JPEG, PNG, or WebP photos under 900 KB each.`);
  }
  return await Promise.all(photos.map(async (file) => ({ bytes: await file.arrayBuffer(), mime: file.type })));
}
