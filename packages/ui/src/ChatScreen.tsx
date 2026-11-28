import { useState, type ReactElement } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

export type ChatScreenStatus = 'idle' | 'streaming' | 'complete' | 'stopped' | 'failed';

export interface ChatScreenGenerationState {
  status: ChatScreenStatus;
  transcript: string;
  contributors: string[];
  error: { code: string; message: string } | null;
}

export interface ChatScreenBadge {
  deviceId: string;
  layerRange: string;
  bytes: number;
}

export interface ChatScreenProps {
  state: ChatScreenGenerationState;
  splitSummary: ChatScreenBadge[];
  onSubmit: (prompt: string) => void;
  onStop: () => void;
  title?: string;
}

export default function ChatScreen({
  state,
  splitSummary,
  onSubmit,
  onStop,
  title = 'Cluster chat',
}: ChatScreenProps): ReactElement {
  const [prompt, setPrompt] = useState<string>('');
  const streaming = state.status === 'streaming';

  const submit = (): void => {
    const trimmed = prompt.trim();
    if (trimmed.length === 0 || streaming) {
      return;
    }
    onSubmit(trimmed);
    setPrompt('');
  };

  return (
    <View accessibilityLabel={title} style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text accessibilityRole="alert" style={styles.status}>
          {state.status}
        </Text>
      </View>

      {splitSummary.length > 0 && (
        <View accessibilityLabel="Split summary" style={styles.badges}>
          {splitSummary.map((badge) => (
            <View
              accessibilityLabel={`${badge.deviceId}, layers ${badge.layerRange}`}
              key={`${badge.deviceId}-${badge.layerRange}`}
              style={styles.badge}
            >
              <Text style={styles.badgeDevice}>{badge.deviceId}</Text>
              <Text style={styles.badgeDetail}>
                layers {badge.layerRange} · {Math.round(badge.bytes / 1_000_000)} MB
              </Text>
            </View>
          ))}
        </View>
      )}

      <ScrollView accessibilityLabel="Reply" style={styles.reply}>
        {state.transcript.length === 0 ? (
          <Text style={styles.placeholder}>Ask a question to shard a reply across devices.</Text>
        ) : (
          <Text style={styles.transcript}>{state.transcript}</Text>
        )}
      </ScrollView>

      {state.error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error.message}
        </Text>
      )}

      <View style={styles.composer}>
        <TextInput
          accessibilityLabel="Prompt"
          editable={!streaming}
          multiline
          onChangeText={setPrompt}
          placeholder="Type a prompt…"
          style={styles.input}
          value={prompt}
        />
        {streaming ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop generation"
            onPress={onStop}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Stop</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send prompt"
            disabled={prompt.trim().length === 0}
            onPress={submit}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Send</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: '#EEF2FF',
    borderRadius: 8,
    marginRight: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  badgeDetail: {
    color: '#3730A3',
    fontSize: 12,
  },
  badgeDevice: {
    color: '#312E81',
    fontSize: 13,
    fontWeight: '600',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 12,
  },
  button: {
    alignItems: 'center',
    backgroundColor: '#5B8CFF',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 84,
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  composer: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  error: {
    color: '#B91C1C',
    fontSize: 14,
    marginTop: 8,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  input: {
    borderColor: '#D1D5DB',
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  placeholder: {
    color: '#9CA3AF',
    fontSize: 15,
  },
  reply: {
    flexGrow: 1,
    marginTop: 12,
  },
  root: {
    flex: 1,
    padding: 24,
  },
  status: {
    color: '#6B7280',
    fontSize: 13,
    textTransform: 'uppercase',
  },
  transcript: {
    color: '#111827',
    fontSize: 16,
    lineHeight: 24,
  },
});
