import { describe, expect, it } from "vitest";
import { createBo5TradeoffPlan } from "@/lib/data/demo-plan";
import { lockGame } from "./locks";
import { toggleGameChampion } from "./engine";
import { applyChampionSelection } from "./actions";
import { bo5TradeoffRolePools } from "@/lib/data/demo-plan";

function lockedGame5() {
  const pools = bo5TradeoffRolePools();
  const context = { c9Pools: pools.c9, opponentPools: pools.opponent };
  let state = createBo5TradeoffPlan();
  for (const gameIndex of [1, 2, 3, 4] as const) state = lockGame(state, gameIndex, context);
  return state;
}

describe("authoritative champion actions", () => {
  it("rejects a banned opponent Graves selection without changing the board", () => {
    let state = lockedGame5();
    state = toggleGameChampion(state, 5, "priorityBans", "graves");
    const result = applyChampionSelection(state, 5, "opponentPicks", "graves");
    expect(result.status).toBe("banned");
    expect(result.changed).toBe(false);
    expect(result.state).toBe(state);
    expect(result.explanation).toMatch(/banned/i);
  });

  it("applies Graves only when the opponent selection is legal", () => {
    const state = lockedGame5();
    const result = applyChampionSelection(state, 5, "opponentPicks", "graves");
    expect(result.status).toBe("applied");
    expect(result.changed).toBe(true);
    expect(result.state.games.find((game) => game.gameIndex === 5)?.opponentPicks).toContain("graves");
  });

  it("reports an already selected champion and leaves state unchanged", () => {
    const applied = applyChampionSelection(lockedGame5(), 5, "opponentPicks", "graves");
    const again = applyChampionSelection(applied.state, 5, "opponentPicks", "graves");
    expect(again.status).toBe("already-selected");
    expect(again.changed).toBe(false);
  });

  it("rejects spent, already owned, full, and repeated illegal selections", () => {
    let state = lockedGame5();
    state = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["graves"], opponentPicks: ["irelia", "kindred", "ryze", "caitlyn", "thresh"] }
        : game),
    };
    expect(applyChampionSelection(state, 5, "opponentPicks", "graves").status).toBe("unavailable");
    expect(applyChampionSelection(state, 5, "opponentPicks", "nidalee").status).toBe("team-full");
    const spent = applyChampionSelection(lockedGame5(), 5, "opponentPicks", "sejuani");
    expect(spent.status).toBe("spent");
    expect(spent.changed).toBe(false);
  });

  it("rejects a locked game", () => {
    const pools = bo5TradeoffRolePools();
    let state = lockedGame5();
    state = {
      ...state,
      games: state.games.map((game) => game.gameIndex === 5
        ? { ...game, plannedPicks: ["renekton", "graves", "leblanc", "aphelios", "lulu"], opponentPicks: ["irelia", "kindred", "ryze", "caitlyn", "thresh"] }
        : game),
    };
    state = lockGame(state, 5, { c9Pools: pools.c9, opponentPools: pools.opponent });
    const result = applyChampionSelection(state, 5, "opponentPicks", "viego");
    expect(result.status).toBe("locked");
    expect(result.changed).toBe(false);
  });
});
