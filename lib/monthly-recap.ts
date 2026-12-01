import { awardCoins, getMemberPlayersWithEmails } from "@/lib/queries";
import { createAdminClient } from "@/lib/supabase/admin-client";
import { getMonthRange, getPreviousMonthRange } from "@/lib/time-ranges";
import {
  buildMonthlyRecapEmail,
  buildMonthlyRecapSubject,
} from "@/lib/email/monthly-recap-email";
import { isEmailConfigured, sendEmail } from "@/lib/email/send-email";
import {
  computePersonalStats,
  computeRecapStats,
  type RecapAdje,
  type RecapEvent,
  type RecapInput,
  type RecapPlayer,
} from "@/lib/monthly-recap-stats";

export { MONTHLY_COIN_AWARDS } from "@/lib/monthly-recap-stats";

export interface MonthlyRecapResult {
  yearMonth: string;
  monthLabel: string;
  emailsSent: number;
  recipientCount: number;
  /** Headline and briefs, for logs and the cron response */
  highlights: string[];
  coinsAwarded: { playerId: string; playerName: string; rank: number; coins: number }[];
  skipped: boolean;
  error?: string;
}

const PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Monthly recap query failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/** Everything the recap needs, read with the service role */
async function loadRecapInput(
  start: string,
  end: string,
  yearMonth: string,
): Promise<RecapInput> {
  const admin = createAdminClient();

  const [players, events, adjes, awards, tiers, runs] = await Promise.all([
    fetchAllRows<RecapPlayer>((from, to) =>
      admin.from("players").select("id, name, user_id").order("id").range(from, to),
    ),
    fetchAllRows<RecapEvent>((from, to) =>
      admin
        .from("mexico_events")
        .select("player_id, created_at, logged_by")
        .lt("created_at", end)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    fetchAllRows<RecapAdje>((from, to) =>
      admin
        .from("ad_fundums")
        .select("target_player_id, assigned_by_player_id, reason, status, created_at, completed_at")
        .lt("created_at", end)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    admin
      .from("player_badges")
      .select("player_id, badges!inner(name)")
      .gte("awarded_at", start)
      .lt("awarded_at", end),
    admin
      .from("badges")
      .select("name, condition_value")
      .eq("condition_type", "mexico_alltime"),
    admin
      .from("monthly_recap_runs")
      .select("year_month", { count: "exact", head: true })
      .lt("year_month", yearMonth),
  ]);

  for (const r of [awards, tiers, runs]) {
    if (r.error) throw new Error(`Monthly recap query failed: ${r.error.message}`);
  }

  return {
    start,
    end,
    yearMonth,
    players,
    events,
    adjes,
    badgeAwards: (awards.data ?? []).map((a) => ({
      player_id: a.player_id,
      badge_name: (a.badges as unknown as { name: string }).name,
    })),
    allTimeBadgeTiers: (tiers.data ?? [])
      .filter((t) => t.condition_value != null)
      .map((t) => ({ name: t.name, threshold: t.condition_value as number })),
    previousIssues: runs.count ?? 0,
  };
}

function getAppUrl(): string | null {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return null;
}

async function hasRecapAlreadyRun(yearMonth: string): Promise<boolean> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("monthly_recap_runs")
    .select("year_month")
    .eq("year_month", yearMonth)
    .maybeSingle();
  return !!data;
}

async function recordRecapRun(
  yearMonth: string,
  emailsSent: number,
  coinsAwarded: MonthlyRecapResult["coinsAwarded"],
): Promise<void> {
  const admin = createAdminClient();
  await admin.from("monthly_recap_runs").insert({
    year_month: yearMonth,
    emails_sent: emailsSent,
    coins_awarded: coinsAwarded,
  });
}

export async function runMonthlyRecap(options?: {
  yearMonth?: string;
  dryRun?: boolean;
  force?: boolean;
  /** Send a single preview email only — no coins, no run record */
  testEmailOnly?: string;
}): Promise<MonthlyRecapResult> {
  const { start, end, label, yearMonth } = options?.yearMonth
    ? getMonthRange(
        parseInt(options.yearMonth.split("-")[0]),
        parseInt(options.yearMonth.split("-")[1]),
      )
    : getPreviousMonthRange();

  const isTestSend = !!options?.testEmailOnly;

  if (!isTestSend && !options?.force && (await hasRecapAlreadyRun(yearMonth))) {
    return {
      yearMonth,
      monthLabel: label,
      emailsSent: 0,
      recipientCount: 0,
      highlights: [],
      coinsAwarded: [],
      skipped: true,
    };
  }

  const [input, members] = await Promise.all([
    loadRecapInput(start, end, yearMonth),
    getMemberPlayersWithEmails(),
  ]);
  const stats = computeRecapStats(input);

  const highlights = [
    stats.headline.title,
    ...(stats.topNight ? [stats.topNight.title] : []),
    ...stats.briefs.map((b) => `${b.title} ${b.text}`),
  ];
  const coinsAwarded: MonthlyRecapResult["coinsAwarded"] = stats.coinAwards.map((c) => ({
    playerId: c.playerId,
    playerName: c.name,
    rank: c.rank,
    coins: c.coins,
  }));

  if (!(await isEmailConfigured())) {
    const { getEmailConfigError } = await import("@/lib/email/send-email");
    return {
      yearMonth,
      monthLabel: label,
      emailsSent: 0,
      recipientCount: members.length,
      highlights,
      coinsAwarded: [],
      skipped: false,
      error:
        getEmailConfigError() ??
        "Email not configured. Set GMAIL_APP_PASSWORD and EMAIL_FROM in environment variables.",
    };
  }

  if (!options?.dryRun && !isTestSend) {
    for (const award of coinsAwarded) {
      await awardCoins(award.playerId, award.coins);
    }
  }

  const appUrl = getAppUrl();
  const recipients = isTestSend
    ? (() => {
        const match = members.find(
          (m) => m.email.toLowerCase() === options!.testEmailOnly!.toLowerCase(),
        );
        return [match ?? { id: null, name: "Preview", email: options!.testEmailOnly! }];
      })()
    : members;

  let emailsSent = 0;

  for (const member of recipients) {
    const html = buildMonthlyRecapEmail({
      stats,
      personal: member.id ? computePersonalStats(stats, input, member.id) : null,
      recipientName: member.name.trim(),
      appUrl,
    });

    if (options?.dryRun) continue;

    const { success, error } = await sendEmail({
      to: member.email,
      subject: buildMonthlyRecapSubject(stats, isTestSend),
      html,
    });

    if (!success) {
      console.error(`Failed to send recap to ${member.email}:`, error);
      if (isTestSend) {
        return {
          yearMonth,
          monthLabel: label,
          emailsSent: 0,
          recipientCount: 1,
          highlights,
          coinsAwarded,
          skipped: false,
          error,
        };
      }
      continue;
    }

    emailsSent++;
  }

  if (!options?.dryRun && !isTestSend) {
    await recordRecapRun(yearMonth, emailsSent, coinsAwarded);
  }

  return {
    yearMonth,
    monthLabel: label,
    emailsSent,
    recipientCount: recipients.length,
    highlights,
    coinsAwarded,
    skipped: false,
  };
}
