/**
 * Pure statistics for the monthly recap e-mail ("The Mexico Monthly").
 * No database access here: lib/monthly-recap.ts fetches the rows and passes
 * them in, so this file can be run against a snapshot.
 * All clock times are Europe/Brussels. A "night" runs noon to noon, so a
 * session that goes past midnight counts as one night (same as "tonight").
 */

const TZ = "Europe/Brussels";

export const MONTHLY_COIN_AWARDS: Record<number, number> = {
  1: 20,
  2: 10,
  3: 5,
};

// ─── Input rows ────────────────────────────────────────────────

export interface RecapPlayer {
  id: string;
  name: string;
  user_id: string | null;
}

export interface RecapEvent {
  player_id: string;
  created_at: string;
  logged_by: string | null;
}

export interface RecapAdje {
  target_player_id: string;
  assigned_by_player_id: string;
  reason: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
}

export interface RecapBadgeAward {
  player_id: string;
  badge_name: string;
}

export interface RecapBadgeTier {
  name: string;
  threshold: number;
}

export interface RecapInput {
  /** Month start and end (end exclusive), ISO strings */
  start: string;
  end: string;
  yearMonth: string;
  players: RecapPlayer[];
  /** Every Mexico logged before `end` (all-time totals are derived from it) */
  events: RecapEvent[];
  /** Every adje ever assigned */
  adjes: RecapAdje[];
  /** Badges awarded during the month */
  badgeAwards: RecapBadgeAward[];
  /** The "mexico_alltime" badges, for "next badge" progress */
  allTimeBadgeTiers: RecapBadgeTier[];
  /** How many recaps were sent before this one */
  previousIssues: number;
}

// ─── Output ────────────────────────────────────────────────────

export interface Standing {
  playerId: string;
  name: string;
  count: number;
  prevCount: number;
  rank: number;
  /** "1", or "1=" when tied */
  rankLabel: string;
}

export interface NightStat {
  key: string; // evening date, yyyy-mm-dd
  label: string; // "13/11"
  weekday: string; // "Fri"
  count: number;
  first: string; // "22:45"
  last: string; // "04:53"
  byPlayer: { playerId: string; name: string; count: number; first: string; last: string }[];
}

export interface Brief {
  title: string;
  text: string;
}

export interface PersonalStats {
  playerId: string;
  name: string;
  count: number;
  rankLabel: string | null;
  prevCount: number;
  sharePct: number;
  nightsPlayed: number;
  bestNight: { count: number; when: string } | null;
  headToHead: { rival: string; won: number; lost: number } | null;
  allTime: number;
  nextBadge: { name: string; threshold: number; toGo: number } | null;
  coins: number;
}

export interface RecapStats {
  yearMonth: string;
  monthName: string; // "November"
  monthLabel: string; // "November 2026"
  prevMonthName: string; // "October"
  issueNumber: number;
  /** "Monday 1 December 2026": the 1st after the month */
  issueDate: string;
  total: number;
  prevTotal: number;
  standings: Standing[];
  nights: NightStat[];
  coinAwards: { playerId: string; name: string; rank: number; coins: number }[];
  headline: { kicker: string; title: string; standfirst: string };
  scoreboard: { name: string; count: number; note: string }[];
  topNight: { title: string; text: string } | null;
  briefs: Brief[];
  adjes: { title: string; text: string };
  yearRace: {
    title: string;
    rows: { playerId: string; name: string; count: number }[];
    note: string;
  };
  nextIssue: string;
}

// ─── Time helpers ──────────────────────────────────────────────

const partsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
}

