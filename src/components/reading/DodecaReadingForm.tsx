"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BIRTH_PROFILE_STORAGE_KEY } from "@/lib/birth-profile";

export const PENDING_READING_KEY = "wholebody:pending-dodecanic-reading";
export const PENDING_COORDINATES_KEY = "wholebody:pending-birth-coordinates";

export type ReadingApplication = {
  house: number;
  houseName: string;
  element: string;
  archetype: string;
  pillar: string;
  confidence: number;
  confidenceLabel: string;
  birthData: {
    date: string;
    time: string;
    location: string;
  };
};

export type BirthCoordinates = ReadingApplication["birthData"];

export function DodecaReadingForm({
  onBeforeNavigate,
}: {
  onBeforeNavigate?: () => Promise<void> | void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [calculating, setCalculating] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const birthData = {
      date: String(form.get("birthDate") ?? ""),
      time: String(form.get("birthTime") ?? ""),
      location: String(form.get("birthLocation") ?? ""),
    };
    setError(null);
    setCalculating(true);

    try {
      window.sessionStorage.setItem(
        PENDING_COORDINATES_KEY,
        JSON.stringify(birthData),
      );
      window.sessionStorage.setItem(
        BIRTH_PROFILE_STORAGE_KEY,
        JSON.stringify({
          birthDate: birthData.date,
          birthTime: birthData.time,
          birthTimeKnown: true,
          birthPlace: birthData.location,
        }),
      );
      await onBeforeNavigate?.();
      router.push("/observer/reading");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Your coordinates could not be prepared.",
      );
      setCalculating(false);
    }
  }

  return (
    <form className="zero-birth-form" onSubmit={submit}>
      <p className="zero-form-kicker">The soul application</p>
      <h2>Enter your coordinates.</h2>
      <p className="zero-form-intro">
        Date, time, and place. The fixed point from which your Whole Body
        unfolds.
      </p>
      <label>
        <span>When were you born?</span>
        <input
          name="birthDate"
          type="date"
          required
          max={new Date().toISOString().slice(0, 10)}
        />
      </label>
      <label>
        <span>At what time?</span>
        <input name="birthTime" type="time" required />
      </label>
      <label>
        <span>Where?</span>
        <input
          name="birthLocation"
          placeholder="City, region, country"
          type="text"
          required
          maxLength={160}
          autoComplete="address-level2"
        />
      </label>
      <button disabled={calculating} type="submit">
        {calculating ? "Entering…" : "Enter"}
      </button>
      {error && (
        <p className="observer-form-error" role="alert">
          {error}
        </p>
      )}
      <small>Private in this browser · No email · No password</small>
    </form>
  );
}
