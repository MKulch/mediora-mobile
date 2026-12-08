// MM-7g (Л8): вибір для надсилання — фото чи відео з галереї, знімок камерою, будь-який файл.
// Файли лягають лише в кеш застосунку (бібліотеки кладуть туди самі; правило 400) — ⛔ документи й галерея.
// Галерея (Android 13+, iOS 14+) — системний вибір без дозволу; камера — з дозволом.
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { pickedMime, pickedName, type Picked } from '../messenger/sendCore';

export type PickResult = { files: Picked[] } | { denied: true } | null;

function fromImage(a: ImagePicker.ImagePickerAsset, n: number): Picked {
  const mime = pickedMime(a.mimeType ?? (a.type === 'video' ? 'video/mp4' : a.type === 'image' ? 'image/jpeg' : null));
  return { uri: a.uri, name: pickedName(a.fileName, mime, n), mime, size: typeof a.fileSize === 'number' ? a.fileSize : null };
}

function fromImageResult(r: ImagePicker.ImagePickerResult): PickResult {
  if (r.canceled || !r.assets || r.assets.length === 0) return null;
  return { files: r.assets.map((a, i) => fromImage(a, i + 1)) };
}

export async function pickMedia(limit: number): Promise<PickResult> {
  if (limit <= 0) return { files: [] };
  try {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsMultipleSelection: true,
      selectionLimit: limit,
      quality: 0.8,
      // iOS віддає HEIC як JPEG.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    return fromImageResult(r);
  } catch {
    return null;
  }
}

export async function takePhoto(): Promise<PickResult> {
  try {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { denied: true };
    const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    return fromImageResult(r);
  } catch {
    return null;
  }
}

export async function pickFiles(): Promise<PickResult> {
  try {
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
    if (r.canceled || !r.assets || r.assets.length === 0) return null;
    return {
      files: r.assets.map((a, i) => {
        const mime = pickedMime(a.mimeType);
        return { uri: a.uri, name: pickedName(a.name, mime, i + 1), mime, size: typeof a.size === 'number' ? a.size : null };
      }),
    };
  } catch {
    return null;
  }
}
