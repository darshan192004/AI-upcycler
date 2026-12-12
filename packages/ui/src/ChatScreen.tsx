import { useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Pill, V2Text } from './v2/surfaces';
import { v2Colors, v2Fonts, v2Radius, v2Space, withAlpha } from './v2/tokens';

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

const STATUS_TONE: Record<ChatScreenStatus, { color: string; background: string }> = {
  idle: { color: v2Colors.onSurfaceVariant, background: v2Colors.surfaceElevated },
  streaming: { color: v2Colors.primary, background: v2Colors.primaryContainer },
  complete: { color: v2Colors.success, background: v2Colors.successContainer },
  stopped: { color: v2Colors.warning, background: v2Colors.warningContainer },
  failed: { color: v2Colors.error, background: v2Colors.errorContainer },
};

export default function ChatScreen({
  state,
  splitSummary,
  onSubmit,
  onStop,
  title = 'Cluster chat',
}: ChatScreenProps): ReactElement {
  const [prompt, setPrompt] = useState<string>('');
  const streaming = state.status === 'streaming';
  const tone = STATUS_TONE[state.status];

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
        <V2Text variant="headline-md">{title}</V2Text>
        <Pill
          backgroundColor={tone.background}
          borderColor={withAlpha(tone.color, 0.4)}
          color={tone.color}
          dotColor={tone.color}
          label={state.status.toUpperCase()}
          pulse={streaming}
        />
      </View>

      {splitSummary.length > 0 && (
        <View accessibilityLabel="Split summary" style={styles.badges}>
          {splitSummary.map((badge) => (
            <View
              accessibilityLabel={`${badge.deviceId}, layers ${badge.layerRange}`}
              key={`${badge.deviceId}-${badge.layerRange}`}
              style={styles.badge}
            >
              <V2Text variant="mono-sm" color={v2Colors.primary}>
                {badge.deviceId}
              </V2Text>
              <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                LAYERS {badge.layerRange} · {Math.round(badge.bytes / 1_000_000)} MB
              </V2Text>
            </View>
          ))}
        </View>
      )}

      <ScrollView accessibilityLabel="Reply" style={styles.reply}>
        {state.transcript.length === 0 ? (
          <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
            Ask a question to shard a reply across devices.
          </V2Text>
        ) : (
          <>
            <V2Text variant="body-lg" style={styles.transcript}>
              {state.transcript}
            </V2Text>
            {streaming && <View style={styles.cursor} />}
          </>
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
          placeholderTextColor={v2Colors.outline}
          style={styles.input}
          value={prompt}
        />
        {streaming ? (
          <Button label="Stop" onPress={onStop} variant="danger" />
        ) : (
          <Button
            disabled={prompt.trim().length === 0}
            label="Send"
            onPress={submit}
            variant="primary"
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    gap: 2,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.xs,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: v2Space.sm,
    marginTop: v2Space.md,
  },
  composer: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: v2Space.sm,
    marginTop: v2Space.md,
  },
  cursor: {
    backgroundColor: v2Colors.primary,
    height: 16,
    marginTop: v2Space.sm,
    width: 8,
  },
  error: {
    color: v2Colors.onErrorContainer,
    fontSize: 14,
    marginTop: v2Space.sm,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
    justifyContent: 'space-between',
  },
  input: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    color: v2Colors.onSurface,
    flex: 1,
    fontFamily: v2Fonts.body,
    fontSize: 14,
    minHeight: 44,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
  },
  reply: {
    flexGrow: 1,
    marginTop: v2Space.md,
  },
  root: {
    flex: 1,
    minHeight: 0,
    paddingVertical: v2Space.md,
  },
  transcript: {
    color: v2Colors.onSurface,
  },
});
