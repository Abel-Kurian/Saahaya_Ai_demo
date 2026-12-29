import React from 'react';
import { Platform, SafeAreaView as BasicSafeArea, StatusBar, StyleProp, View, ViewStyle } from 'react-native';
import { native } from '../platform/native';

const lib = native.safeArea();

export function SafeAreaRoot({ children }: { children: React.ReactNode }) {
  return lib ? <lib.SafeAreaProvider>{children}</lib.SafeAreaProvider> : <>{children}</>;
}

/** Height of the phone's bottom bar. Pop-ups need it because they draw over the whole screen. */
export const useBottomInset: () => number = lib ? () => lib.useSafeAreaInsets().bottom : () => 0;

/** Keeps content clear of the notch and system bars. */
export function SafeArea({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  if (Platform.OS === 'web') return <View style={style}>{children}</View>;
  if (lib) return <lib.SafeAreaView style={style as object}>{children}</lib.SafeAreaView>;
  return <BasicSafeArea style={[style, { paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0 }]}>{children}</BasicSafeArea>;
}
