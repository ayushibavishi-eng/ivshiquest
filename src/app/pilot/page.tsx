import type { Metadata } from "next";
import { PilotDashboardScreen } from "@/features/pilot";

export const metadata: Metadata = {
  title: "Pilot Dashboard",
  robots: { index: false, follow: false },
};

export default function PilotPage() {
  return <PilotDashboardScreen />;
}
