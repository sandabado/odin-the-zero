"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";

export type SilenceMode = "full" | "form";

export type SilenceEngineHandle = {
  start: () => void;
  stop: (fadeSeconds?: number) => void;
};

type EngineNodes = {
  analyser: AnalyserNode;
  context: AudioContext;
  master: GainNode;
  oscillators: OscillatorNode[];
};

type WebkitAudioWindow = Window &
  typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };

const FULL_GAIN = 0.15;
const FORM_GAIN = 0.06;

function rampGain(
  gain: AudioParam,
  context: AudioContext,
  target: number,
  seconds: number,
) {
  const now = context.currentTime;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(Math.max(gain.value, 0.0001), now);
  gain.exponentialRampToValueAtTime(Math.max(target, 0.0001), now + seconds);
}

export const SilenceEngine = forwardRef<
  SilenceEngineHandle,
  {
    mode: SilenceMode;
    onAudioLevel?: (level: number) => void;
  }
>(function SilenceEngine({ mode, onAudioLevel }, ref) {
  const engineRef = useRef<EngineNodes | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const levelCallbackRef = useRef(onAudioLevel);
  const modeRef = useRef(mode);
  const lastLevelEmitRef = useRef(0);

  useEffect(() => {
    levelCallbackRef.current = onAudioLevel;
  }, [onAudioLevel]);

  const clearStopTimer = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }, []);

  const destroyEngine = useCallback(() => {
    clearStopTimer();
    if (animationFrameRef.current !== null) {
      window.cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    const engine = engineRef.current;
    engineRef.current = null;
    if (!engine) return;

    for (const oscillator of engine.oscillators) {
      try {
        oscillator.stop();
      } catch {
        // An oscillator can already be stopped during route teardown.
      }
      oscillator.disconnect();
    }
    void engine.context.close();
    levelCallbackRef.current?.(0);
  }, [clearStopTimer]);

  const monitor = useCallback((analyser: AnalyserNode) => {
    const data = new Uint8Array(analyser.frequencyBinCount);

    const sample = (time: number) => {
      if (engineRef.current?.analyser !== analyser) return;
      analyser.getByteFrequencyData(data);
      const lowBinCount = Math.max(8, Math.floor(data.length * 0.08));
      let sum = 0;
      for (let index = 0; index < lowBinCount; index += 1) {
        sum += data[index];
      }

      if (time - lastLevelEmitRef.current >= 48) {
        const average = sum / lowBinCount / 255;
        levelCallbackRef.current?.(Math.min(1, average * 1.8));
        lastLevelEmitRef.current = time;
      }
      animationFrameRef.current = window.requestAnimationFrame(sample);
    };

    animationFrameRef.current = window.requestAnimationFrame(sample);
  }, []);

  const createEngine = useCallback(() => {
    if (engineRef.current) {
      clearStopTimer();
      void engineRef.current.context.resume();
      rampGain(
        engineRef.current.master.gain,
        engineRef.current.context,
        modeRef.current === "form" ? FORM_GAIN : FULL_GAIN,
        modeRef.current === "form" ? 3 : 1.5,
      );
      return;
    }

    const AudioContextClass =
      window.AudioContext ??
      (window as WebkitAudioWindow).webkitAudioContext;
    if (!AudioContextClass) return;

    const context = new AudioContextClass();
    const breath = context.createGain();
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const analyser = context.createAnalyser();
    const oscillators: OscillatorNode[] = [];

    breath.gain.value = 0.84;
    master.gain.value = 0.0001;
    filter.type = "lowpass";
    filter.frequency.value = 2100;
    filter.Q.value = 0.7;
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.9;

    const frequencies = [432, 648, 864, 1080];
    const layerGains = [0.52, 0.2, 0.11, 0.06];
    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;
      oscillator.detune.value = index % 2 === 0 ? -2 : 2;
      gain.gain.value = layerGains[index];
      oscillator.connect(gain);
      gain.connect(breath);
      oscillator.start();
      oscillators.push(oscillator);
    });

    const breathingOscillator = context.createOscillator();
    const breathingDepth = context.createGain();
    breathingOscillator.type = "sine";
    breathingOscillator.frequency.value = 0.1;
    breathingDepth.gain.value = 0.12;
    breathingOscillator.connect(breathingDepth);
    breathingDepth.connect(breath.gain);
    breathingOscillator.start();
    oscillators.push(breathingOscillator);

    breath.connect(master);
    master.connect(filter);
    filter.connect(analyser);
    analyser.connect(context.destination);

    engineRef.current = { analyser, context, master, oscillators };
    void context.resume();
    rampGain(
      master.gain,
      context,
      modeRef.current === "form" ? FORM_GAIN : FULL_GAIN,
      4,
    );
    monitor(analyser);
  }, [clearStopTimer, monitor]);

  const stopEngine = useCallback((fadeSeconds = 1.2) => {
    const engine = engineRef.current;
    if (!engine) return;
    clearStopTimer();
    rampGain(engine.master.gain, engine.context, 0.0001, fadeSeconds);
    stopTimerRef.current = window.setTimeout(
      destroyEngine,
      Math.ceil(fadeSeconds * 1000) + 80,
    );
  }, [clearStopTimer, destroyEngine]);

  useImperativeHandle(
    ref,
    () => ({
      start: createEngine,
      stop: stopEngine,
    }),
    [createEngine, stopEngine],
  );

  useEffect(() => {
    modeRef.current = mode;
    const engine = engineRef.current;
    if (!engine) return;
    rampGain(
      engine.master.gain,
      engine.context,
      mode === "form" ? FORM_GAIN : FULL_GAIN,
      mode === "form" ? 3 : 1.5,
    );
  }, [mode]);

  useEffect(
    () => () => {
      destroyEngine();
    },
    [destroyEngine],
  );

  return null;
});
