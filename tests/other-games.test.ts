import { GAMES } from "kan-game/games";
import { describe, expect, it } from "vitest";
import { otherGameLinks } from "../src/ui/other-games";

// Derived from the package, so that upgrading `kan-game` with a new game
// does not need this test changed.
const others = GAMES.filter((game) => game.id !== "tako-sen");

describe("otherGameLinks", () => {
  it("lists the other games in the portal's order, not TAKO-SEN itself", () => {
    const ids = otherGameLinks("tako.kan-game.app").map((game) => game.id);
    expect(ids).not.toContain("tako-sen");
    expect(ids).toEqual(others.map((game) => game.id));
    expect(ids).toContain("vegtab");
    expect(ids).toContain("nyoro-rin");
  });

  it("links to production from the production host", () => {
    expect(otherGameLinks("tako.kan-game.app").map((g) => g.href)).toEqual(
      others.map((game) => `https://${game.hosts.production}/`),
    );
    expect(otherGameLinks("tako.kan-game.app")[0].href).toBe(
      "https://vegtab.kan-game.app/",
    );
  });

  it.each(["tako-dev.kan-game.app", "localhost", "tako-sen.roji.localhost"])(
    "links to dev from %s",
    (host) => {
      expect(otherGameLinks(host).map((g) => g.href)).toEqual(
        others.map((game) => `https://${game.hosts.development}/`),
      );
      expect(otherGameLinks(host)[0].href).toBe(
        "https://vegtab-dev.kan-game.app/",
      );
    },
  );

  it("gives each icon as a data URL, so no other origin is read", () => {
    for (const game of otherGameLinks("tako.kan-game.app")) {
      expect(game.icon).toMatch(/^data:image\/svg\+xml,/);
      expect(game.title).not.toBe("");
      expect(game.description).not.toBe("");
    }
  });
});
