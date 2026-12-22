type TTSPlayer = {
  init: () => void;
  play: (audioBuffer: ArrayBuffer, onended: () => void | null) => Promise<void>;
  stop: () => void;
};

export function createTTSPlayer(): TTSPlayer {
  let audioContext: AudioContext | null = null;
  let audioBufferSourceNode: AudioBufferSourceNode | null = null;

  const init = () => {
    stop();
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  };

  const play = async (audioBuffer: ArrayBuffer, onended: () => void | null) => {
    const context = audioContext;
    if (!context) return;
    const buffer = await context.decodeAudioData(audioBuffer);
    // A stop or a session switch may have closed the context while decoding.
    if (audioContext !== context) return;
    if (context.state !== "running") await context.resume();
    if (audioContext !== context) return;
    releaseSource();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = onended;
    source.start();
    audioBufferSourceNode = source;
  };

  const releaseSource = () => {
    if (audioBufferSourceNode) {
      audioBufferSourceNode.onended = null;
      audioBufferSourceNode.stop();
      audioBufferSourceNode.disconnect();
      audioBufferSourceNode = null;
    }
  };

  const stop = () => {
    releaseSource();
    const context = audioContext;
    audioContext = null;
    if (context && context.state !== "closed")
      void context.close().catch(() => {});
  };

  return { init, play, stop };
}
