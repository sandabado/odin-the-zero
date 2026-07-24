"use client";

import { useEffect, useRef } from "react";

type VoidPhase = "void" | "playing" | "revealing" | "form" | "departing";

type Particle = {
  angle: number;
  distance: number;
  drift: number;
  radius: number;
  opacity: number;
};

function seededRandom(seedValue: number) {
  let seed = seedValue;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function VoidCanvas({
  audioLevel,
  phase,
}: {
  audioLevel: number;
  phase: VoidPhase;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioLevelRef = useRef(audioLevel);
  const phaseRef = useRef(phase);

  useEffect(() => {
    audioLevelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const random = seededRandom(13051984);
    const particleCount = reducedMotion ? 28 : 88;
    const particles: Particle[] = Array.from(
      { length: particleCount },
      () => ({
        angle: random() * Math.PI * 2,
        distance: 0.12 + random() * 0.88,
        drift: 0.000015 + random() * 0.000035,
        radius: 0.35 + random() * 1.3,
        opacity: 0.12 + random() * 0.52,
      }),
    );

    let width = 1;
    let height = 1;
    let animationFrame = 0;
    const startedAt = performance.now();

    const resize = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const draw = (time: number) => {
      const elapsed = time - startedAt;
      const level = audioLevelRef.current;
      const currentPhase = phaseRef.current;
      const active =
        currentPhase === "playing" || currentPhase === "revealing";
      const form = currentPhase === "form";
      const centerX = width / 2;
      const centerY = height * (form ? 0.31 : 0.48);
      const maxRadius = Math.min(width, height) * (form ? 0.2 : 0.31);
      const breath = reducedMotion
        ? 1
        : 1 + Math.sin(elapsed * 0.00062) * 0.035;
      const energy = active ? 0.36 + level * 1.2 : form ? 0.14 : 0.03;

      context.clearRect(0, 0, width, height);
      const background = context.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        Math.max(width, height) * 0.72,
      );
      background.addColorStop(
        0,
        `rgba(49, 19, 74, ${0.045 + energy * 0.06})`,
      );
      background.addColorStop(0.38, "rgba(9, 4, 14, 0.4)");
      background.addColorStop(1, "rgba(0, 0, 0, 1)");
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);

      context.save();
      context.globalCompositeOperation = "screen";
      particles.forEach((particle, index) => {
        const orbit =
          particle.angle +
          (reducedMotion ? 0 : elapsed * particle.drift * (index % 2 ? 1 : -1));
        const radius =
          maxRadius *
          particle.distance *
          breath *
          (1 + level * 0.08 * Math.sin(index + elapsed * 0.001));
        const x = centerX + Math.cos(orbit) * radius * 1.7;
        const y = centerY + Math.sin(orbit) * radius;
        context.beginPath();
        context.arc(x, y, particle.radius + level * 0.7, 0, Math.PI * 2);
        context.fillStyle = `rgba(174, 126, 255, ${
          particle.opacity * (0.16 + energy)
        })`;
        context.fill();
      });

      const ringCount = active ? 6 : form ? 4 : 2;
      for (let index = 0; index < ringCount; index += 1) {
        const cycle = reducedMotion
          ? index / ringCount
          : (elapsed * (0.000045 + index * 0.000002) + index / ringCount) % 1;
        const radius =
          (18 + cycle * maxRadius) * breath * (1 + level * 0.16);
        context.beginPath();
        context.arc(centerX, centerY, radius, 0, Math.PI * 2);
        context.strokeStyle = `rgba(${
          index % 2 === 0 ? "139, 86, 220" : "192, 112, 82"
        }, ${(1 - cycle) * (0.045 + energy * 0.15)})`;
        context.lineWidth = 0.6 + level * 1.1;
        context.stroke();
      }

      const coreRadius =
        (active ? 12 : form ? 7 : 3) * breath * (1 + level * 0.9);
      const core = context.createRadialGradient(
        centerX,
        centerY,
        0,
        centerX,
        centerY,
        coreRadius * 8,
      );
      core.addColorStop(0, `rgba(236, 216, 255, ${0.12 + energy * 0.6})`);
      core.addColorStop(0.18, `rgba(143, 91, 255, ${0.08 + energy * 0.36})`);
      core.addColorStop(0.62, `rgba(177, 82, 50, ${energy * 0.09})`);
      core.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = core;
      context.beginPath();
      context.arc(centerX, centerY, coreRadius * 8, 0, Math.PI * 2);
      context.fill();
      context.restore();

      animationFrame = window.requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener("resize", resize);
    animationFrame = window.requestAnimationFrame(draw);
    return () => {
      window.removeEventListener("resize", resize);
      window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  return <canvas ref={canvasRef} className="void-canvas" aria-hidden="true" />;
}
