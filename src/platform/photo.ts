import { Platform } from 'react-native';
import { native } from './native';

export type PhotoSource = 'camera' | 'library';

/** Which ways of getting a photo work on this device. */
export const photoSources: PhotoSource[] = Platform.OS === 'web' ? ['library'] : native.imagePicker() ? ['camera', 'library'] : [];

/** Returns an image address to show and read, null if cancelled, or 'denied' if the camera was refused. */
export async function takePhoto(source: PhotoSource): Promise<string | null | 'denied'> {
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = () => resolve(input.files?.[0] ? URL.createObjectURL(input.files[0]) : null);
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }
  const picker = native.imagePicker();
  if (!picker) return null;
  if (source === 'camera' && !(await picker.requestCameraPermissionsAsync()).granted) return 'denied';
  const options = { mediaTypes: ['images'], quality: 0.8 };
  const result = source === 'camera' ? await picker.launchCameraAsync(options) : await picker.launchImageLibraryAsync(options);
  return result.canceled ? null : result.assets?.[0]?.uri ?? null;
}

/** Reads printed English text on the phone itself. Null when this build cannot; the ASHA worker types it instead. */
export async function readText(uri: string): Promise<string | null> {
  const lib = native.textRecognition();
  if (!lib) return null;
  try {
    return (await lib.default.recognize(uri)).text;
  } catch {
    return null;
  }
}
