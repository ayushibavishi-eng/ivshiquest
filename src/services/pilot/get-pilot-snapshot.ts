import type { CurriculumProgressState } from "@/domain/curriculum";
import {
  DEFAULT_CURRICULUM_ID,
  curriculumLabel,
  type CurriculumGrade,
  type CurriculumId,
} from "@/domain/curriculum";
import { SUBJECT_LABELS, type Subject } from "@/domain/types";
import { JOURNEY_STATUS_LABELS, type JourneyStatus } from "@/features/learning-journey/journey-status";
import { getCuriosityById } from "@/content/curiosity";
import { getCurriculumConcept, getCurriculumNodeTitle } from "@/content/curriculum";
import {
  listCurriculumProgressEntriesForLearner,
  type CurriculumProgressEntry,
} from "@/services/curriculum/progress";
import {
  readCompletedDiscoveryIdsForLearner,
  readRecentDiscoveryIdsForLearner,
} from "@/services/discovery/client-history";
import {
  getPilotLearnerDirectoryEntry,
  listPilotLearnerDirectory,
  type PilotLearnerDirectoryEntry,
  upsertPilotLearnerDirectoryEntry,
} from "@/services/pilot/learner-directory";
import { readLearnerProfile } from "@/services/student/learner-profile";
import { readLearnerGrade } from "@/services/student/learner-grade";
import { getActiveLearnerId } from "@/services/student/active-learner";

export type PilotLearningStatus = JourneyStatus;

export type PilotConceptProgressRow = {
  conceptId: string;
  title: string;
  subject: Subject;
  subjectLabel: string;
  grade: CurriculumGrade;
  curriculumId: CurriculumId;
  progress: CurriculumProgressState;
  status: PilotLearningStatus;
  statusLabel: string;
};

export type PilotActivityItem = {
  id: string;
  label: string;
  kind: "discovery" | "lesson" | "practice" | "mastery" | "note";
};

export type PilotLearnerCard = {
  learnerId: string;
  displayName: string;
  grade: CurriculumGrade | null;
  curriculumId: CurriculumId;
  curriculumLabel: string;
  lastSeenAt?: string;
  isActiveToday: boolean;
  isDemoSeed: boolean;
  discoveriesCompleted: number;
  lessonsStarted: number;
  lessonsGrowing: number;
  lessonsMastered: number;
};

export type PilotLearnerDetail = PilotLearnerCard & {
  snapshot: {
    discoveriesCompleted: number;
    lessonsCompleted: number;
    conceptsExplored: number;
    conceptsGrowing: number;
    conceptsMastered: number;
    practiceActivity: number;
    teachItReady: number;
  };
  bySubject: Record<Subject, PilotConceptProgressRow[]>;
  whatTheyLearned: PilotConceptProgressRow[];
  needsPractice: PilotConceptProgressRow[];
  recentActivity: PilotActivityItem[];
};

function progressToStatus(progress: CurriculumProgressState): PilotLearningStatus {
  if (progress === "mastered") {
    return "mastered";
  }
  if (progress === "practiced") {
    return "growing";
  }
  if (progress === "started") {
    return "exploring";
  }
  return "not_discovered";
}

