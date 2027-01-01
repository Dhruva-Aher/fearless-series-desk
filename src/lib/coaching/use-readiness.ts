"use client";

import { useEffect, useMemo, useState } from "react";
import type { RolePools } from "@/lib/scenario/feasibility";
import { loadReadiness, poolFingerprint, saveReadiness, type ReadinessRecord } from "./readiness";

/** The coach's answers for one set of role pools, shared by every view that uses those pools. */
export function useReadiness(pools: RolePools) {
  const fingerprint = poolFingerprint(pools);
  const [answers, setAnswers] = useState<{ fingerprint: string; record: ReadinessRecord }>({ fingerprint: "", record: {} });
  useEffect(() => {
    setAnswers({ fingerprint, record: loadReadiness(window.localStorage, fingerprint) });
  }, [fingerprint]);
  // Answers given for other pools are never carried across.
  const record = useMemo(() => (answers.fingerprint === fingerprint ? answers.record : {}), [answers, fingerprint]);
  // Once the coach has answered anything, results follow the answers, including
  // taking the last one back.
  const [answered, setAnswered] = useState(false);
  // "Needs practice" champion-roles the applied plan is counting on.
  const [assumed, setAssumed] = useState<string[]>([]);

  const update = (next: ReadinessRecord) => {
    setAnswered(true);
    setAnswers({ fingerprint, record: next });
    setAssumed((keys) => keys.filter((key) => next[key] === "practice"));
    saveReadiness(window.localStorage, fingerprint, next);
  };

  return { record, answered: answered || Object.keys(record).length > 0, assumed, setAssumed, update };
}

export type CoachReadiness = ReturnType<typeof useReadiness>;
