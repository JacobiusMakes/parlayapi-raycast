# Sports Odds for Raycast

**ParlayAPI account:** Free 1,000 credits a month, no card. Starter is $5 a month for 20,000 credits ([all plans](https://parlay-api.com/pricing)).

Search for a team on your Mac, choose a scheduled game and compare the moneyline quotes returned for each side. No key is needed: team search, the public moneyline preview and the four calculators work without an account.

## Run it on your Mac

You need macOS, [Raycast](https://www.raycast.com/), and Node.js 22.22.2 or newer with npm. The extension is not in the Raycast Store, so you load it from source. From Terminal:

```sh
git clone https://github.com/JacobiusMakes/parlayapi-raycast.git
cd parlayapi-raycast
npm ci
npm test
npm run dev
```

Leave the development command running, open Raycast and launch **Search Odds**. `npm run dev` does not return to the prompt; that is expected. For Raycast’s own development workflow, see its [extension guide](https://developers.raycast.com/basics/contribute-to-an-extension).

## Try a team search without a key

1. Enter `Celtics`. Choose a game by its two teams **and its scheduled start**. The search can return multiple entries for the same teams.
2. Open **Show Best Lines**. The public preview requests up to 50 games for that sport. Its selection may differ from the search results.
3. Check the team, price and bookmaker together. A side without a quote reads **Not available**, and **Copy Best Lines** keeps it that way.

A team with no upcoming game, for example after its season has ended, does not appear in the search. You can also [open the NBA preview in a browser](https://parlay-api.com/try). It samples up to five events and uses a different endpoint from the extension.

## Use your own account

Add your key to **Sports Odds → Preferences → ParlayAPI Key**. Opening a game then requests moneyline, spreads and totals for the selected sport and looks for the selected fixture in that response. Each time you open a game this way, the request costs 3 credits (three markets, one region). The board lists games that have not started. If the account is out of credits, the screen says so and when they reset. Book and market coverage varies by fixture. [Review plans and allowances](https://parlay-api.com/pricing) or [create a ParlayAPI account](https://parlay-api.com/signup?utm_source=github&utm_medium=extension_source&utm_campaign=raycast_team_search).

## Line Calculators

Open **Line Calculators** to compare Kelly fractions, hedge stakes, de-vig estimates or free bet conversion. They need no key and cost no credits. The command sends your entered numbers to ParlayAPI’s public calculator endpoints. Use American odds such as `-110` or decimal odds such as `1.91`, and give a probability as a number between 0 and 1. Results depend on the prices, stake and settlement assumptions you enter.

## Build a distribution copy

```sh
npm run build -- --output ./dist
```

This writes the command bundles to `dist`. The [source releases](https://github.com/JacobiusMakes/parlayapi-raycast/releases) include the TypeScript and its dependency lockfile. The [Raycast Store submission](https://github.com/raycast/extensions/pull/30580) was closed without being merged.

## Notes

- Odds data is informational only. This extension does not place bets and is not affiliated with any sportsbook.
- If sports betting is not legal where you live, use the data responsibly. If you or someone you know has a gambling problem, help is available (in the US, call or text 1-800-MY-RESET).
