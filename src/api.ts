import { getPreferenceValues } from "@raycast/api";
import { TEAM_ALIASES } from "./team-aliases";

export const BASE_URL = "https://parlay-api.com";

export function getApiKey(): string | undefined {
  // `Preferences` is the global type Raycast generates from package.json into
  // raycast-env.d.ts. Declaring a local copy shadowed it and would drift the
  // moment a preference is added or renamed in the manifest.
  const { apiKey } = getPreferenceValues<Preferences>();
  const trimmed = apiKey?.trim();
  return trimmed ? trimmed : undefined;
}

/** Format an American price integer with an explicit sign, e.g. 195 -> "+195". */
export function formatAmerican(price: number): string {
  return price > 0 ? `+${price}` : `${price}`;
}

const FIELD_LABELS: Record<string, string> = {
  bankroll: "Bankroll",
  odds: "Odds",
  win_prob: "Win Probability (a number between 0 and 1, such as 0.55)",
  original_stake: "Original Stake",
  original_odds: "Original Odds",
  hedge_odds: "Hedge Odds",
  true_prob: "True Probability (a number between 0 and 1, such as 0.55)",
  sharp_over_odds: "Sharp Side A Odds",
  sharp_under_odds: "Sharp Side B Odds",
  stake: "Stake",
  free_bet_usd: "Free Bet Amount",
  bet_odds: "Free Bet Odds",
};

/** What the API says went wrong, in words the user can act on. */
export function requestProblem(status: number, body: unknown): string {
  type Problem = {
    error?: string;
    message?: string;
    credits_reset_at?: string;
    errors?: { path?: string; message?: string }[];
  };
  const top = (body && typeof body === "object" ? body : {}) as Problem & { detail?: unknown };
  const detail: Problem =
    top.detail && typeof top.detail === "object"
      ? (top.detail as Problem)
      : { ...top, message: typeof top.detail === "string" ? top.detail : top.message };
  const code = detail.error ?? "";

  if (["OUT_OF_USAGE_CREDITS", "CREDIT_LIMIT_REACHED", "INSUFFICIENT_CREDITS"].includes(code)) {
    const reset = detail.credits_reset_at ? ` Credits reset on ${detail.credits_reset_at.slice(0, 10)} (UTC).` : "";
    return `This account is out of ParlayAPI credits.${reset} Plans: ${BASE_URL}/pricing. Remove the key in the extension preferences to use the public preview.`;
  }
  if (status === 401) {
    return "ParlayAPI did not accept this key. Check it in the extension preferences, or remove it to use the public preview.";
  }
  if (status === 429) return "Too many requests at once. Wait a moment and try again.";
  if (Array.isArray(detail.errors) && detail.errors.length > 0) {
    return detail.errors
      .map((e) => {
        const field = e.path?.split(".").pop() ?? "";
        return `${FIELD_LABELS[field] ?? field}: ${e.message ?? "invalid value"}`;
      })
      .join(". ");
  }
  return detail.message ?? `ParlayAPI answered with status ${status}.`;
}

