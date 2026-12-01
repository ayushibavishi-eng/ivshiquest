"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants";
import {
  getPilotLearnerDirectoryEpoch,
  listPilotLearnerCards,
  seedPilotDemoDirectoryForDevelopment,
  subscribePilotLearnerDirectory,
  syncActiveLearnerIntoPilotDirectory,
  type PilotLearnerCard,
} from "@/services/pilot";

function formatLastSeen(iso: string | undefined): string {
  if (!iso) {
    return "No activity yet";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "No activity yet";
  }
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function PilotDashboardScreen() {
  const isClient = useIsClient();
  const epoch = useSyncExternalStore(
    subscribePilotLearnerDirectory,
    getPilotLearnerDirectoryEpoch,
    () => 0,
  );
  const [cards, setCards] = useState<PilotLearnerCard[] | null>(null);

  useEffect(() => {
    if (!isClient) {
      return;
    }
    // Sync profile → directory only after mount (never during render).
    // queueMicrotask avoids the sync-setState-in-effect lint while still
    // loading real cookie/localStorage learners on the client.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      syncActiveLearnerIntoPilotDirectory();
      setCards(listPilotLearnerCards());
    });
    return () => {
      cancelled = true;
    };
  }, [isClient, epoch]);

  function loadDemoSeeds() {
    seedPilotDemoDirectoryForDevelopment();
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal">
          Internal pilot
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Pilot Dashboard
        </h1>
        <p className="max-w-2xl text-base leading-7 text-ink-muted">
          See how each learner is learning. Progress stays isolated per child —
          Learner A never shares Discoveries, lessons, or mastery with Learner B.
        </p>
      </header>

      {!isClient || cards === null ? (
        <p className="text-ink-muted">Loading learners…</p>
      ) : cards.length === 0 ? (
        <section className="rounded-[1.4rem] bg-surface-muted/60 px-5 py-8">
          <h2 className="text-xl font-semibold text-ink">No learners yet</h2>
          <p className="mt-2 max-w-xl text-base leading-7 text-ink-muted">
            When a child completes onboarding in this browser, they appear here.
            {process.env.NODE_ENV !== "production"
              ? " You can also load clearly marked demo directory entries for layout checks — they are not real children and start with empty progress."
              : null}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {process.env.NODE_ENV !== "production" ? (
              <Button type="button" variant="brand" onClick={loadDemoSeeds}>
                Load demo learners (dev)
              </Button>
            ) : null}
            <ButtonLink href={ROUTES.student.onboarding} variant="ghost">
              Open child onboarding
            </ButtonLink>
          </div>
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {cards.map((card) => (
            <li
              key={card.learnerId}
              className="flex flex-col gap-4 rounded-[1.4rem] bg-[linear-gradient(160deg,#eef7f8_0%,#fffaf2_100%)] px-5 py-5"
            >
              <div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <h2 className="text-2xl font-semibold tracking-tight text-ink">
                    {card.displayName}
                  </h2>
                  {card.isDemoSeed ? (
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                      Demo
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  {card.grade ? `Grade ${card.grade}` : "Grade not set"} ·{" "}
                  {card.curriculumLabel}
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  {card.isActiveToday
                    ? "Active today"
                    : formatLastSeen(card.lastSeenAt)}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div>
                  <dt className="text-ink-muted">Discoveries</dt>
                  <dd className="font-semibold text-ink">
                    {card.discoveriesCompleted}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Lessons started</dt>
                  <dd className="font-semibold text-ink">{card.lessonsStarted}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Growing</dt>
                  <dd className="font-semibold text-ink">{card.lessonsGrowing}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Mastered</dt>
                  <dd className="font-semibold text-ink">{card.lessonsMastered}</dd>
                </div>
              </dl>

              <ButtonLink
                href={`${ROUTES.pilot.home}/${encodeURIComponent(card.learnerId)}`}
                variant="brand"
              >
                View learner
              </ButtonLink>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-ink-muted">
        Not shown in the child app.{" "}
        <Link href={ROUTES.student.home} className="text-teal underline">
          Back to student Home
        </Link>
      </p>
    </div>
  );
}
