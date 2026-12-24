import { MAX_DOCUMENT_BYTES, PHOTO, PHOTO_TOO_BIG, PHOTO_UNREADABLE, sentSize } from '@kadao/core';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useAction } from 'convex/react';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { UserFacingError } from './format';

export type PickedImage = { uri: string; mime: string };
const PAPER_TOO_BIG = 'Choose a photo under 10 MB.';
type PhotoPurpose = 'profile_photo' | 'payment_proof' | 'restaurant_claim';

/** Just under full quality: the phone then hands over a JPEG, also for formats a browser cannot show (HEIC). */
const PICKED_QUALITY = 0.9;

const picked = (asset: ImagePicker.ImagePickerAsset): PickedImage => {
  if (asset.fileSize && asset.fileSize > PHOTO.maxChosenBytes) throw new UserFacingError(PHOTO_TOO_BIG);
  return { uri: asset.uri, mime: asset.mimeType ?? 'image/jpeg' };
};

/** Photos from the gallery; none when the person changed their mind. */
export async function pickImages(limit: number): Promise<PickedImage[]> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: PICKED_QUALITY, allowsMultipleSelection: limit > 1, selectionLimit: limit });
  return result.canceled ? [] : result.assets.slice(0, limit).map(picked);
}

/** A photo from the camera or the gallery; null when the person changed their mind or said no to the camera. */
export async function pickImage(from: 'camera' | 'library', square = false): Promise<PickedImage | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: PICKED_QUALITY, ...(square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}) };
  const result = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  const photo = result.canceled ? undefined : result.assets[0];
  return photo ? picked(photo) : null;
}

const read = async (uri: string) => await (await fetch(uri)).arrayBuffer();

/**
 * A chosen photo, ready to send: a JPEG of at most 1920 px. Saving it again leaves out its hidden details, such as
 * where it was taken. Use it for every photo; papers are documents and are sent as they are.
 */
export async function preparePhoto(image: PickedImage): Promise<{ mime: string; bytes: ArrayBuffer }> {
  try {
    const original = await ImageManipulator.manipulate(image.uri).renderAsync();
    const sized = await ImageManipulator.manipulate(original).resize(sentSize(original.width, original.height)).renderAsync();
    const saved = await sized.saveAsync({ format: SaveFormat.JPEG, compress: PHOTO.jpegQuality });
    return { mime: 'image/jpeg', bytes: await read(saved.uri) };
  } catch {
    throw new UserFacingError(PHOTO_UNREADABLE);
  }
}

/** Sends a chosen photo to Kadao and gives its id, to attach to something. */
export function usePhotoUpload() {
  const upload = useAction(api.media.upload);
  return async (image: PickedImage, purpose: PhotoPurpose): Promise<Id<'_storage'>> => await upload({ purpose, ...await preparePhoto(image) });
}

/** Sends a photo of a paper unchanged, so its small print stays readable. */
export function usePaperUpload() {
  const upload = useAction(api.media.upload);
  return async (image: PickedImage): Promise<Id<'_storage'>> => {
    const bytes = await read(image.uri);
    if (bytes.byteLength > MAX_DOCUMENT_BYTES) throw new UserFacingError(PAPER_TOO_BIG);
    return await upload({ purpose: 'partner_paper', mime: image.mime, bytes });
  };
}