/** Exact spelling normalization, also used for the explicit alias lookup. */
export function normalizeTeam(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const aliasesBySport = new Map(
  Object.entries(TEAM_ALIASES).map(([sport, teams]) => [
    sport,
    new Map(
      teams.flatMap(([canonical, ...aliases]) =>
        [canonical, ...aliases].map((alias) => [normalizeTeam(alias), canonical] as const),
      ),
    ),
  ]),
);

export function canonicalTeam(name: string, sportKey: string): string {
  return aliasesBySport.get(sportKey)?.get(normalizeTeam(name)) ?? name;
}

function teamIdentity(name: string, sportKey: string): string {
  return normalizeTeam(canonicalTeam(name, sportKey));
}

export interface SearchResult {
  type: string;
  sport_key: string;
  sport_title: string;
  home_team: string;
  away_team: string;
  commence_time?: string;
  player?: string;
}

export interface SearchResponse {
  query: string;
  count: number;
  results: SearchResult[];
}

export interface GameHit {
  key: string;
  sportKey: string;
  sportTitle: string;
  homeTeam: string;
  awayTeam: string;
  commenceTime?: Date;
}

/** Alias rows are one event only when sport, both teams and kickoff agree. */
export function dedupeGames(results: SearchResult[]): GameHit[] {
  const byKey = new Map<string, GameHit>();
  for (const r of results) {
    if (r.type !== "game" || !r.home_team || !r.away_team) continue;
    const commence = parseCommence(r.commence_time);
    const key = JSON.stringify([
      r.sport_key,
      teamIdentity(r.home_team, r.sport_key),
      teamIdentity(r.away_team, r.sport_key),
      commence?.toISOString() ?? r.commence_time ?? null,
    ]);
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        sportKey: r.sport_key,
        sportTitle: r.sport_title,
        homeTeam: canonicalTeam(r.home_team, r.sport_key),
        awayTeam: canonicalTeam(r.away_team, r.sport_key),
        commenceTime: commence,
      });
    }
  }
  // Search can list one game twice, under its league and under the bare sport
  // ("americanfootball"). Only the league row finds its lines, so keep that one.
  const games = Array.from(byKey.values());
  return games.filter(
    (game) =>
      !games.some(
        (league) =>
          league.sportKey.startsWith(`${game.sportKey}_`) &&
          league.commenceTime?.getTime() === game.commenceTime?.getTime() &&
          teamIdentity(game.homeTeam, league.sportKey) === teamIdentity(league.homeTeam, league.sportKey) &&
          teamIdentity(game.awayTeam, league.sportKey) === teamIdentity(league.awayTeam, league.sportKey),
      ),
  );
}

function parseCommence(value?: string): Date | undefined {
  if (!value) return undefined;
  const iso = value.trim().replace(" ", "T");
  // API timestamps without an offset are UTC, independent of the user's zone.
  const zoned = iso.includes("T") && !/(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso + "Z" : iso;
  const d = new Date(zoned);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** The keyless and own-key views must resolve the same selected fixture. */
export function findEvent<T extends { sport_key: string; home_team: string; away_team: string; commence_time: string }>(
  events: T[],
  target: GameHit,
): T | undefined {
  const home = teamIdentity(target.homeTeam, target.sportKey);
  const away = teamIdentity(target.awayTeam, target.sportKey);
  if (!home || !away) return undefined;
  const matches = events.filter(
    (event) =>
      event.sport_key === target.sportKey &&
      teamIdentity(event.home_team ?? "", event.sport_key) === home &&
      teamIdentity(event.away_team ?? "", event.sport_key) === away &&
      (!target.commenceTime || parseCommence(event.commence_time)?.getTime() === target.commenceTime.getTime()),
  );
  // An undated search hit cannot choose arbitrarily between repeat fixtures.
  return matches.length === 1 ? matches[0] : undefined;
}

export interface BookQuote {
  bookmaker: string;
  price: number;
  age_s: number;
}

export interface BestSide {
  bookmaker: string;
  price: number;
  age_s: number;
  range_cents: number;
  alternatives: BookQuote[];
}

export interface CommandCenterGame {
  event_id: string;
  sport_key: string;
  sport_title: string;
  home_team: string;
  away_team: string;
  commence_time: string;
  book_count: number;
  best_home: BestSide | null;
  best_away: BestSide | null;
  max_gap_cents: number;
}

export interface CommandCenterResponse {
  as_of_ms: number;
  games: CommandCenterGame[];
}

export interface OddsOutcome {
  name: string;
  price: number;
  point?: number;
}

export interface OddsMarket {
  key: string;
  outcomes: OddsOutcome[];
}

export interface OddsBookmaker {
  key: string;
  title: string;
  last_update: string;
  markets: OddsMarket[];
}

export interface OddsEvent {
  id: string;
  sport_key: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: OddsBookmaker[];
}
