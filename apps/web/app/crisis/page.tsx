"use client";

import React from "react";
import { useEhitApp } from "@/src/components/AppShell";
import { CrisisView } from "@/src/components/CrisisView";

export default function CrisisPage() {
  const { lang } = useEhitApp();
  return <CrisisView lang={lang} />;
}

