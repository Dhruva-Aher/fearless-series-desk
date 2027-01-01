"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { championName } from "@/lib/data/champions";
import {
  championRoles,
  exposure,
  MAX_PRACTICE_CANDIDATES,
  type ChampionRole,
  type Decision,
  type PlanOption,
} from "@/lib/coaching/preparation";
import type { Readiness, ReadinessRecord } from "@/lib/coaching/readiness";
import type { RolePools } from "@/lib/scenario/feasibility";
import type { RepairEdit } from "@/lib/strategy/apply-repair";
import type { Disruption } from "@/lib/strategy/stress";

const ANSWERS: { value: Readiness; label: string; on: string }[] = [
  { value: "ready", label: "Stage-ready", on: "border-ok text-ok" },
  { value: "practice", label: "Needs practice", on: "border-warn text-warn" },
  { value: "unplayable", label: "Can’t play", on: "border-danger text-danger" },
];

const KIND_LABEL: Record<PlanOption["kind"], string> = {
  keep: "Keep the plan",
  swap: "Change an earlier pick",
  practice: "Practise, same draft",
  "practice-swap": "Practise and change a pick",
};

const label = (c: ChampionRole) => `${championName(c.championId)} ${c.role}`;
const editText = (edit: RepairEdit) =>
  `G${edit.gameIndex} ${championName(edit.outgoingChampionId)} → ${championName(edit.incomingChampionId)}`;
const responseText = (set: Disruption[]) =>
  set.map((d) => `${d.kind} ${championName(d.championId)}`).join(" + ");

