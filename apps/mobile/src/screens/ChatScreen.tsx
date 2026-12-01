import { useRef, useState, type ReactElement } from 'react';
import {
  buildSplitSummary,
  createGenerationState,
  startGeneration,
  stopGeneration,
  streamGeneration,
  type GenerationState,
} from '@ai-upcycler/engine-client';
import type { ChatChunk, PlacementPlan } from '@ai-upcycler/protocol';
import { ChatScreen as UiChatScreen, type ChatScreenBadge } from '@ai-upcycler/ui';

export interface ChatScreenContainerProps {
  requestId: string;
  plan: PlacementPlan | null;
  chunksFor: (prompt: string) => AsyncIterable<unknown>;
}

export default function ChatScreen({
  requestId,
  plan,
  chunksFor,
}: ChatScreenContainerProps): ReactElement {
  const [state, setState] = useState<GenerationState>(createGenerationState);
  const stopped = useRef<boolean>(false);
  const summary: ChatScreenBadge[] = buildSplitSummary(plan);

  const handleSubmit = (prompt: string): void => {
    stopped.current = false;
    setState(startGeneration(requestId));
    void streamGeneration({
      requestId,
      chunks: chunksFor(prompt),
      isStopped: (): boolean => stopped.current,
      onChunk: (chunk: ChatChunk): void => {
        // Render each token as it arrives instead of waiting for the full reply.
        setState((previous) => ({
          ...previous,
          transcript: previous.transcript + chunk.token,
          contributors: previous.contributors.includes(chunk.deviceId)
            ? previous.contributors
            : [...previous.contributors, chunk.deviceId],
        }));
      },
    }).then((final) => setState(final));
  };

  const handleStop = (): void => {
    stopped.current = true;
    setState((previous) => stopGeneration(previous));
  };

  return (
    <UiChatScreen
      onStop={handleStop}
      onSubmit={handleSubmit}
      splitSummary={summary}
      state={state}
      title="Cluster chat"
    />
  );
}
