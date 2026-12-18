/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef } from 'react';

export default function App() {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const focusFrame = () => {
      iframeRef.current?.focus();
    };
    focusFrame();
    window.addEventListener('focus', focusFrame);
    return () => window.removeEventListener('focus', focusFrame);
  }, []);

  return (
    <main className="w-screen h-screen overflow-hidden bg-[#030508]">
      <iframe
        ref={iframeRef}
        src={`${import.meta.env.BASE_URL}echo-abyss.html`}
        title="ECHO ABYSS — 音波ステルスアクション"
        className="w-full h-full border-0 block bg-[#030508]"
        onLoad={() => iframeRef.current?.focus()}
      />
    </main>
  );
}
