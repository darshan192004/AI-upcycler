import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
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
  const windowWidth = useWindowDimensions().width;
  const [prompt, setPrompt] = useState<string>('');
  const [lastPrompt, setLastPrompt] = useState<string>('');
  const [promptTime, setPromptTime] = useState<string>('');
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const submitAt = useRef<number>(0);
  const streaming = state.status === 'streaming';
  const tone = STATUS_TONE[state.status];

  useEffect(() => {
    if (state.status === 'complete' && submitAt.current > 0) {
      setElapsedMs(Date.now() - submitAt.current);
    }
  }, [state.status]);

  const submit = (): void => {
    const trimmed = prompt.trim();
    if (trimmed.length === 0 || streaming) {
      return;
    }
    submitAt.current = Date.now();
    setElapsedMs(null);
    setLastPrompt(trimmed);
    setPromptTime(new Date().toLocaleTimeString('en-GB'));
    onSubmit(trimmed);
    setPrompt('');
  };

  return (
    <View accessibilityLabel={title} style={styles.root}>
      {lastPrompt.length > 0 && (
        <View style={styles.promptBlock}>
          <V2Text variant="mono-sm" color={v2Colors.primary}>
            PROMPT{'  '}
            <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
              {promptTime}
            </V2Text>
          </V2Text>
          <V2Text variant="body-lg" style={styles.promptText}>
            {lastPrompt}
          </V2Text>
        </View>
      )}

      {(streaming || state.transcript.length > 0) && (
        <View style={styles.assistantHeader}>
          <V2Text variant="mono-sm" color={v2Colors.secondary}>
            LLAMA-3.1-8B-Q4_K_M · HOST ENGINE
          </V2Text>
          <Pill
            backgroundColor={tone.background}
            borderColor={withAlpha(tone.color, 0.4)}
            color={tone.color}
            dotColor={tone.color}
            label={state.status.toUpperCase()}
            pulse={streaming}
          />
        </View>
      )}

      {state.status === 'complete' && elapsedMs !== null && (
        <View accessibilityLabel="Completion status" style={styles.execChip}>
          <View style={styles.execLabel}>
            <V2Text numberOfLines={1} variant="mono-sm">
              {/* Full label only where it fits beside the status; on phone
                  widths the endpoint is dropped (flex shrinking of Text in
                  a row proved unreliable on device). */}
              {windowWidth >= 480
                ? 'exec: chat_completion("127.0.0.1:18080")'
                : 'exec: chat_completion'}
            </V2Text>
          </View>
          <V2Text style={styles.execStatus} variant="mono-sm" color={v2Colors.success}>
            200 OK · {elapsedMs}ms
          </V2Text>
        </View>
      )}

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
        {state.transcript.length === 0 && !streaming ? (
          <V2Text variant="body-md" color={v2Colors.onSurfaceVariant}>
            Ask a question to shard a reply across devices.
          </V2Text>
        ) : (
          <>
            <V2Text variant="body-lg" style={styles.transcript}>
              {state.transcript}
            </V2Text>
            {streaming && (
              <View style={styles.generatingRow}>
                <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
                  Generating
                </V2Text>
                <View style={styles.cursor} />
              </View>
            )}
          </>
        )}
      </ScrollView>

      {state.error !== null && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error.message}
        </Text>
      )}

      <View style={styles.composerCard}>
        <TextInput
          accessibilityLabel="Prompt"
          editable={!streaming}
          multiline
          onChangeText={setPrompt}
          placeholder="Send prompt to local llama-server (Enter)..."
          placeholderTextColor={v2Colors.outline}
          style={styles.input}
          value={prompt}
        />
        <View style={styles.composerFooter}>
          <V2Text variant="mono-sm" color={v2Colors.onSurfaceVariant}>
            Local engine · llama-server
          </V2Text>
          {streaming ? (
            <Button label="Stop" onPress={onStop} variant="danger" />
          ) : (
            <Button
              disabled={prompt.trim().length === 0}
              label="Run Prompt"
              onPress={submit}
              variant="primary"
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  assistantHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.md,
    justifyContent: 'space-between',
    marginTop: v2Space.md,
  },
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
  composerCard: {
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    gap: v2Space.sm,
    marginTop: v2Space.md,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.sm,
  },
  composerFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cursor: {
    backgroundColor: v2Colors.primary,
    height: 14,
    width: 8,
  },
  error: {
    color: v2Colors.onErrorContainer,
    fontSize: 14,
    marginTop: v2Space.sm,
  },
  execChip: {
    alignItems: 'center',
    backgroundColor: v2Colors.surfaceElevated,
    borderColor: v2Colors.outlineVariant,
    borderRadius: v2Radius.base,
    borderWidth: 1,
    flexDirection: 'row',
    gap: v2Space.sm,
    justifyContent: 'space-between',
    marginTop: v2Space.sm,
    paddingHorizontal: v2Space.md,
    paddingVertical: v2Space.xs,
  },
  execLabel: {
    flexBasis: 0,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  // (label text ellipsizes inside this wrapper; RN Text alone does not shrink)
  execStatus: {
    flexShrink: 0,
  },
  generatingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: v2Space.sm,
    marginTop: v2Space.sm,
  },
  input: {
    color: v2Colors.onSurface,
    fontFamily: v2Fonts.body,
    fontSize: 14,
    minHeight: 44,
    paddingHorizontal: 0,
    paddingVertical: v2Space.xs,
    textAlignVertical: 'top',
  },
  promptBlock: {
    borderLeftColor: v2Colors.primary,
    borderLeftWidth: 2,
    gap: v2Space.xs,
    paddingLeft: v2Space.md,
  },
  promptText: {
    color: v2Colors.onSurface,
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
