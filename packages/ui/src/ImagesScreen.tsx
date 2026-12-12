import { useState, type ReactElement } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ImageGenerationState, ImageResultView, ImageSize } from './imagesState';
import { Button, V2Text } from './v2/surfaces';
import { v2Colors, v2Fonts, v2Radius, v2Space, withAlpha } from './v2/tokens';

const SIZES: readonly ImageSize[] = ['1024x1024', '1024x1536', '1536x1024'];
const MISSING_KEY_MESSAGE = 'No provider key is stored. Add one in Settings first.';

export interface ImagesScreenProps {
  state: ImageGenerationState;
  hasKey: boolean;
  testMode?: boolean;
  onSubmit: (prompt: string, size: ImageSize) => void;
}

export default function ImagesScreen({
  state,
  hasKey,
  testMode = false,
  onSubmit,
}: ImagesScreenProps): ReactElement {
  const [prompt, setPrompt] = useState<string>('');
  const [size, setSize] = useState<ImageSize>('1024x1024');
  const generating = state.status === 'generating';
  const result: ImageResultView | null = state.result;

  const submit = (): void => {
    const trimmed = prompt.trim();
    if (trimmed.length === 0 || generating) {
      return;
    }
    onSubmit(trimmed, size);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <V2Text variant="headline-md">Cloud images</V2Text>
      {testMode && (
        <Text accessibilityRole="alert" style={styles.testMode}>
          Local image server when reachable; labelled placeholder otherwise. No credential used.
        </Text>
      )}
      {!testMode && !hasKey && (
        <Text accessibilityRole="alert" style={styles.error}>
          {MISSING_KEY_MESSAGE}
        </Text>
      )}

      <V2Text variant="label-md" color={v2Colors.onSurfaceVariant} style={styles.label}>
        SIZE
      </V2Text>
      <View accessibilityLabel="Image size options" style={styles.sizes}>
        {SIZES.map((option) => {
          const selected = option === size;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Size ${option}`}
              accessibilityState={{ selected }}
              disabled={generating}
              key={option}
              onPress={(): void => setSize(option)}
              style={[
                styles.sizeButton,
                selected && styles.sizeButtonActive,
                generating && styles.disabled,
              ]}
            >
              <Text style={[styles.sizeText, selected && styles.sizeTextActive]}>{option}</Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        accessibilityLabel="Image prompt"
        editable={!generating}
        multiline
        onChangeText={setPrompt}
        placeholder="Describe the image..."
        placeholderTextColor={v2Colors.outline}
        style={styles.input}
        value={prompt}
      />
      <Button
        disabled={generating || prompt.trim().length === 0}
        label={generating ? 'Generating...' : 'Generate'}
        onPress={submit}
        style={styles.generate}
        variant="primary"
      />

      {state.error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error.message}
        </Text>
      )}

      {result !== null && (
        <View accessibilityLabel="Generated image preview" style={styles.previewBlock}>
          <Image
            accessibilityLabel={`Generated image from ${result.model}`}
            source={{ uri: `data:${result.mimeType};base64,${result.base64}` }}
            style={styles.preview}
          />
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            {result.model}
          </V2Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: v2Space.md,
    paddingVertical: v2Space.md,
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    color: v2Colors.onErrorContainer,
    fontSize: 14,
  },
  generate: {
    alignSelf: 'flex-start',
    marginTop: v2Space.xs,
  },
  input: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    fontFamily: v2Fonts.body,
    fontSize: 14,
    minHeight: 96,
    padding: v2Space.md,
    textAlignVertical: 'top',
  },
  label: {
    marginTop: v2Space.xs,
  },
  preview: {
    aspectRatio: 1,
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.md,
    borderWidth: 1,
    marginBottom: v2Space.sm,
    width: '100%',
  },
  previewBlock: {
    gap: v2Space.xs,
    marginTop: v2Space.md,
  },
  sizeButton: {
    alignItems: 'center',
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 36,
    paddingHorizontal: v2Space.md,
  },
  sizeButtonActive: {
    backgroundColor: v2Colors.primaryContainer,
    borderColor: withAlpha(v2Colors.primary, 0.5),
  },
  sizeText: {
    color: v2Colors.onSurfaceVariant,
    fontFamily: v2Fonts.mono,
    fontSize: 12,
    fontWeight: '500',
  },
  sizeTextActive: {
    color: v2Colors.onPrimaryContainer,
  },
  sizes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
  },
  testMode: {
    color: v2Colors.onSuccessContainer,
    fontSize: 14,
  },
});
