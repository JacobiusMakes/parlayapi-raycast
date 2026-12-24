import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  BASE_URL,
  BestSide,
  CommandCenterGame,
  CommandCenterResponse,
  GameHit,
  OddsEvent,
  SearchResponse,
  dedupeGames,
  formatAmerican,
  getApiKey,
  findEvent,
  requestProblem,
} from "./api";

export default function SearchOddsCommand() {
  const [searchText, setSearchText] = useState("");
  const query = searchText.trim();

  const { isLoading, data, error } = useFetch<SearchResponse>(
    `${BASE_URL}/live/api/search?q=${encodeURIComponent(query)}&limit=25`,
    {
      execute: query.length >= 2,
      keepPreviousData: true,
    },
  );

  // Cached data can belong to an earlier query while a new request is pending
  // or after it fails. Only matching responses may create matchup actions.
  const results = query.length >= 2 && !error && data?.query === query ? data.results : undefined;
  const games = useMemo(() => (Array.isArray(results) ? dedupeGames(results) : []), [results]);
  let title = "Search sports odds";
  let description = "Enter at least two characters of a team name.";
  if (query.length >= 2) {
    if (error) {
      title = "Search unavailable";
      description = "The request failed. Try the search again.";
    } else if (Array.isArray(results)) {
      title = "No matching games in this response";
      description = "Try another team name. A team with no upcoming game, for example after its season, is not listed.";
    } else {
      title = isLoading ? "Searching for games…" : "Search results unavailable";
      description = isLoading ? "Matching games will appear here." : "Try the search again.";
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search a team or matchup, e.g. Celtics"
      onSearchTextChange={setSearchText}
      throttle
    >
      <List.EmptyView icon={Icon.MagnifyingGlass} title={title} description={description} />
      {games.map((game) => (
        <List.Item
          key={game.key}
          icon={Icon.LineChart}
          title={`${game.awayTeam} @ ${game.homeTeam}`}
          subtitle={game.sportTitle}
          accessories={game.commenceTime ? [{ date: game.commenceTime, tooltip: "Start time" }] : []}
          actions={
            <ActionPanel>
              <Action.Push icon={Icon.BullsEye} title="Show Best Lines" target={<GameLines game={game} />} />
              <Action.OpenInBrowser title="Open Live Dashboard" url={`${BASE_URL}/live`} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function GameLines({ game }: { game: GameHit }) {
  const apiKey = getApiKey();
  return apiKey ? <FullOddsBoard game={game} apiKey={apiKey} /> : <ConsensusBestLines game={game} />;
}

/** Keyless view: best available moneyline per side from the public live command center. */
function ConsensusBestLines({ game }: { game: GameHit }) {
  const { isLoading, data, error } = useFetch<CommandCenterResponse>(
    `${BASE_URL}/live/api/command_center?sport=${encodeURIComponent(game.sportKey)}&limit=50`,
  );

  const match = useMemo(
    () => (!error && Array.isArray(data?.games) ? findEvent(data.games, game) : undefined),
    [data, error, game],
  );

  const markdown = useMemo(() => {
    if (error || (data && !Array.isArray(data.games)))
      return "The public preview could not be loaded. Return to Search Odds and try again.";
    if (!data) return "Loading the public preview…";
    if (!match) {
      return [
        `# ${game.awayTeam} @ ${game.homeTeam}`,
        "",
        "The public preview has no unique match for this game. It holds at most 50 games of a sport, only those with recent moneyline prices.",
        "",
        "Add your own ParlayAPI key in the extension preferences to request available moneyline, spread and total odds. Coverage and account limits apply; see https://parlay-api.com/pricing.",
      ].join("\n");
    }
    return consensusMarkdown(match);
  }, [data, error, match, game]);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${game.awayTeam} @ ${game.homeTeam}`}
      markdown={markdown}
      metadata={
        match ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title={`${match.home_team} (home)`} text={sideSummary(match.best_home)} />
            <Detail.Metadata.Label title={`${match.away_team} (away)`} text={sideSummary(match.best_away)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Books in this preview" text={`${match.book_count}`} />
            <Detail.Metadata.Label title="Best vs worst gap" text={`${match.max_gap_cents} cents`} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {match && (
            <Action.OpenInBrowser
              title="Open Live Game Page"
              url={`${BASE_URL}/live/game/${encodeURIComponent(match.event_id)}`}
            />
          )}
          {match && (
            <Action.CopyToClipboard
              title="Copy Best Lines"
              content={`${match.away_team} @ ${match.home_team}: home ${sideSummary(match.best_home)}, away ${sideSummary(match.best_away)}`}
            />
          )}
          <Action.OpenInBrowser
            title="Create a ParlayAPI Account"
            url={`${BASE_URL}/signup?utm_source=raycast&utm_medium=extension&utm_campaign=raycast_team_search`}
            icon={Icon.Key}
          />
        </ActionPanel>
      }
    />
  );
}

function sideSummary(side: BestSide | null): string {
  return side ? `${formatAmerican(side.price)} at ${side.bookmaker}` : "Not available";
}

function consensusMarkdown(g: CommandCenterGame): string {
  const lines: string[] = [];
  lines.push(`# ${g.away_team} @ ${g.home_team}`);
  const start = new Date(g.commence_time);
  const when = Number.isNaN(start.getTime()) ? "" : ` · Starts ${start.toLocaleString()}`;
  lines.push(`${g.sport_title}${when}`);
  lines.push("");
  lines.push("## Best available moneyline");
  lines.push("");
  lines.push("| Side | Price | Book |");
  lines.push("| --- | --- | --- |");
  for (const [team, side] of [
    [g.home_team, g.best_home],
    [g.away_team, g.best_away],
  ] as const) {
    lines.push(
      side ? `| ${team} | **${formatAmerican(side.price)}** | ${side.bookmaker} |` : `| ${team} | Not available | |`,
    );
  }
  lines.push("");
  lines.push("## Moneyline by book");
  lines.push("");
  lines.push(`| Book | ${g.home_team} | ${g.away_team} |`);
  lines.push("| --- | --- | --- |");
  const homeByBook = new Map(g.best_home?.alternatives.map((a) => [a.bookmaker, a.price]));
  const awayByBook = new Map(g.best_away?.alternatives.map((a) => [a.bookmaker, a.price]));
  const books = Array.from(new Set([...homeByBook.keys(), ...awayByBook.keys()]));
  for (const book of books) {
    const h = homeByBook.get(book);
    const a = awayByBook.get(book);
    lines.push(
      `| ${book} | ${h === undefined ? "" : formatAmerican(h)} | ${a === undefined ? "" : formatAmerican(a)} |`,
    );
  }
  lines.push("");
  lines.push("Public preview quotes returned by ParlayAPI. Prices can change; coverage varies by event and bookmaker.");
  return lines.join("\n");
}

/** Keyed view: full pre-game odds board (h2h, spreads, totals) from /v1/sports/{sport}/odds. */
function FullOddsBoard({ game, apiKey }: { game: GameHit; apiKey: string }) {
  const { isLoading, data, error } = useFetch<OddsEvent[]>(
    `${BASE_URL}/v1/sports/${encodeURIComponent(game.sportKey)}/odds?markets=h2h,spreads,totals&oddsFormat=american&dateFormat=iso`,
    {
      headers: { "X-API-Key": apiKey },
      parseResponse: async (response) => {
        const body: unknown = await response.json().catch(() => undefined);
        if (!response.ok) throw new Error(requestProblem(response.status, body));
        return body as OddsEvent[];
      },
    },
  );

  const event = useMemo(() => (!error && Array.isArray(data) ? findEvent(data, game) : undefined), [data, error, game]);

  const markdown = useMemo(() => {
    if (error || (data && !Array.isArray(data))) {
      return [
        "The account odds board could not be loaded.",
        "",
        error?.message || "Check your connection and try again.",
      ].join("\n");
    }
    if (!data) return "Loading the account odds board…";
    if (!event) {
      return [
        `# ${game.awayTeam} @ ${game.homeTeam}`,
        "",
        "This odds board has no unique match for this game. It lists games that have not started yet.",
      ].join("\n");
    }
    return fullBoardMarkdown(event);
  }, [data, error, event, game]);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${game.awayTeam} @ ${game.homeTeam}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Documentation" url={`${BASE_URL}/docs`} />
          {error && <Action.OpenInBrowser title="See Plans and Credits" url={`${BASE_URL}/pricing`} />}
          {event && <Action.CopyToClipboard title="Copy Event ID" content={event.id} />}
        </ActionPanel>
      }
    />
  );
}

function fullBoardMarkdown(e: OddsEvent): string {
  const lines: string[] = [];
  lines.push(`# ${e.away_team} @ ${e.home_team}`);
  const start = new Date(e.commence_time);
  if (!Number.isNaN(start.getTime())) lines.push(`Starts ${start.toLocaleString()}`);

  const sections: { key: string; title: string }[] = [
    { key: "h2h", title: "Moneyline" },
    { key: "spreads", title: "Spread" },
    { key: "totals", title: "Total" },
  ];

  for (const section of sections) {
    const rows: string[] = [];
    const headerCols = Array.from(
      new Set(
        (e.bookmakers ?? []).flatMap((book) =>
          (book.markets ?? [])
            .filter((market) => market.key === section.key)
            .flatMap((market) => market.outcomes.map((outcome) => outcome.name)),
        ),
      ),
    );
    for (const book of e.bookmakers ?? []) {
      const market = (book.markets ?? []).find((m) => m.key === section.key);
      if (!market || market.outcomes.length === 0) continue;
      const cells = headerCols.map((name) => {
        const o = market.outcomes.find((x) => x.name === name);
        if (!o) return "Not available";
        const point = o.point !== undefined ? `${o.point > 0 && section.key === "spreads" ? "+" : ""}${o.point} ` : "";
        return `${point}${formatAmerican(o.price)}`;
      });
      rows.push(`| ${book.title} | ${cells.join(" | ")} |`);
    }
    if (rows.length > 0 && headerCols.length > 0) {
      lines.push("");
      lines.push(`## ${section.title}`);
      lines.push("");
      lines.push(`| Book | ${headerCols.join(" | ")} |`);
      lines.push(`| --- | ${headerCols.map(() => "---").join(" | ")} |`);
      lines.push(...rows);
    }
  }

  return lines.join("\n");
}
