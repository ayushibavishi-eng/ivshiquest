import type { Metadata } from "next";
import { PilotLearnerDetailScreen } from "@/features/pilot";

export const metadata: Metadata = {
  title: "Pilot learner",
  robots: { index: false, follow: false },
};

type PilotLearnerPageProps = {
  params: Promise<{ learnerId: string }>;
};

export default async function PilotLearnerPage({
  params,
}: PilotLearnerPageProps) {
  const { learnerId } = await params;
  return (
    <PilotLearnerDetailScreen learnerId={decodeURIComponent(learnerId)} />
  );
}
