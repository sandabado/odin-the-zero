"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import {
  SilenceEngine,
  type SilenceEngineHandle,
} from "@/components/observer/SilenceEngine";
import { VoidCanvas } from "@/components/observer/VoidCanvas";
import { DodecaReadingForm } from "@/components/reading/DodecaReadingForm";

type Phase = "void" | "playing" | "revealing" | "form" | "departing";

export default function ObserverLanding() {
  const reducedMotion = useReducedMotion();
  const silenceEngineRef = useRef<SilenceEngineHandle>(null);
  const revealTimerRef = useRef<number | null>(null);
  const formTimerRef = useRef<number | null>(null);
  const skipTimerRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<Phase>("void");
  const [audioLevel, setAudioLevel] = useState(0);
  const [skipVisible, setSkipVisible] = useState(false);

  function clearSequenceTimers() {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (formTimerRef.current !== null) {
      window.clearTimeout(formTimerRef.current);
      formTimerRef.current = null;
    }
  }

  useEffect(() => {
    skipTimerRef.current = window.setTimeout(() => setSkipVisible(true), 3000);
    return () => {
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
      if (formTimerRef.current !== null) {
        window.clearTimeout(formTimerRef.current);
      }
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
      }
    };
  }, []);

  function beginThreshold() {
    if (phase !== "void") return;
    silenceEngineRef.current?.start();
    setPhase("playing");
    revealTimerRef.current = window.setTimeout(
      () => setPhase("revealing"),
      8000,
    );
    formTimerRef.current = window.setTimeout(() => setPhase("form"), 9500);
  }

  function skipThreshold() {
    clearSequenceTimers();
    silenceEngineRef.current?.stop(1.1);
    setPhase("form");
  }

  async function depart() {
    clearSequenceTimers();
    setPhase("departing");
    silenceEngineRef.current?.stop(0.9);
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 900);
    });
  }

  const thresholdIsVisible =
    phase === "void" || phase === "playing" || phase === "revealing";

  return (
    <main className="observer-zero" data-phase={phase}>
      <SilenceEngine
        ref={silenceEngineRef}
        mode={phase === "form" ? "form" : "full"}
        onAudioLevel={setAudioLevel}
      />
      <VoidCanvas phase={phase} audioLevel={audioLevel} />

      <div className="zero-grain" aria-hidden="true" />

      {thresholdIsVisible ? (
        <motion.section
          className="zero-threshold"
          initial={reducedMotion ? false : { opacity: 0, filter: "blur(14px)" }}
          animate={{ opacity: 1, filter: "blur(0px)" }}
          aria-label="The Zero threshold"
        >
          <p className="zero-system-mark">ØDIN / THE ZERO</p>

          {phase === "void" ? (
            <motion.button
              className="zero-play"
              type="button"
              aria-label="Begin the Zero"
              onClick={beginThreshold}
              animate={
                reducedMotion
                  ? undefined
                  : {
                      scale: [1, 1.055, 1],
                      boxShadow: [
                        "0 0 0 0 rgba(143, 91, 255, 0.05)",
                        "0 0 0 22px rgba(143, 91, 255, 0)",
                        "0 0 0 0 rgba(143, 91, 255, 0)",
                      ],
                    }
              }
              transition={{ duration: 4.8, ease: "easeInOut", repeat: Infinity }}
            >
              <span aria-hidden="true" />
            </motion.button>
          ) : null}

          {phase === "playing" ? (
            <motion.div
              className="zero-frequency"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 2.4 }}
            >
              <strong>432</strong>
              <span>Hz · Harmonic origin</span>
            </motion.div>
          ) : null}

          {phase === "revealing" ? (
            <motion.div
              className="zero-reveal"
              initial={
                reducedMotion
                  ? false
                  : { opacity: 0, scale: 0.92, filter: "blur(20px)" }
              }
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              transition={{ duration: reducedMotion ? 0 : 1.2 }}
            >
              <h1>The Zero</h1>
              <p>Before the first body, there is the witness.</p>
            </motion.div>
          ) : null}
        </motion.section>
      ) : null}

      {phase === "form" || phase === "departing" ? (
        <motion.section
          className="zero-form-stage"
          initial={
            reducedMotion
              ? false
              : { opacity: 0, y: 28, filter: "blur(16px)" }
          }
          animate={{
            opacity: phase === "departing" ? 0 : 1,
            y: 0,
            filter: "blur(0px)",
          }}
          transition={{ duration: reducedMotion ? 0 : 1.4, ease: "easeOut" }}
        >
          <div className="zero-form-heading">
            <span aria-hidden="true">Ø</span>
            <p>From silence, a fixed origin.</p>
          </div>
          <DodecaReadingForm onBeforeNavigate={depart} />
        </motion.section>
      ) : null}

      {skipVisible && thresholdIsVisible ? (
        <button className="zero-skip" type="button" onClick={skipThreshold}>
          Skip the threshold
        </button>
      ) : null}

      <p className="zero-audio-note" aria-live="polite">
        {phase === "void"
          ? "Sound begins only when you choose."
          : phase === "form"
            ? "The harmonic field continues softly."
            : phase === "departing"
              ? "Returning to silence."
              : "Harmonic field active."}
      </p>
    </main>
  );
}
