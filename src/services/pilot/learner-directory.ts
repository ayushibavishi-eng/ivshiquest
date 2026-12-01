import {
  DEFAULT_CURRICULUM_ID,
  resolveCurriculumId,
  type CurriculumId,
} from "@/domain/curriculum";
import type { Grade } from "@/domain/types";

export const PILOT_LEARNER_DIRECTORY_KEY = "ivshi-learner-directory";
const DIRECTORY_VERSION = 1;

export type PilotLearnerDirectoryEntry = {
  learnerId: string;
  displayName: string;
  curriculumId: CurriculumId;
  /** Last grade this learner used in this browser (grade cookie is global). */
  preferredGrade?: Grade;
  /** ISO timestamp of last known activity in this browser. */
  lastSeenAt?: string;
  /** True only for clearly marked development seeds — not real children. */
  isDemoSeed?: boolean;
};

type DirectoryDocument = {
  version: typeof DIRECTORY_VERSION;
  learners: PilotLearnerDirectoryEntry[];
};

function emptyDocument(): DirectoryDocument {
  return { version: DIRECTORY_VERSION, learners: [] };
}

let directoryEpoch = 0;
const directoryListeners = new Set<() => void>();

function notifyDirectoryListeners() {
  directoryEpoch += 1;
  for (const listener of directoryListeners) {
    listener();
  }
}

/** Subscribe to pilot directory writes (same-tab + storage). */
export function subscribePilotLearnerDirectory(onStoreChange: () => void) {
  directoryListeners.add(onStoreChange);
  if (typeof window !== "undefined") {
    const onStorage = (event: StorageEvent) => {
      if (event.key === PILOT_LEARNER_DIRECTORY_KEY || event.key === null) {
        onStoreChange();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      directoryListeners.delete(onStoreChange);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    directoryListeners.delete(onStoreChange);
  };
}

export function getPilotLearnerDirectoryEpoch() {
  return directoryEpoch;
}

function readDocument(): DirectoryDocument {
  if (typeof window === "undefined") {
    return emptyDocument();
  }
  try {
    const raw = window.localStorage.getItem(PILOT_LEARNER_DIRECTORY_KEY);
    if (!raw) {
      return emptyDocument();
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return emptyDocument();
    }
    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.learners)) {
      return emptyDocument();
    }
    const learners: PilotLearnerDirectoryEntry[] = [];
    for (const item of record.learners) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as Record<string, unknown>;
      if (
        typeof row.learnerId !== "string" ||
        row.learnerId.length < 3 ||
        typeof row.displayName !== "string" ||
        row.displayName.length < 1
      ) {
        continue;
      }
      learners.push({
        learnerId: row.learnerId,
        displayName: row.displayName,
        curriculumId: resolveCurriculumId(row.curriculumId, DEFAULT_CURRICULUM_ID),
        preferredGrade:
          typeof row.preferredGrade === "number" &&
          row.preferredGrade >= 4 &&
          row.preferredGrade <= 8
            ? (row.preferredGrade as Grade)
            : undefined,
        lastSeenAt:
          typeof row.lastSeenAt === "string" ? row.lastSeenAt : undefined,
        isDemoSeed: row.isDemoSeed === true,
      });
    }
    return { version: DIRECTORY_VERSION, learners };
  } catch {
    return emptyDocument();
  }
}

function writeDocument(document: DirectoryDocument) {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(
    PILOT_LEARNER_DIRECTORY_KEY,
    JSON.stringify(document),
  );
  notifyDirectoryListeners();
}

export function listPilotLearnerDirectory(): PilotLearnerDirectoryEntry[] {
  return [...readDocument().learners].sort((left, right) =>
    left.displayName.localeCompare(right.displayName),
  );
}

export function getPilotLearnerDirectoryEntry(
  learnerId: string,
): PilotLearnerDirectoryEntry | undefined {
  return readDocument().learners.find((row) => row.learnerId === learnerId);
}

