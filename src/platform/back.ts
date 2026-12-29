import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

/** Android's back button runs `onBack` while `active`. Otherwise it leaves the app as usual. */
export function useBack(active: boolean, onBack: () => void) {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!active || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, [active]);
}
