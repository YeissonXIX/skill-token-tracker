'use client';

import React from 'react';
import { useServerInsertedHTML } from 'next/navigation';
import { AppRegistry } from 'react-native';

interface StyleSource {
  getStyleElement: () => React.ReactElement<{ dangerouslySetInnerHTML?: { __html: string } }>;
}

// Collects react-native-web styles during SSR and injects them into <head>.
// Next flushes several times while streaming, and the RNW sheet is cumulative, so each flush
// only emits the rules not sent yet (otherwise every chunk repeats the whole sheet).
export default function RnwRegistry({ children }: { children: React.ReactNode }) {
  const [state] = React.useState(() => {
    AppRegistry.registerComponent('Main', () => () => null);
    const source = (
      AppRegistry as unknown as { getApplication: (name: string) => StyleSource }
    ).getApplication('Main');
    return { source, sent: new Set<string>() };
  });

  useServerInsertedHTML(() => {
    const element = state.source.getStyleElement();
    const css = element.props.dangerouslySetInnerHTML?.__html ?? '';
    const fresh = css.split('\n').filter((line) => line.length > 0 && !state.sent.has(line));
    if (fresh.length === 0) return null;
    for (const line of fresh) state.sent.add(line);
    return <style id="react-native-stylesheet" dangerouslySetInnerHTML={{ __html: fresh.join('\n') }} />;
  });

  return <>{children}</>;
}
