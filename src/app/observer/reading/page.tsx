"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  PENDING_COORDINATES_KEY,
  PENDING_READING_KEY,
  type BirthCoordinates,
  type ReadingApplication,
} from "@/components/reading/DodecaReadingForm";

type CalculationResponse = {
  error?: string;
  reading?: Omit<ReadingApplication, "birthData">;
};

function isBirthCoordinates(value: unknown): value is BirthCoordinates {
  if (!value || typeof value !== "object") return false;
  const coordinates = value as Partial<BirthCoordinates>;
  return (
    typeof coordinates.date === "string" &&
    typeof coordinates.time === "string" &&
    typeof coordinates.location === "string" &&
    Boolean(
      coordinates.date.trim() &&
        coordinates.time.trim() &&
        coordinates.location.trim(),
    )
  );
}

export default function ObserverReadingPage() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const controller = new AbortController();

    async function calculate() {
      try {
        const stored = window.sessionStorage.getItem(PENDING_COORDINATES_KEY);
        const parsed: unknown = stored ? JSON.parse(stored) : null;
        if (!isBirthCoordinates(parsed)) {
          throw new Error(
            "No private birth coordinates were found for this session.",
          );
        }

        const response = await fetch("/api/reading/calculate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            birthDate: parsed.date,
            birthTime: parsed.time,
            birthLocation: parsed.location,
          }),
          signal: controller.signal,
        });
        const data = (await response.json()) as CalculationResponse;
        if (!response.ok || !data.reading) {
          throw new Error(
            data.error || "Your reading could not be calculated.",
          );
        }

        const application: ReadingApplication = {
          ...data.reading,
          birthData: parsed,
        };
        window.sessionStorage.setItem(
          PENDING_READING_KEY,
          JSON.stringify(application),
        );
        window.sessionStorage.removeItem(PENDING_COORDINATES_KEY);
        router.replace("/observer/reading/result");
      } catch (reason) {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error
            ? reason.message
            : "Your reading could not be calculated.",
        );
      }
    }

    void calculate();
    return () => controller.abort();
  }, [router]);

  if (error) {
    return (
      <main className="observer-processing is-error">
        <p>The field did not resolve.</p>
        <h1>Return to the Zero.</h1>
        <span>{error}</span>
        <Link href="/observer">Back to Zero</Link>
      </main>
    );
  }

  return (
    <main className="observer-processing" aria-live="polite">
      <div className="observer-processing-zero" aria-hidden="true">
        Ø
      </div>
      <p>Resolving your coordinates</p>
      <span>Date · time · place · House</span>
    </main>
  );
}
