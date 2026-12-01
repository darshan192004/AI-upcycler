import { useState, type ReactElement } from 'react';
import {
  completeImageGeneration,
  createImageGenerationState,
  failImageGeneration,
  ImagesScreen as UiImagesScreen,
  startImageGeneration,
  type ImageGenerationState,
  type ImageSize,
} from '@ai-upcycler/ui';

export interface ImagesScreenContainerProps {
  generate: (request: { prompt: string; size: ImageSize }) => Promise<unknown>;
  hasKey: boolean;
  testMode?: boolean;
}

export default function ImagesScreen({
  generate,
  hasKey,
  testMode = false,
}: ImagesScreenContainerProps): ReactElement {
  const [state, setState] = useState<ImageGenerationState>(createImageGenerationState);

  const handleSubmit = (prompt: string, size: ImageSize): void => {
    setState((previous) => startImageGeneration(previous));
    void Promise.resolve()
      .then(() => generate({ prompt, size }))
      .then((result) => setState((previous) => completeImageGeneration(previous, result)))
      .catch((failure: unknown) => setState((previous) => failImageGeneration(previous, failure)));
  };

  return (
    <UiImagesScreen
      hasKey={hasKey}
      onSubmit={handleSubmit}
      state={state}
      testMode={testMode}
    />
  );
}
