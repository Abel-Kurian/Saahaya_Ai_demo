import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { COLORS } from '../theme';
import { Icon, NO_OUTLINE, ui } from './ui';

interface Props {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** Tells password managers whether to fill in a saved password or offer a new one. */
  isNew?: boolean;
  onSubmit?: () => void;
  showLabel: string;
}

export function PasswordInput({ label, value, onChange, isNew, onSubmit, showLabel }: Props) {
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[ui.input, focused && { borderColor: COLORS.brand, borderWidth: 2, paddingHorizontal: 11 }, { paddingRight: 0 }]}>
      <TextInput
        style={[ui.inputText, NO_OUTLINE]}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={isNew ? 'new-password' : 'current-password'}
        textContentType={isNew ? 'newPassword' : 'password'}
        maxLength={128}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
      />
      <Pressable onPress={() => setShown(!shown)} accessibilityRole="button" accessibilityLabel={showLabel} accessibilityState={{ expanded: shown }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={shown ? 'eye-off-outline' : 'eye-outline'} size={20} />
      </Pressable>
    </View>
  );
}
