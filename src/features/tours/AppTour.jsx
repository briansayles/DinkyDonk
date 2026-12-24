/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { useEffect, useLayoutEffect, useState } from "react";

const steps = [
  {
    tab: "Tournaments",
    selector: '[data-tour="navigation"]',
    title: "Browser workspace",
    body: "Use these tabs to manage tournaments, configure global settings, or learn about DinkyDonk.",
  },
  {
    tab: "Tournaments",
    selector: '[data-tour="tournaments"]',
    title: "Create and run tournaments",
    body: "Create structures, edit payouts and blinds, export results, and open a tournament's timer or Tournament Director.",
  },
  {
    tab: "Settings",
    selector: '[data-tour="settings"]',
    title: "Configure the experience",
    body: "Set browser timer sharing, sounds, spoken announcements, and other app-wide settings. Voice and speech speed stay local to each timer browser.",
  },
  {
    tab: "About",
    selector: '[data-tour="about"]',
    title: "Help and feature overview",
    body: "Review supported features and project information here. Re-run this tour any time with the Take tour button.",
  },
];

export default function AppTour({ onNavigate, open, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [target, setTarget] = useState(null);
  const step = steps[stepIndex];

  useLayoutEffect(() => {
    if (!open) return undefined;
    onNavigate(step.tab);
    const frame = window.requestAnimationFrame(() => {
      const element = document.querySelector(step.selector);
      if (element) {
        element.scrollIntoView({ block: "nearest", inline: "nearest" });
        const rect = element.getBoundingClientRect();
        setTarget({
          top: Math.max(8, rect.top - 6),
          left: Math.max(8, rect.left - 6),
          width: Math.min(window.innerWidth - 16, rect.width + 12),
          height: Math.min(window.innerHeight - 16, rect.height + 12),
        });
      } else {
        setTarget(null);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [onNavigate, open, step]);

  useEffect(() => {
    if (!open) return undefined;
    const updateTarget = () => {
      const element = document.querySelector(step.selector);
      if (!element) return setTarget(null);
      const rect = element.getBoundingClientRect();
      setTarget({
        top: Math.max(8, rect.top - 6),
        left: Math.max(8, rect.left - 6),
        width: Math.min(window.innerWidth - 16, rect.width + 12),
        height: Math.min(window.innerHeight - 16, rect.height + 12),
      });
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" || event.key === "Enter") {
        setStepIndex((index) => Math.min(steps.length - 1, index + 1));
      }
      if (event.key === "ArrowLeft") {
        setStepIndex((index) => Math.max(0, index - 1));
      }
    };
    window.addEventListener("resize", updateTarget);
    window.addEventListener("scroll", updateTarget, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", updateTarget);
      window.removeEventListener("scroll", updateTarget, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, open, step]);

  useEffect(() => {
    if (open) setStepIndex(0);
  }, [open]);

  if (!open) return null;
  return <>
    <div className="app-tour-capture" onClick={onClose} aria-hidden="true" />
    <div
      className="app-tour-spotlight"
      style={target ?? {
        top: "12vh",
        left: "20vw",
        width: "60vw",
        height: "30vh",
      }}
    />
    <section
      className="app-tour-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-tour-title"
    >
      <p className="app-tour-progress">Step {stepIndex + 1} of {steps.length}</p>
      <h2 id="app-tour-title">{step.title}</h2>
      <p>{step.body}</p>
      <div className="app-tour-actions">
        <button type="button" onClick={onClose}>Skip tour</button>
        {stepIndex > 0 && <button
          type="button"
          onClick={() => setStepIndex((index) => index - 1)}
        >Back</button>}
        <button
          type="button"
          autoFocus
          onClick={() => {
            if (stepIndex === steps.length - 1) onClose();
            else setStepIndex((index) => index + 1);
          }}
        >{stepIndex === steps.length - 1 ? "Finish" : "Next"}</button>
      </div>
    </section>
  </>;
}
