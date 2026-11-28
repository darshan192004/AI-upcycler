import { useState, type ReactElement } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ImageGenerationState, ImageResultView, ImageSize } from './imagesState';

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
      <Text style={styles.title}>Cloud images</Text>
      {testMode && (
        <Text accessibilityRole="alert" style={styles.testMode}>
          Test mode — synthetic image, no real credential used.
        </Text>
      )}
      {!testMode && !hasKey && (
        <Text accessibilityRole="alert" style={styles.error}>
          {MISSING_KEY_MESSAGE}
        </Text>
      )}

      <Text accessibilityLabel="Image size" style={styles.label}>
        Size
      </Text>
      <View accessibilityLabel="Image size options" style={styles.sizes}>
        {SIZES.map((option) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Size ${option}`}
            accessibilityState={{ selected: option === size }}
            disabled={generating}
            key={option}
            onPress={(): void => setSize(option)}
            style={[styles.sizeButton, option === size && styles.sizeButtonActive]}
          >
            <Text style={styles.sizeText}>{option}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        accessibilityLabel="Image prompt"
        editable={!generating}
        multiline
        onChangeText={setPrompt}
        placeholder="Describe the image…"
        style={styles.input}
        value={prompt}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Generate image"
        disabled={generating || prompt.trim().length === 0}
        onPress={submit}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{generating ? 'Generating…' : 'Generate'}</Text>
      </Pressable>

      {state.error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error.message}
        </Text>
      )}

      {result !== null && (
        <View accessibilityLabel="Generated image preview">
          <Image
            accessibilityLabel={`Generated image from ${result.model}`}
            source={{ uri: `data:${result.mimeType};base64,${result.base64}` }}
            style={styles.preview}
          />
          <Text style={styles.caption}>{result.model}</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    backgroundColor: '#5B8CFF',
    borderRadius: 8,
    marginTop: 12,
    minHeight: 44,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  caption: {
    color: '#6B7280',
    fontSize: 13,
    marginTop: 8,
  },
  container: {
    padding: 24,
  },
  error: {
    color: '#B91C1C',
    fontSize: 15,
    marginTop: 12,
  },
  input: {
    borderColor: '#D1D5DB',
    borderRadius: 8,
    borderWidth: 1,
    minHeight: 96,
    padding: 12,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 20,
  },
  preview: {
    aspectRatio: 1,
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    marginTop: 20,
    width: '100%',
  },
  sizeButton: {
    borderColor: '#D1D5DB',
    borderRadius: 8,
    borderWidth: 1,
    marginRight: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  sizeButtonActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#5B8CFF',
  },
  sizeText: {
    color: '#1F2937',
    fontSize: 13,
    lineHeight: 42,
  },
  sizes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  testMode: {
    color: '#1D4ED8',
    fontSize: 14,
    marginTop: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
});