function isSameLocalDay(iso: string | undefined, now = new Date()): boolean {
  if (!iso) {
    return false;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

function conceptTitle(conceptId: string): string {
  return (
    getCurriculumConcept(conceptId)?.title ??
    getCurriculumNodeTitle(conceptId) ??
    conceptId
  );
}

function toRow(entry: CurriculumProgressEntry): PilotConceptProgressRow {
  const status = progressToStatus(entry.state);
  return {
    conceptId: entry.conceptId,
    title: conceptTitle(entry.conceptId),
    subject: entry.subject,
    subjectLabel: SUBJECT_LABELS[entry.subject],
    grade: entry.grade,
    curriculumId: entry.curriculumId,
    progress: entry.state,
    status,
    statusLabel: JOURNEY_STATUS_LABELS[status],
  };
}

function preferGrade(
  entry: PilotLearnerDirectoryEntry | undefined,
  progress: CurriculumProgressEntry[],
): CurriculumGrade | null {
  if (entry?.preferredGrade) {
    return entry.preferredGrade;
  }
  const grades = [...new Set(progress.map((row) => row.grade))].sort(
    (a, b) => b - a,
  );
  return grades[0] ?? null;
}

function preferCurriculum(
  entry: PilotLearnerDirectoryEntry | undefined,
  progress: CurriculumProgressEntry[],
): CurriculumId {
  if (entry?.curriculumId) {
    return entry.curriculumId;
  }
  const fromProgress = progress[0]?.curriculumId;
  return fromProgress ?? DEFAULT_CURRICULUM_ID;
}

/**
 * Ensure the active browser profile is visible in the pilot directory.
 * Does not invent other learners.
 */
export function syncActiveLearnerIntoPilotDirectory() {
  const profile = readLearnerProfile();
  if (!profile || typeof window === "undefined") {
    return;
  }
  upsertPilotLearnerDirectoryEntry({
    learnerId: profile.learnerId,
    displayName: profile.displayName,
    curriculumId: profile.curriculumId,
    preferredGrade: readLearnerGrade(6),
    touchActivity: false,
  });
}

function buildCard(
  entry: PilotLearnerDirectoryEntry,
  progress: CurriculumProgressEntry[],
  discoveriesCompleted: number,
): PilotLearnerCard {
  const grade = preferGrade(entry, progress);
  const curriculumId = preferCurriculum(entry, progress);
  const scoped = progress.filter((row) => row.curriculumId === curriculumId);
  const lessonsStarted = scoped.filter((row) => row.state === "started").length;
  const lessonsGrowing = scoped.filter((row) => row.state === "practiced").length;
  const lessonsMastered = scoped.filter((row) => row.state === "mastered").length;

  return {
    learnerId: entry.learnerId,
    displayName: entry.displayName,
    grade,
    curriculumId,
    curriculumLabel: curriculumLabel(curriculumId),
    lastSeenAt: entry.lastSeenAt,
    isActiveToday: isSameLocalDay(entry.lastSeenAt),
    isDemoSeed: entry.isDemoSeed === true,
    discoveriesCompleted,
    lessonsStarted,
    lessonsGrowing,
    lessonsMastered,
  };
}

/**
 * Read-only card list. Does not write the directory — call
 * syncActiveLearnerIntoPilotDirectory() once on the client before reading
 * so profile cookies appear without notifying mid-render.
 */
export function listPilotLearnerCards(): PilotLearnerCard[] {
  const directory = listPilotLearnerDirectory();
  return directory.map((entry) => {
    const progress = listCurriculumProgressEntriesForLearner(entry.learnerId);
    const discoveries = readCompletedDiscoveryIdsForLearner(entry.learnerId);
    return buildCard(entry, progress, discoveries.length);
  });
}

export function getPilotLearnerDetail(
  learnerId: string,
): PilotLearnerDetail | undefined {
  let entry = getPilotLearnerDirectoryEntry(learnerId);
  if (!entry) {
    // Allow viewing an orphaned progress learnerId without inventing activity.
    const progressProbe = listCurriculumProgressEntriesForLearner(learnerId);
    if (progressProbe.length === 0) {
      return undefined;
    }
    entry = {
      learnerId,
      displayName: learnerId.startsWith("learner-")
        ? learnerId.replace(/^learner-/, "").slice(0, 24)
        : learnerId.slice(0, 24),
      curriculumId: preferCurriculum(undefined, progressProbe),
      preferredGrade: preferGrade(undefined, progressProbe) ?? undefined,
      isDemoSeed: false,
    };
  }

  const progress = listCurriculumProgressEntriesForLearner(learnerId);
  const curriculumId = preferCurriculum(entry, progress);
  const scoped = progress.filter((row) => row.curriculumId === curriculumId);
  const discoveriesCompleted = readCompletedDiscoveryIdsForLearner(learnerId);
  const recentDiscoveries = readRecentDiscoveryIdsForLearner(learnerId);
  const card = buildCard(entry, scoped, discoveriesCompleted.length);

  const rows = scoped.map(toRow);
  const bySubject: Record<Subject, PilotConceptProgressRow[]> = {
    math: [],
    science: [],
    english: [],
  };
  for (const row of rows) {
    bySubject[row.subject].push(row);
  }
  for (const subject of Object.keys(bySubject) as Subject[]) {
    bySubject[subject].sort((left, right) => {
      const rank = { mastered: 0, growing: 1, exploring: 2, not_discovered: 3, available: 4, coming_soon: 5 } as const;
      return (
        (rank[left.status] ?? 9) - (rank[right.status] ?? 9) ||
        left.title.localeCompare(right.title)
      );
    });
  }

  const touched = rows
    .filter((row) => row.progress !== "unvisited")
    .sort((left, right) => {
      const rank = { mastered: 0, practiced: 1, started: 2, unvisited: 3 } as const;
      return (
        rank[left.progress] - rank[right.progress] ||
        left.title.localeCompare(right.title)
      );
    });

  // Only practised or mastered concepts count as learned — merely opening a
  // lesson ("started") is still exploring and belongs under needsPractice.
  const whatTheyLearned = touched.filter(
    (row) => row.progress === "practiced" || row.progress === "mastered",
  );

  const needsPractice = rows.filter(
    (row) => row.progress === "started" || row.progress === "practiced",
  );

  // The recent list also records discoveries that were only shown on Home
  // (today's lock), so keep its ordering but report completed ones only.
  const completedSet = new Set(discoveriesCompleted);
  const recentActivity: PilotActivityItem[] = [];
  for (const id of [...recentDiscoveries].reverse()) {
    if (!completedSet.has(id)) {
      continue;
    }
    const discovery = getCuriosityById(id);
    recentActivity.push({
      id: `discovery-${id}`,
      kind: "discovery",
      label: discovery
        ? `Completed discovery: ${discovery.question}`
        : `Completed a discovery (${id})`,
    });
  }
  for (const row of touched.slice(0, 12)) {
    if (row.progress === "mastered") {
      recentActivity.push({
        id: `mastery-${row.conceptId}`,
        kind: "mastery",
        label: `Mastered ${row.title}`,
      });
    } else if (row.progress === "practiced") {
      recentActivity.push({
        id: `practice-${row.conceptId}`,
        kind: "practice",
        label: `Practised ${row.title}`,
      });
    } else if (row.progress === "started") {
      recentActivity.push({
        id: `lesson-${row.conceptId}`,
        kind: "lesson",
        label: `Explored ${row.title}`,
      });
    }
  }

  if (recentActivity.length === 0) {
    recentActivity.push({
      id: "empty",
      kind: "note",
      label: "No learning activity yet.",
    });
  }

  return {
    ...card,
    snapshot: {
      discoveriesCompleted: discoveriesCompleted.length,
      lessonsCompleted: scoped.filter((row) => row.state === "mastered").length,
      conceptsExplored: scoped.filter((row) => row.state === "started").length,
      conceptsGrowing: scoped.filter((row) => row.state === "practiced").length,
      conceptsMastered: scoped.filter((row) => row.state === "mastered").length,
      practiceActivity: scoped.filter(
        (row) => row.state === "practiced" || row.state === "mastered",
      ).length,
      teachItReady: scoped.filter((row) => row.state === "mastered").length,
    },
    bySubject,
    whatTheyLearned,
    needsPractice,
    recentActivity,
  };
}

export function ensurePilotDirectoryHasActiveOrDemo(): {
  cards: PilotLearnerCard[];
  seededDemo: boolean;
} {
  syncActiveLearnerIntoPilotDirectory();
  const cards = listPilotLearnerCards();
  return { cards, seededDemo: false };
}

export function getActivePilotLearnerId(): string {
  return getActiveLearnerId();
}