export function upsertPilotLearnerDirectoryEntry(input: {
  learnerId: string;
  displayName: string;
  curriculumId?: CurriculumId;
  preferredGrade?: Grade;
  touchActivity?: boolean;
  isDemoSeed?: boolean;
}): PilotLearnerDirectoryEntry {
  const document = readDocument();
  const now = new Date().toISOString();
  const existingIndex = document.learners.findIndex(
    (row) => row.learnerId === input.learnerId,
  );
  const existing =
    existingIndex >= 0 ? document.learners[existingIndex] : undefined;
  // Profile writes may set curriculumId. Omit to preserve the existing
  // curriculum — progress events must not rewrite learner curriculum identity.
  const curriculumId =
    input.curriculumId !== undefined
      ? resolveCurriculumId(input.curriculumId, DEFAULT_CURRICULUM_ID)
      : (existing?.curriculumId ?? DEFAULT_CURRICULUM_ID);
  const next: PilotLearnerDirectoryEntry = {
    learnerId: input.learnerId,
    displayName: input.displayName,
    curriculumId,
    preferredGrade: input.preferredGrade ?? existing?.preferredGrade,
    lastSeenAt:
      input.touchActivity === false && existing
        ? existing.lastSeenAt
        : now,
    isDemoSeed: input.isDemoSeed ?? existing?.isDemoSeed ?? false,
  };

  if (existing) {
    const merged: PilotLearnerDirectoryEntry = {
      ...existing,
      ...next,
      lastSeenAt:
        input.touchActivity === false ? existing.lastSeenAt : now,
    };
    // Avoid write+notify when nothing changed — callers may sync during UI
    // setup, and notifying mid-render breaks client hydration.
    if (
      existing.displayName === merged.displayName &&
      existing.curriculumId === merged.curriculumId &&
      existing.preferredGrade === merged.preferredGrade &&
      existing.lastSeenAt === merged.lastSeenAt &&
      Boolean(existing.isDemoSeed) === Boolean(merged.isDemoSeed)
    ) {
      return existing;
    }
    document.learners[existingIndex] = merged;
  } else {
    document.learners.push(next);
  }
  writeDocument(document);
  return getPilotLearnerDirectoryEntry(input.learnerId) ?? next;
}

/**
 * Mark activity without changing curriculum identity.
 * Curriculum belongs on the learner profile, not on each progress write.
 */
export function touchPilotLearnerActivity(
  learnerId: string,
  extras?: { preferredGrade?: Grade },
) {
  const existing = getPilotLearnerDirectoryEntry(learnerId);
  if (!existing) {
    return;
  }
  upsertPilotLearnerDirectoryEntry({
    learnerId: existing.learnerId,
    displayName: existing.displayName,
    preferredGrade: extras?.preferredGrade ?? existing.preferredGrade,
    touchActivity: true,
    isDemoSeed: existing.isDemoSeed,
  });
}

/** Test/dev only: replace the directory document. */
export function __replacePilotLearnerDirectoryForTests(
  learners: PilotLearnerDirectoryEntry[],
) {
  writeDocument({ version: DIRECTORY_VERSION, learners });
}

/** Clearly marked development seeds — never treated as real children. */
export function seedPilotDemoDirectoryForDevelopment(): PilotLearnerDirectoryEntry[] {
  const seeds: PilotLearnerDirectoryEntry[] = [
    {
      learnerId: "learner-demo-aarav-pilot",
      displayName: "Aarav (demo)",
      curriculumId: DEFAULT_CURRICULUM_ID,
      preferredGrade: 5,
      lastSeenAt: undefined,
      isDemoSeed: true,
    },
    {
      learnerId: "learner-demo-maya-pilot",
      displayName: "Maya (demo)",
      curriculumId: DEFAULT_CURRICULUM_ID,
      preferredGrade: 6,
      lastSeenAt: undefined,
      isDemoSeed: true,
    },
  ];
  const document = readDocument();
  for (const seed of seeds) {
    if (!document.learners.some((row) => row.learnerId === seed.learnerId)) {
      document.learners.push(seed);
    }
  }
  writeDocument(document);
  return listPilotLearnerDirectory();
}
