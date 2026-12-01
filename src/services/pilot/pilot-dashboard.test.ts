import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  __replaceCurriculumProgressEntriesForTests,
  __resetCurriculumProgressCacheForTests,
  curriculumProgressKey,
  raiseCurriculumProgress,
} from "@/services/curriculum/progress";
import {
  __replacePilotLearnerDirectoryForTests,
  getPilotLearnerDetail,
  listPilotLearnerCards,
  upsertPilotLearnerDirectoryEntry,
} from "@/services/pilot";
import {
  DISCOVERY_COMPLETED_COOKIE,
  DISCOVERY_RECENT_COOKIE,
  discoveryHistoryCookieName,
} from "@/services/discovery/history-codec";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

describe("Pilot Dashboard learner isolation", () => {
  afterEach(() => {
    __replaceCurriculumProgressEntriesForTests({});
    __resetCurriculumProgressCacheForTests();
    __replacePilotLearnerDirectoryForTests([]);
    // @ts-expect-error test cleanup
    delete globalThis.window;
    // @ts-expect-error test cleanup
    delete globalThis.document;
  });

  it("keeps Learner A progress only under Learner A", () => {
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error cookie jar unused here
    globalThis.document = { cookie: "" };

    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-aarav-pilot",
      displayName: "Aarav",
      curriculumId: "india-current",
      preferredGrade: 5,
    });
    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-maya-pilot",
      displayName: "Maya",
      curriculumId: "india-current",
      preferredGrade: 5,
    });

    raiseCurriculumProgress("equivalent-fractions", "mastered", {
      learnerId: "learner-aarav-pilot",
      grade: 5,
      subject: "math",
      curriculumId: "india-current",
    });
    raiseCurriculumProgress("english-sva-simple", "practiced", {
      learnerId: "learner-aarav-pilot",
      grade: 5,
      subject: "english",
      curriculumId: "india-current",
    });

    const aarav = getPilotLearnerDetail("learner-aarav-pilot");
    const maya = getPilotLearnerDetail("learner-maya-pilot");
    assert.ok(aarav);
    assert.ok(maya);

    assert.equal(aarav.snapshot.conceptsMastered, 1);
    assert.equal(aarav.snapshot.conceptsGrowing, 1);
    assert.ok(
      aarav.whatTheyLearned.some((row) => row.conceptId === "equivalent-fractions"),
    );
    assert.equal(maya.snapshot.conceptsMastered, 0);
    assert.equal(maya.snapshot.conceptsGrowing, 0);
    assert.equal(maya.whatTheyLearned.length, 0);
    assert.equal(maya.recentActivity[0]?.kind, "note");
  });

  it("does not mix grades for the same learner", () => {
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error cookie jar unused
    globalThis.document = { cookie: "" };

    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-grade-iso",
      displayName: "Riya",
      curriculumId: "india-current",
      preferredGrade: 6,
    });

    raiseCurriculumProgress("equivalent-fractions", "mastered", {
      learnerId: "learner-grade-iso",
      grade: 5,
      subject: "math",
      curriculumId: "india-current",
    });
    raiseCurriculumProgress("science-plants-photosynthesis", "practiced", {
      learnerId: "learner-grade-iso",
      grade: 6,
      subject: "science",
      curriculumId: "india-current",
    });

    const detail = getPilotLearnerDetail("learner-grade-iso");
    assert.ok(detail);
    assert.equal(detail.grade, 6);
    assert.ok(
      detail.whatTheyLearned.some(
        (row) =>
          row.conceptId === "equivalent-fractions" && row.grade === 5,
      ),
    );
    assert.ok(
      detail.whatTheyLearned.some(
        (row) =>
          row.conceptId === "science-plants-photosynthesis" && row.grade === 6,
      ),
    );
  });

  it("keeps India and USA curriculum progress separate", () => {
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error cookie jar unused
    globalThis.document = { cookie: "" };

    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-curr-iso",
      displayName: "Sam",
      curriculumId: "india-current",
      preferredGrade: 5,
    });

    raiseCurriculumProgress("equivalent-fractions", "mastered", {
      learnerId: "learner-curr-iso",
      grade: 5,
      subject: "math",
      curriculumId: "india-current",
    });
    raiseCurriculumProgress("equivalent-fractions", "started", {
      learnerId: "learner-curr-iso",
      grade: 5,
      subject: "math",
      curriculumId: "us",
    });

    const detail = getPilotLearnerDetail("learner-curr-iso");
    assert.ok(detail);
    assert.equal(detail.curriculumId, "india-current");
    assert.equal(detail.snapshot.conceptsMastered, 1);
    assert.equal(
      detail.whatTheyLearned.filter((row) => row.curriculumId === "india-current")
        .length,
      1,
    );
    assert.equal(
      detail.whatTheyLearned.filter((row) => row.curriculumId === "us").length,
      0,
    );

    const indiaKey = curriculumProgressKey(
      {
        learnerId: "learner-curr-iso",
        grade: 5,
        subject: "math",
        curriculumId: "india-current",
      },
      "equivalent-fractions",
    );
    const usKey = curriculumProgressKey(
      {
        learnerId: "learner-curr-iso",
        grade: 5,
        subject: "math",
        curriculumId: "us",
      },
      "equivalent-fractions",
    );
    assert.notEqual(indiaKey, usKey);
  });

  it("does not fabricate mastered learning for empty demo seeds", () => {
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error cookie jar unused
    globalThis.document = { cookie: "" };

    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-demo-empty",
      displayName: "Demo Empty",
      curriculumId: "india-current",
      preferredGrade: 5,
      isDemoSeed: true,
    });

    const cards = listPilotLearnerCards();
    assert.ok(cards.some((card) => card.learnerId === "learner-demo-empty"));
    const detail = getPilotLearnerDetail("learner-demo-empty");
    assert.ok(detail);
    assert.equal(detail.whatTheyLearned.length, 0);
    assert.equal(detail.snapshot.conceptsMastered, 0);
    assert.equal(detail.recentActivity[0]?.label, "No learning activity yet.");
  });

  it("lists two learners independently on the dashboard cards", () => {
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error cookie jar unused
    globalThis.document = { cookie: "" };

    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-card-a",
      displayName: "Asha",
      preferredGrade: 4,
    });
    upsertPilotLearnerDirectoryEntry({
      learnerId: "learner-card-b",
      displayName: "Kabir",
      preferredGrade: 7,
    });
    raiseCurriculumProgress("english-sva-simple", "mastered", {
      learnerId: "learner-card-a",
      grade: 4,
      subject: "english",
      curriculumId: "india-current",
    });

    const cards = listPilotLearnerCards();
    const asha = cards.find((card) => card.learnerId === "learner-card-a");
    const kabir = cards.find((card) => card.learnerId === "learner-card-b");
    assert.ok(asha);
    assert.ok(kabir);
    assert.equal(asha.lessonsMastered, 1);
    assert.equal(kabir.lessonsMastered, 0);
  });

  it("does not report explored lessons or shown-only discoveries as learned", () => {
    const learnerId = "learner-honest-activity";
    // @ts-expect-error jsdom-less harness
    globalThis.window = { localStorage: memoryStorage() };
    // @ts-expect-error minimal cookie jar
    globalThis.document = {
      cookie: [
        `${discoveryHistoryCookieName(DISCOVERY_RECENT_COOKIE, learnerId)}=discovery-birds-wires,discovery-shown-only`,
        `${discoveryHistoryCookieName(DISCOVERY_COMPLETED_COOKIE, learnerId)}=discovery-birds-wires`,
      ].join("; "),
    };

    upsertPilotLearnerDirectoryEntry({
      learnerId,
      displayName: "Isha",
      curriculumId: "india-current",
      preferredGrade: 5,
    });
    raiseCurriculumProgress("equivalent-fractions", "started", {
      learnerId,
      grade: 5,
      subject: "math",
      curriculumId: "india-current",
    });

    const detail = getPilotLearnerDetail(learnerId);
    assert.ok(detail);
    assert.equal(detail.whatTheyLearned.length, 0);
    assert.ok(
      detail.needsPractice.some((row) => row.conceptId === "equivalent-fractions"),
    );

    const discoveryItems = detail.recentActivity.filter(
      (item) => item.kind === "discovery",
    );
    assert.deepEqual(
      discoveryItems.map((item) => item.id),
      ["discovery-discovery-birds-wires"],
    );
    assert.ok(
      detail.recentActivity.some(
        (item) => item.kind === "lesson" && item.id === "lesson-equivalent-fractions",
      ),
    );
  });
});
