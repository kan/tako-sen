import { gameUrl, iconUrl, otherGames } from "kan-game/games";

/**
 * The other games on kan-game.app, for the 「ほかのゲーム」 row
 * (DESIGN.md 19). The list comes from the `kan-game` package and is not
 * copied here: a game added to kan-game.app shows up once the package is
 * upgraded.
 */
export interface OtherGameLink {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The game's top page, in the environment of this page. */
  readonly href: string;
  /** A data: URL: no other origin is read, so it shows offline too. */
  readonly icon: string;
}

/**
 * The games other than TAKO-SEN, in the portal's order. A page on a
 * production host links to production; dev and local pages link to dev.
 */
export function otherGameLinks(
  host = new URL(window.location.href).hostname,
): readonly OtherGameLink[] {
  return otherGames("tako-sen").map((game) => ({
    id: game.id,
    title: game.title,
    description: game.description,
    href: gameUrl(game, host),
    icon: iconUrl(game),
  }));
}