function local(date: Date | string): LocalParts {
  const out: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(new Date(date))) {
    out[p.type] = p.value;
  }
  return {
    year: +out.year,
    month: +out.month,
    day: +out.day,
    hour: +out.hour,
    minute: +out.minute,
    weekday: out.weekday,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (p: LocalParts) => `${pad(p.hour)}:${pad(p.minute)}`;

/** Noon-to-noon night: the evening's local date */
function nightOf(date: string): LocalParts {
  return local(new Date(new Date(date).getTime() - 12 * 3600 * 1000));
}

/** Minutes since noon, so 04:53 sorts after 23:00 */
function minutesIntoNight(p: LocalParts): number {
  return ((p.hour + 12) % 24) * 60 + p.minute;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAY_LONG: Record<string, string> = {
  Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday",
  Fri: "Friday", Sat: "Saturday", Sun: "Sunday",
};

function nightName(n: { weekday: string; key: string }): string {
  const [, m, d] = n.key.split("-").map(Number);
  if (m === 10 && d === 31) return "Halloween";
  if (n.weekday === "Fri" && d === 13) return "Friday the 13th";
  return `${WEEKDAY_LONG[n.weekday]} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}

// ─── Small helpers ─────────────────────────────────────────────

const plural = (n: number, word: string, many = `${word}s`) =>
  `${n} ${n === 1 ? word : many}`;

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function countBy<T>(rows: T[], key: (r: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return m;
}

/** Standard competition ranking: 38, 38, 30 → 1, 1, 3 */
export function rankCounts(
  counts: Map<string, number>,
): { playerId: string; count: number; rank: number; tied: boolean }[] {
  const sorted = [...counts.entries()]
    .filter(([, c]) => c > 0)
    .sort((a, b) => b[1] - a[1]);
  return sorted.map(([playerId, count]) => {
    const rank = sorted.findIndex(([, c]) => c === count) + 1;
    const tied = sorted.filter(([, c]) => c === count).length > 1;
    return { playerId, count, rank, tied };
  });
}

function monthIndexOf(yearMonth: string) {
  const [y, m] = yearMonth.split("-").map(Number);
  return { year: y, month: m };
}

function shiftMonth(year: number, month: number, delta: number) {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

// ─── Main ──────────────────────────────────────────────────────

export function computeRecapStats(input: RecapInput): RecapStats {
  const { year, month } = monthIndexOf(input.yearMonth);
  const prev = shiftMonth(year, month, -1);
  const monthName = MONTHS[month - 1];
  const prevMonthName = MONTHS[prev.month - 1];
  const name = new Map(input.players.map((p) => [p.id, p.name.trim()]));
  const playerByUser = new Map(
    input.players.filter((p) => p.user_id).map((p) => [p.user_id!, p.id]),
  );
  const nameOf = (id: string) => name.get(id) ?? "Someone";

  const startMs = new Date(input.start).getTime();
  const endMs = new Date(input.end).getTime();
  const inMonth = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= startMs && t < endMs;
  };
  const ymOf = (iso: string) => {
    const p = local(iso);
    return `${p.year}-${pad(p.month)}`;
  };
  const prevYm = `${prev.year}-${pad(prev.month)}`;

  const events = [...input.events].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const monthEvents = events.filter((e) => inMonth(e.created_at));
  const prevEvents = events.filter((e) => ymOf(e.created_at) === prevYm);

  const counts = countBy(monthEvents, (e) => e.player_id);
  const prevCounts = countBy(prevEvents, (e) => e.player_id);
  const total = monthEvents.length;
  const prevTotal = prevEvents.length;

  // Standings
  const standings: Standing[] = rankCounts(counts).map((r) => ({
    playerId: r.playerId,
    name: nameOf(r.playerId),
    count: r.count,
    prevCount: prevCounts.get(r.playerId) ?? 0,
    rank: r.rank,
    rankLabel: `${r.rank}${r.tied ? "=" : ""}`,
  }));

  // Coins: everyone on a podium rank gets that rank's prize, ties included
  const coinAwards = standings
    .filter((s) => MONTHLY_COIN_AWARDS[s.rank])
    .map((s) => ({
      playerId: s.playerId,
      name: s.name,
      rank: s.rank,
      coins: MONTHLY_COIN_AWARDS[s.rank],
    }));

  // Nights
  const nightMap = new Map<string, { parts: LocalParts; events: RecapEvent[] }>();
  for (const e of monthEvents) {
    const n = nightOf(e.created_at);
    const key = `${n.year}-${pad(n.month)}-${pad(n.day)}`;
    if (!nightMap.has(key)) nightMap.set(key, { parts: n, events: [] });
    nightMap.get(key)!.events.push(e);
  }
  const nights: NightStat[] = [...nightMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, { parts, events: evs }]) => ({
      key,
      label: `${parts.day}/${parts.month}`,
      weekday: parts.weekday,
      count: evs.length,
      first: clock(local(evs[0].created_at)),
      last: clock(local(evs[evs.length - 1].created_at)),
      byPlayer: [...countBy(evs, (e) => e.player_id).entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([playerId, count]) => {
          const mine = evs.filter((e) => e.player_id === playerId);
          return {
            playerId,
            name: nameOf(playerId),
            count,
            first: clock(local(mine[0].created_at)),
            last: clock(local(mine[mine.length - 1].created_at)),
          };
        }),
    }));

  // Headline
  const leaders = standings.filter((s) => s.rank === 1);
  let headline: RecapStats["headline"];
  let scoreboard: RecapStats["scoreboard"] = [];
  const nightsPlayedBy = (id: string) =>
    nights.filter((n) => n.byPlayer.some((p) => p.playerId === id)).length;
  const sbNote = (s: Standing) =>
    `${s.prevCount} in ${prevMonthName} · ${plural(nightsPlayedBy(s.playerId), "night")} played`;

  if (standings.length === 0) {
    headline = {
      kicker: "A quiet month",
      title: `Not a single Mexico in ${monthName}`,
      standfirst: "The dice stayed in the cupboard. Time to fix that.",
    };
  } else if (leaders.length > 1) {
    const names = leaders.map((l) => l.name);
    const chasers = standings.filter((s) => s.rank > 1);
    const chaser = chasers[0];
    headline = {
      kicker: "The title race",
      title:
        leaders.length === 2
          ? `Dead heat: ${names[0]} and ${names[1]} share the crown on ${leaders[0].count}`
          : `${leaders.length}-way tie: ${joinNames(names)} share the crown on ${leaders[0].count}`,
      standfirst:
        `Nobody blinked. ${monthName} ends level at the top` +
        (chaser
          ? `, with ${chaser.name} ${leaders[0].count - chaser.count} behind in ${ordinal(chaser.rank)}.`
          : ".") +
        ` They share first place, and ${leaders.length === 2 ? "both" : "all"} get the full ${MONTHLY_COIN_AWARDS[1]} coins.`,
    };
    scoreboard = leaders.slice(0, 3).map((s) => ({ name: s.name, count: s.count, note: sbNote(s) }));
  } else {
    const champ = leaders[0];
    const second = standings[1];
    const margin = second ? champ.count - second.count : champ.count;
    headline = {
      kicker: "The title race",
      title:
        margin <= 1 && second
          ? `${champ.name} edges ${monthName} by a single Mexico`
          : `${champ.name} takes ${monthName} with ${champ.count}`,
      standfirst: second
        ? `${second.name} finished ${plural(margin, "Mexico")} behind on ${second.count}.` +
          (champ.prevCount === 0
            ? ` Not bad for someone who didn't roll one in ${prevMonthName}.`
            : ` In ${prevMonthName}, ${champ.name} had ${champ.prevCount}.`)
        : `Nobody else got on the board.`,
    };
    scoreboard = [champ, second]
      .filter(Boolean)
      .map((s) => ({ name: s.name, count: s.count, note: sbNote(s) }));
  }

  // Night of the month
  let topNight: RecapStats["topNight"] = null;
  if (nights.length > 0) {
    const top = [...nights].sort((a, b) => b.count - a.count)[0];
    const [p1, p2] = top.byPlayer;
    topNight = {
      title: `${nightName(top)}: ${plural(top.count, "Mexico")} in one night`,
      text:
        `The month's biggest night began at ${top.first} and ended at ${top.last}.` +
        (p1 ? ` ${p1.name} rolled ${p1.count}` : "") +
        (p2 ? `, and ${p2.name} answered with ${p2.count}.` : p1 ? "." : ""),
    };
  }

  // Briefs
  const briefs: Brief[] = [];

  const comeback = standings
    .map((s) => ({ s, delta: s.count - s.prevCount }))
    .sort((a, b) => b.delta - a.delta)[0];
  if (comeback && comeback.delta >= 10 && comeback.s.prevCount < comeback.s.count / 2) {
    briefs.push({
      title: "Comeback of the month.",
      text:
        comeback.s.prevCount === 0
          ? `${comeback.s.name} rolled none in ${prevMonthName} and ${comeback.s.count} in ${monthName}.`
          : `${comeback.s.name} went from ${plural(comeback.s.prevCount, "Mexico")} in ${prevMonthName} to ${comeback.s.count}.`,
    });
  }

  if (input.badgeAwards.length > 0) {
    const byBadge = new Map<string, string[]>();
    for (const b of input.badgeAwards) {
      const list = byBadge.get(b.badge_name) ?? [];
      list.push(nameOf(b.player_id));
      byBadge.set(b.badge_name, list);
    }
    briefs.push({
      title: input.badgeAwards.length === 1 ? "New badge." : "New badges.",
      text:
        [...byBadge.entries()]
          .map(([badge, who]) => `${joinNames(who)}: ${badge}`)
          .join(". ") + ".",
    });
  }

  const forOthers = new Map<string, number>();
  for (const e of monthEvents) {
    const logger = e.logged_by ? playerByUser.get(e.logged_by) : undefined;
    if (logger && logger !== e.player_id) {
      forOthers.set(logger, (forOthers.get(logger) ?? 0) + 1);
    }
  }
  const maxLogged = Math.max(0, ...forOthers.values());
  if (maxLogged >= 5) {
    const keepers = [...forOthers.entries()]
      .filter(([, c]) => c === maxLogged)
      .map(([id]) => nameOf(id));
    briefs.push({
      title: keepers.length > 1 ? "Scorekeepers." : "Scorekeeper.",
      text:
        keepers.length > 1
          ? `${joinNames(keepers)} each logged ${maxLogged} Mexicos for other people.`
          : `${keepers[0]} logged ${maxLogged} Mexicos for other people.`,
    });
  }

  let quickest: { id: string; seconds: number } | null = null;
  const lastByPlayer = new Map<string, number>();
  for (const e of monthEvents) {
    const t = new Date(e.created_at).getTime();
    const before = lastByPlayer.get(e.player_id);
    if (before !== undefined) {
      const seconds = Math.round((t - before) / 1000);
      if (!quickest || seconds < quickest.seconds) quickest = { id: e.player_id, seconds };
    }
    lastByPlayer.set(e.player_id, t);
  }
  if (quickest && quickest.seconds <= 60) {
    briefs.push({
      title: "Quickest double.",
      text: `${nameOf(quickest.id)}, two Mexicos ${plural(quickest.seconds, "second")} apart. Under review.`,
    });
  }

  if (total > 0) {
    const hours = countBy(monthEvents, (e) => String(local(e.created_at).hour));
    const [peakHour, peakCount] = [...hours.entries()].sort((a, b) => b[1] - a[1])[0];
    const byWeekday = new Map<string, number>();
    for (const n of nights) byWeekday.set(n.weekday, (byWeekday.get(n.weekday) ?? 0) + n.count);
    const [busyDay] = [...byWeekday.entries()].sort((a, b) => b[1] - a[1])[0];
    const h = Number(peakHour);
    briefs.push({
      title: "Peak hour.",
      text: `${pad(h)}:00 to ${pad((h + 1) % 24)}:00, with ${plural(peakCount, "Mexico")}. ${WEEKDAY_LONG[busyDay]} nights were the busiest.`,
    });

    const latest = [...monthEvents].sort(
      (a, b) => minutesIntoNight(local(b.created_at)) - minutesIntoNight(local(a.created_at)),
    )[0];
    const lp = local(latest.created_at);
    if (lp.hour < 12) {
      briefs.push({
        title: "Night owl.",
        text: `${nameOf(latest.player_id)} logged the latest Mexico of the month, at ${clock(lp)}.`,
      });
    }
  }

  // Adjes (declined ones are replaced by a new row, so they are skipped)
  const liveAdjes = input.adjes.filter((a) => a.status !== "declined");
  const adjesThisMonth = liveAdjes.filter((a) => inMonth(a.created_at));
  const sixMonthsBack = [1, 2, 3, 4, 5, 6].map((d) => {
    const m = shiftMonth(year, month, -d);
    return `${m.year}-${pad(m.month)}`;
  });
  const before = sixMonthsBack.map(
    (ym) => liveAdjes.filter((a) => ymOf(a.created_at) === ym).length,
  );
  const avg = Math.round(before.reduce((s, n) => s + n, 0) / 6);
  const pending = liveAdjes.filter((a) => a.status === "pending");
  const slowest = liveAdjes
    .filter((a) => a.completed_at && inMonth(a.completed_at))
    .map((a) => ({
      a,
      days: Math.round(
        (new Date(a.completed_at!).getTime() - new Date(a.created_at).getTime()) / 86400000,
      ),
    }))
    .sort((x, y) => y.days - x.days)[0];

  const n = adjesThisMonth.length;
  let adjeText =
    `${n === 0 ? "No" : n === 1 ? "One" : n} adje${n === 1 ? "" : "s"} in ${monthName}` +
    (avg > 0
      ? n < avg
        ? `, down from about ${avg} a month over the previous six months.`
        : n > avg
          ? `, up from about ${avg} a month over the previous six months.`
          : `, right on the six-month average.`
      : ".");
  if (slowest && slowest.days >= 2) {
    adjeText += ` ${nameOf(slowest.a.target_player_id)} finished ${slowest.a.reason ? `"${slowest.a.reason}"` : "theirs"} after ${slowest.days} days.`;
  }
  adjeText +=
    pending.length === 0
      ? " Nobody owes one right now."
      : ` Still owed: ${joinNames([...new Set(pending.map((p) => nameOf(p.target_player_id)))])}.`;

  // Year race
  const ytdStart = `${year}-01`;
  const ytd = countBy(
    events.filter((e) => {
      const ym = ymOf(e.created_at);
      return ym >= ytdStart && ym <= input.yearMonth;
    }),
    (e) => e.player_id,
  );
  const raceRows = [...ytd.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([playerId, count]) => ({ playerId, name: nameOf(playerId), count }));
  const monthsLeft = 12 - month;
  const yearRace = {
    title:
      monthsLeft === 0
        ? `${year}, final standings`
        : `${year}, ${plural(monthsLeft, "month")} left`,
    rows: raceRows,
    note:
      raceRows.length >= 2
        ? raceRows[0].count === raceRows[1].count
          ? `${raceRows[0].name} and ${raceRows[1].name} are level.`
          : `${raceRows[0].name} ${monthsLeft === 0 ? "won it by" : "leads " + raceRows[1].name + " by"} ${raceRows[0].count - raceRows[1].count}.`
        : "",
  };

  const next = shiftMonth(year, month, 2);
  const issue = local(input.end);
  return {
    yearMonth: input.yearMonth,
    monthName,
    monthLabel: `${monthName} ${year}`,
    prevMonthName,
    issueNumber: input.previousIssues + 1,
    issueDate: `${WEEKDAY_LONG[issue.weekday]} ${issue.day} ${MONTHS[issue.month - 1]} ${issue.year}`,
    total,
    prevTotal,
    standings,
    nights,
    coinAwards,
    headline,
    scoreboard,
    topNight,
    briefs: briefs.slice(0, 5),
    adjes: { title: "Adje watch", text: adjeText },
    yearRace,
    nextIssue: `Next issue: 1 ${MONTHS[next.month - 1]}.`,
  };
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Per-recipient numbers for the "Your month" box */
export function computePersonalStats(
  stats: RecapStats,
  input: RecapInput,
  playerId: string,
): PersonalStats {
  const name = input.players.find((p) => p.id === playerId)?.name.trim() ?? "";
  const me = stats.standings.find((s) => s.playerId === playerId);
  const count = me?.count ?? 0;
  const myNights = stats.nights.filter((n) => n.byPlayer.some((p) => p.playerId === playerId));

  let bestNight: PersonalStats["bestNight"] = null;
  for (const n of myNights) {
    const p = n.byPlayer.find((x) => x.playerId === playerId)!;
    if (!bestNight || p.count > bestNight.count) {
      bestNight = {
        count: p.count,
        when: p.count > 1 ? `${nightName(n)}, ${p.first} to ${p.last}` : nightName(n),
      };
    }
  }

  // Rival: someone tied with you, else the player just above, else just below
  let headToHead: PersonalStats["headToHead"] = null;
  if (me) {
    const idx = stats.standings.findIndex((s) => s.playerId === playerId);
    const tied = stats.standings.find((s) => s.rank === me.rank && s.playerId !== playerId);
    const rival = tied ?? stats.standings[idx - 1] ?? stats.standings[idx + 1];
    if (rival) {
      let won = 0;
      let lost = 0;
      for (const n of stats.nights) {
        const a = n.byPlayer.find((p) => p.playerId === playerId)?.count;
        const b = n.byPlayer.find((p) => p.playerId === rival.playerId)?.count;
        if (a === undefined || b === undefined) continue;
        if (a > b) won++;
        else if (b > a) lost++;
      }
      if (won + lost > 0) headToHead = { rival: rival.name, won, lost };
    }
  }

  const allTime = input.events.filter((e) => e.player_id === playerId).length;
  const tier = [...input.allTimeBadgeTiers]
    .sort((a, b) => a.threshold - b.threshold)
    .find((t) => t.threshold > allTime);

  return {
    playerId,
    name,
    count,
    rankLabel: me?.rankLabel ?? null,
    prevCount: me?.prevCount ?? 0,
    sharePct: stats.total > 0 ? Math.round((count / stats.total) * 100) : 0,
    nightsPlayed: myNights.length,
    bestNight,
    headToHead,
    allTime,
    nextBadge: tier
      ? { name: tier.name, threshold: tier.threshold, toGo: tier.threshold - allTime }
      : null,
    coins: stats.coinAwards.find((c) => c.playerId === playerId)?.coins ?? 0,
  };
}
