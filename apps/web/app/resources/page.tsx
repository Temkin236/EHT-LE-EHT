"use client";

import { useEhitApp } from "@/src/components/AppShell";
import { CrisisView } from "@/src/components/CrisisView";

export default function ResourcesPage() {
  const { lang } = useEhitApp();
  return <CrisisView lang={lang} />;
}
