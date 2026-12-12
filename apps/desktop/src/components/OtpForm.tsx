import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { V2Text, v2Colors, v2Radius, v2Space } from '@ai-upcycler/ui';

export interface OtpFormProps {
  onSubmit: (value: string) => void;
  disabled?: boolean;
}

export default function OtpForm({ onSubmit, disabled = false }: OtpFormProps): ReactElement {
  const [value, setValue] = useState<string>('');
  const canSubmit = !disabled && value.trim().length > 0;

  return (
    <View style={styles.container}>
      <V2Text variant="label-md" color={v2Colors.onSurfaceVariant}>
        ONE-TIME CODE FROM MASTER
      </V2Text>
      <TextInput
        accessibilityLabel="One-time code shown on master"
        autoCapitalize="none"
        multiline
        onChangeText={setValue}
        placeholder="Enter the pairing code shown on the master device"
        placeholderTextColor={v2Colors.outline}
        style={styles.input}
        value={value}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Join cluster with one-time code"
        disabled={!canSubmit}
        onPress={(): void => onSubmit(value.trim())}
        style={({ pressed }) => [
          styles.button,
          !canSubmit && styles.buttonDisabled,
          pressed && canSubmit && styles.pressed,
        ]}
      >
        <Text style={styles.buttonText}>Join as worker</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: v2Colors.primary,
    borderRadius: v2Radius.base,
    justifyContent: 'center',
    marginTop: v2Space.md,
    minHeight: 44,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: v2Colors.onPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  container: {
    gap: v2Space.sm,
    marginTop: v2Space.lg,
  },
  input: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    minHeight: 96,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
    textAlignVertical: 'top',
  },
  pressed: {
    opacity: 0.85,
  },
});
