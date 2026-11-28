import { useState, type ReactElement } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

export interface OtpFormProps {
  onSubmit: (value: string) => void;
  disabled?: boolean;
}

export default function OtpForm({ onSubmit, disabled = false }: OtpFormProps): ReactElement {
  const [value, setValue] = useState<string>('');

  return (
    <View style={styles.container}>
      <Text style={styles.label}>One-time code from master</Text>
      <TextInput
        accessibilityLabel="One-time code shown on master"
        autoCapitalize="none"
        multiline
        onChangeText={setValue}
        placeholder="Enter the pairing code shown on the master device"
        style={styles.input}
        value={value}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Join cluster with one-time code"
        disabled={disabled || value.trim().length === 0}
        onPress={(): void => onSubmit(value.trim())}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Join as worker</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: '#5B8CFF',
    borderRadius: 10,
    marginTop: 12,
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  container: {
    marginTop: 24,
  },
  input: {
    borderColor: '#D1D5DB',
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 96,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 8,
  },
});
