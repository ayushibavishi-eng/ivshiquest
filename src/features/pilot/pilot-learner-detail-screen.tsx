"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ButtonLink } from "@/components/ui/button";
import { SUBJECTS, type Subject } from "@/domain/types";
import { ROUTES } from "@/lib/constants";
import {
  getCurriculumProgressEpoch,
  subscribeCurriculumProgress,
} from "@/services/curriculum";
import {
  getPilotLearnerDetail,
  getPilotLearnerDirectoryEpoch,
  subscribePilotLearnerDirectory,
  syncActiveLearnerIntoPilotDirectory,
  type PilotLearnerDetail,
} from "@/services/pilot";

type PilotLearnerDetailScreenProps = {
  learnerId: string;
};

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

function SubjectSection({
  subject,
  detail,
}: {
  subject: Subject;
  detail: PilotLearnerDetail;
}) {
  const rows = detail.bySubject[subject];
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold text-ink">
        {subject === "math" ? "Math" : subject === "science" ? "Science" : "English"}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-muted">No progress in this subject yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={`${row.conceptId}-${row.grade}`}
              className="flex items-baseline justify-between gap-3 rounded-xl bg-surface-muted/50 px-3 py-2"
            >
              <span className="text-sm font-medium text-ink">{row.title}</span>
              <span className="shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-teal">
                {row.statusLabel}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function subscribePilotDetail(onStoreChange: () => void) {
  const unsubDirectory = subscribePilotLearnerDirectory(onStoreChange);
  const unsubProgress = subscribeCurriculumProgress(onStoreChange);
  return () => {
    unsubDirectory();
    unsubProgress();
  };
}

function getPilotDetailEpoch() {
  return `${getPilotLearnerDirectoryEpoch()}:${getCurriculumProgressEpoch()}`;
}

export function PilotLearnerDetailScreen({
  learnerId,
}: PilotLearnerDetailScreenProps) {
  const isClient = useIsClient();
  const epoch = useSyncExternalStore(
    subscribePilotDetail,
    getPilotDetailEpoch,
    () => "0:0",
  );
  const [detail, setDetail] = useState<PilotLearnerDetail | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!isClient) {
      return;
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) {
        return;
      }
      syncActiveLearnerIntoPilotDirectory();
      setDetail(getPilotLearnerDetail(learnerId) ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [isClient, learnerId, epoch]);

  if (!isClient || detail === undefined) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 text-ink-muted">
        Loading learner…
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-8">
        <h1 className="text-2xl font-semibold text-ink">Learner not found</h1>
        <p className="text-ink-muted">
          No directory entry or stored progress for this learner id.
        </p>
        <ButtonLink href={ROUTES.pilot.home} variant="brand">
          Back to Pilot Dashboard
        </ButtonLink>
      </div>
    );
  }

  const emptyActivity =
    detail.recentActivity.length === 1 &&
    detail.recentActivity[0]?.kind === "note";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal">
          Pilot · Learner
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">
          {detail.displayName}
        </h1>
        <p className="text-base text-ink-muted">
          {detail.grade ? `Grade ${detail.grade}` : "Grade not set"} ·{" "}
          {detail.curriculumLabel}
          {detail.isDemoSeed ? " · Demo seed" : ""}
        </p>
        <p className="text-sm text-ink-muted">
          Last active: {formatLastSeen(detail.lastSeenAt)}
        </p>
      </header>

      <section className="rounded-[1.4rem] bg-[linear-gradient(160deg,#eef7f8_0%,#fffaf2_100%)] px-5 py-5">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">
          Learning snapshot
        </h2>
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {[
            ["Discoveries completed", detail.snapshot.discoveriesCompleted],
            ["Lessons completed", detail.snapshot.lessonsCompleted],
            ["Concepts explored", detail.snapshot.conceptsExplored],
            ["Concepts growing", detail.snapshot.conceptsGrowing],
            ["Concepts mastered", detail.snapshot.conceptsMastered],
            ["Practice activity", detail.snapshot.practiceActivity],
            ["Teach It ready", detail.snapshot.teachItReady],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="text-xl font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">
          What they learned
        </h2>
        {detail.whatTheyLearned.length === 0 ? (
          <p className="text-base text-ink-muted">
            Nothing practised or mastered yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detail.whatTheyLearned.map((row) => (
              <li
                key={`learned-${row.conceptId}-${row.grade}`}
                className="rounded-xl border border-teal/15 bg-canvas px-4 py-3"
              >
                <p className="font-semibold text-ink">✓ {row.title}</p>
                <p className="mt-1 text-sm text-ink-muted">{row.statusLabel}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-5">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">
          What they are learning
        </h2>
        {SUBJECTS.map((subject) => (
          <SubjectSection key={subject} subject={subject} detail={detail} />
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">
          Needs more practice
        </h2>
        {detail.needsPractice.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nothing marked as Exploring or Growing yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {detail.needsPractice.map((row) => (
              <li key={`need-${row.conceptId}`} className="text-sm text-ink">
                {row.title}{" "}
                <span className="text-ink-muted">· {row.statusLabel}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">
          Recent activity
        </h2>
        <ul className="flex flex-col gap-2">
          {detail.recentActivity.map((item) => (
            <li key={item.id} className="text-sm leading-6 text-ink">
              {emptyActivity ? item.label : `• ${item.label}`}
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-muted">
          Ask Ivshi chats are not stored yet, so questions do not appear here.
          Lesson chronology uses stored progress states (no fabricated
          timestamps).
        </p>
      </section>

      <div className="flex flex-wrap gap-3 pb-8">
        <ButtonLink href={ROUTES.pilot.home} variant="brand">
          All learners
        </ButtonLink>
        <Link href={ROUTES.student.home} className="text-sm text-teal underline">
          Student Home
        </Link>
      </div>
    </div>
  );
}
