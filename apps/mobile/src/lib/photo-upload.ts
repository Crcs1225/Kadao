import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useAction } from 'convex/react';
import * as ImagePicker from 'expo-image-picker';

export type PickedImage = { uri: string; mime: string };
type Purpose = 'profile_photo' | 'partner_paper';
const MAX_BYTES = 5 * 1024 * 1024;

/** A photo from the camera or the gallery; null when the person changed their mind or said no to the camera. */
export async function pickImage(from: 'camera' | 'library', square = false): Promise<PickedImage | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, ...(square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}) };
  const result = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  const photo = result.canceled ? undefined : result.assets[0];
  return photo ? { uri: photo.uri, mime: photo.mimeType ?? 'image/jpeg' } : null;
}

export class PhotoTooBig extends Error {}

/** Sends a chosen photo to Kadao and gives its id, to attach to something. */
export function usePhotoUpload() {
  const upload = useAction(api.media.upload);
  return async (image: PickedImage, purpose: Purpose): Promise<Id<'_storage'>> => {
    const bytes = await (await fetch(image.uri)).arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) throw new PhotoTooBig();
    return await upload({ purpose, mime: image.mime, bytes });
  };
}