function actionText(option: PlanOption): string {
  const parts = [
    option.edit ? editText(option.edit) : null,
    option.prepared.length ? `practise ${option.prepared.map(label).join(" and ")}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", and ") : "Keep the current plan";
}

function resultText(option: PlanOption): string {
  if (!option.fieldable) return "Planned lineups cannot be fielded";
  return [
    `${option.breaking} of ${option.outcomes.length} responses break`,
    option.introduced.length ? `${option.introduced.length} newly possible ones break` : null,
    option.void ? `${option.void} no longer possible` : null,
  ].filter(Boolean).join(", ");
}

function remaining(decision: Decision): string[] {
  return [
    ...decision.universe.filter((_, i) => decision.best.outcomes[i] === "breaks"),
    ...decision.best.introduced,
  ].map(responseText);
}

function headline(decision: Decision): string {
  const { best, keep } = decision;
  if (!keep.fieldable && !best.fieldable) {
    return "No option here can be fielded. Change an answer below or widen the role pools.";
  }
  if (best.kind === "keep") {
    return exposure(keep) === 0
      ? "Keep the plan: none of the tested responses breaks it."
      : `No tested change helps. ${keep.breaking} of ${decision.universe.length} responses still break the plan.`;
  }
  return `${best.prepared.length ? "Conditional: " : "Change "}${actionText(best)}.`;
}

export function CoachDecision({
  decision,
  pools,
  shown,
  record,
  targetGame,
  searching,
  onChange,
}: {
  decision: Decision | null;
  pools: RolePools;
  /** The substitution on screen, whose champions the coach should confirm. */
  shown: RepairEdit | null;
  record: ReadinessRecord;
  targetGame: number;
  searching: boolean;
  onChange: (next: ReadinessRecord) => void;
}) {
  const [printHost, setPrintHost] = useState<HTMLElement | null>(null);
  useEffect(() => setPrintHost(document.body), []);

  const all = championRoles(pools);
  const relevant = new Set([
    ...(shown ? [shown.incomingChampionId, shown.outgoingChampionId] : []),
  ]);
  const asked = new Set([
    ...Object.keys(record),
    ...(decision?.unconfirmed.map((c) => c.key) ?? []),
    ...(decision?.best.prepared.map((c) => c.key) ?? []),
    ...all.filter((c) => relevant.has(c.championId)).map((c) => c.key),
  ]);
  const rows = all.filter((c) => asked.has(c.key));
  const others = all.filter((c) => !asked.has(c.key));

  // Up front: the role being changed, plus anything already answered or required.
  const changedRoles = new Set(all.filter((c) => c.championId === shown?.incomingChampionId).map((c) => c.role));
  const required = new Set([...Object.keys(record), ...(decision?.best.prepared.map((c) => c.key) ?? [])]);
  const isFirst = (c: ChampionRole) => required.has(c.key) || changedRoles.has(c.role);

  const answer = (key: string, value: Readiness | null) => {
    const next = { ...record };
    if (value) next[key] = value;
    else delete next[key];
    onChange(next);
  };

  const list = (items: ChampionRole[]) => (
    <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
      {items.map((c) => (
        <li key={c.key} className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="min-w-[7.5rem] font-semibold text-ink">{championName(c.championId)}, {c.role}</span>
          <span role="group" aria-label={`Readiness for ${championName(c.championId)}, ${c.role}`} className="flex flex-wrap gap-1">
            {ANSWERS.map((option) => {
              const active = record[c.key] === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  className={`touch-target border px-2 py-0.5 ${active ? `${option.on} font-semibold` : "border-line-strong text-ink"}`}
                  onClick={() => answer(c.key, active ? null : option.value)}
                >
                  {active ? "✓ " : ""}{option.label}
                </button>
              );
            })}
          </span>
        </li>
      ))}
    </ul>
  );

  const printHandoff = () => {
    const body = document.body;
    body.dataset.print = "handoff";
    window.addEventListener("afterprint", () => delete body.dataset.print, { once: true });
    window.print();
  };

  return (
    <div className="mt-3 border border-line px-3 py-2" data-testid="coach-decision">
      <h3 className="text-sm font-semibold text-ink">Can your players do it, and what should they prepare?</h3>

      {decision ? (
        <>
          <p className="mt-1 text-sm font-semibold text-cyan-ink" role="status">{headline(decision)}</p>
          <ul className="mt-1.5 grid gap-1 text-xs">
            {[decision.keep, ...decision.alternatives].map((option) => (
              <li key={option.kind} className={`flex flex-wrap justify-between gap-x-3 border-l-2 pl-2 ${option === decision.best || option.kind === decision.best.kind ? "border-cyan" : "border-line"}`}>
                <span className="text-ink">
                  <span className="font-semibold">{KIND_LABEL[option.kind]}</span>
                  {option.kind === "keep" ? "" : `: ${actionText(option)}`}
                </span>
                <span className="tabular-nums text-muted">{resultText(option)}</span>
              </li>
            ))}
          </ul>
          {remaining(decision).length > 0 && decision.best.fieldable ? (
            <p className="mt-1.5 text-xs text-ink">Still breaks Game {targetGame}: {remaining(decision).slice(0, 6).join("; ")}.</p>
          ) : null}
        </>
      ) : (
        <p className="mt-1 text-xs text-muted" role="status">
          {searching ? "Comparing your options…" : "Answer below, or run the search, to compare keeping, changing and practising."}
        </p>
      )}

      {list(rows.filter(isFirst))}
      {rows.some((c) => !isFirst(c)) ? (
        <details className="mt-2">
          <summary className="touch-target cursor-pointer py-1 text-xs font-semibold text-ink">
            {rows.filter((c) => !isFirst(c)).length} more champion-roles this depends on
          </summary>
          {list(rows.filter((c) => !isFirst(c)))}
        </details>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        {others.length > 0 ? (
          <label className="text-muted">
            Record another champion-role{" "}
            <select
              className="touch-target border border-line-strong bg-surface px-2 py-1 text-ink"
              value=""
              onChange={(event) => answer(event.target.value, "practice")}
            >
              <option value="">Choose, marks it “needs practice”</option>
              {others.map((c) => <option key={c.key} value={c.key}>{championName(c.championId)}, {c.role}</option>)}
            </select>
          </label>
        ) : null}
        {decision ? (
          <button type="button" className="touch-target border border-line-strong px-3 py-1.5 font-semibold text-ink" onClick={printHandoff}>
            Print coaching handoff
          </button>
        ) : null}
      </div>
      <p className="mt-1.5 text-xs text-muted">
        Your own assessment, stored in this browser for these role pools. Unanswered means unconfirmed, not ready.
        {decision?.unconfirmed.length ? ` The recommendation depends on ${decision.unconfirmed.length} unconfirmed: ${decision.unconfirmed.map(label).join(", ")}.` : ""}
        {decision?.skippedPractice ? ` Only the first ${MAX_PRACTICE_CANDIDATES} practice items were searched.` : ""}
        {" "}Practice is searched up to two champion-roles together.
      </p>

      {decision && printHost ? createPortal(
        <article className="handoff">
          <h1>Game {targetGame} preparation handoff</h1>
          <p>Hypothetical coaching exercise. Role pools and readiness are coach assumptions, not match data. Counts are tested opponent responses, not probabilities.</p>
          <h2>Decision</h2>
          <p><strong>{headline(decision)}</strong></p>
          <h2>Current plan</h2>
          <p>{resultText(decision.keep)}.</p>
          <ul>{decision.universe.filter((_, i) => decision.keep.outcomes[i] === "breaks").slice(0, 8).map((set) => <li key={responseText(set)}>{responseText(set)}</li>)}</ul>
          <h2>Options compared</h2>
          <ul>{[decision.keep, ...decision.alternatives].map((o) => <li key={o.kind}>{KIND_LABEL[o.kind]}: {o.kind === "keep" ? "" : `${actionText(o)}. `}{resultText(o)}.</li>)}</ul>
          <h2>Readiness required</h2>
          <ul>
            {decision.best.prepared.map((c) => <li key={c.key}>Practise {label(c)} before relying on this.</li>)}
            {decision.unconfirmed.map((c) => <li key={c.key}>Confirm {label(c)}.</li>)}
            {decision.best.prepared.length + decision.unconfirmed.length === 0 ? <li>Nothing further recorded as outstanding.</li> : null}
          </ul>
          <h2>Remaining risk</h2>
          <p>{remaining(decision).length ? remaining(decision).slice(0, 8).join("; ") : "None among the tested responses. Untested responses are not covered."}</p>
        </article>,
        printHost,
      ) : null}
    </div>
  );
}
