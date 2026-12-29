import { Platform } from 'react-native';

/**
 * Phone features from optional packages. If one is not installed, or the app runs in a browser, the feature
 * reports itself as missing and the screens fall back. Run `npm install` to add them all.
 *
 * Each require has to sit directly inside its own try block: that is how the bundler knows it is optional.
 */
const phone = Platform.OS !== 'web';

interface SecureStoreModule {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}
interface CryptoModule {
  /** Not getRandomBytes: in development that one can fall back to Math.random. */
  getRandomValues(array: Uint8Array): Uint8Array;
}
interface PickedImage {
  canceled: boolean;
  assets: { uri: string }[] | null;
}
interface ImagePickerModule {
  requestCameraPermissionsAsync(): Promise<{ granted: boolean }>;
  launchCameraAsync(options?: object): Promise<PickedImage>;
  launchImageLibraryAsync(options?: object): Promise<PickedImage>;
}
interface PrintModule {
  printAsync(options: { html: string }): Promise<void>;
  printToFileAsync(options: { html: string }): Promise<{ uri: string }>;
}
interface SharingModule {
  shareAsync(uri: string, options?: object): Promise<void>;
}
interface CameraModule {
  CameraView: React.ComponentType<{ style?: object; barcodeScannerSettings?: { barcodeTypes: string[] }; onBarcodeScanned?: (r: { data: string }) => void }>;
  useCameraPermissions(): readonly [{ granted: boolean } | null, () => Promise<unknown>, ...unknown[]];
}
interface SafeAreaModule {
  useSafeAreaInsets: () => { bottom: number };
  SafeAreaProvider: React.ComponentType<{ children?: React.ReactNode }>;
  SafeAreaView: React.ComponentType<{ style?: object; children?: React.ReactNode }>;
}
interface TextRecognitionModule {
  default: { recognize(uri: string): Promise<{ text: string }> };
}

export const native = {
  secureStore(): SecureStoreModule | null {
    try {
      return phone ? (require('expo-secure-store') as SecureStoreModule) : null;
    } catch {
      return null;
    }
  },
  crypto(): CryptoModule | null {
    try {
      return phone ? (require('expo-crypto') as CryptoModule) : null;
    } catch {
      return null;
    }
  },
  imagePicker(): ImagePickerModule | null {
    try {
      return phone ? (require('expo-image-picker') as ImagePickerModule) : null;
    } catch {
      return null;
    }
  },
  print(): PrintModule | null {
    try {
      return phone ? (require('expo-print') as PrintModule) : null;
    } catch {
      return null;
    }
  },
  sharing(): SharingModule | null {
    try {
      return phone ? (require('expo-sharing') as SharingModule) : null;
    } catch {
      return null;
    }
  },
  camera(): CameraModule | null {
    try {
      return phone ? (require('expo-camera') as CameraModule) : null;
    } catch {
      return null;
    }
  },
  safeArea(): SafeAreaModule | null {
    try {
      return phone ? (require('react-native-safe-area-context') as SafeAreaModule) : null;
    } catch {
      return null;
    }
  },
  /** ML Kit. Needs a development build; Expo Go does not include it. */
  textRecognition(): TextRecognitionModule | null {
    try {
      return phone ? (require('@react-native-ml-kit/text-recognition') as TextRecognitionModule) : null;
    } catch {
      return null;
    }
  },
};
