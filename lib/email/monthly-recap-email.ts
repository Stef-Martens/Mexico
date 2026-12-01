import type { PersonalStats, RecapStats } from "../monthly-recap-stats";

/**
 * "The Mexico Monthly": the monthly recap as a one-page newspaper.
 * E-mail safe: tables, inline styles, no positioning or SVG. Schibsted
 * Grotesk and Newsreader load where the client allows (Apple Mail, iOS);
 * elsewhere Arial and Georgia take over.
 */

interface MonthlyRecapEmailProps {
  stats: RecapStats;
  /** null for a preview sent to someone without a player profile */
  personal: PersonalStats | null;
  recipientName: string;
  appUrl: string | null;
}

const PAPER = "#EEECE5";
const INK = "#121212";
const MUTED = "#57554F";
const RULE = "#CFCCC2";
const ACCENT = "#C8341F";
const SANS = "'Schibsted Grotesk', Arial, Helvetica, sans-serif";
const SERIF = "'Newsreader', Georgia, 'Times New Roman', serif";

function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dot(size: number, color: string): string {
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};margin:0 auto;"></div>`;
}

/** A die as a 3×3 table; `pips` lists the cells (0–8) that hold a dot */
function die(pips: number[], color: string): string {
  const cells = [0, 1, 2]
    .map(
      (r) =>
        `<tr>${[0, 1, 2]
          .map(
            (c) =>
              `<td width="10" height="10" style="width:10px;height:10px;padding:0;line-height:0;">${pips.includes(r * 3 + c) ? dot(pips.length === 1 ? 9 : 7, color) : ""}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="border:2px solid ${INK};border-radius:7px;background:#ffffff;border-collapse:separate;padding:1px;"><tbody>${cells}</tbody></table>`;
}

function heading(text: string, size = 20): string {
  return `<h3 style="margin:0 0 10px;font-family:${SANS};font-size:${size}px;line-height:1.15;font-weight:800;color:${INK};">${esc(text)}</h3>`;
}

function nightsChart(stats: RecapStats): string {
  if (stats.nights.length === 0) return "";
  const max = Math.max(...stats.nights.map((n) => n.count));
  const peak = stats.nights.find((n) => n.count === max)!;
  const bars = stats.nights
    .map((n) => {
      const h = Math.max(3, Math.round((n.count / max) * 92));
      const color = n === peak ? ACCENT : INK;
      return `<td valign="bottom" align="center" style="padding:0 3px;font-family:${SANS};">
        <div style="font-size:12px;font-weight:600;color:${INK};padding-bottom:3px;">${n.count}</div>
        <div style="height:${h}px;line-height:${h}px;font-size:1px;background:${color};border-radius:3px 3px 0 0;">&nbsp;</div>
      </td>`;
    })
    .join("");
  const labels = stats.nights
    .map(
      (n) =>
        `<td align="center" style="padding:4px 1px 0;font-family:${SANS};font-size:11px;color:${MUTED};">${esc(n.label)}</td>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:14px;">
    <tr style="height:120px;">${bars}</tr>
    <tr><td colspan="${stats.nights.length}" style="border-top:2px solid ${INK};font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr>${labels}</tr>
  </table>`;
}

function changeVsLastMonth(stats: RecapStats): string {
  if (stats.prevTotal === 0) return "";
  const pct = Math.round(((stats.total - stats.prevTotal) / stats.prevTotal) * 100);
  if (pct === 0) return `, the same as ${stats.prevMonthName}`;
  return `, ${Math.abs(pct)}% ${pct > 0 ? "more" : "fewer"} than ${stats.prevMonthName}`;
}

function standingsTable(stats: RecapStats, playerId: string | null): string {
  if (stats.standings.length === 0) {
    return `<p style="margin:0;font-family:${SERIF};font-size:15px;color:${MUTED};">Nobody on the board this month.</p>`;
  }
  const shown = stats.standings.slice(0, 12);
  const rest = stats.standings.length - shown.length;
  const th = (t: string, align = "left", color = INK) =>
    `<th align="${align}" style="padding:4px 0;font-family:${SANS};font-size:13px;font-weight:600;color:${color};border-bottom:2px solid ${INK};">${t}</th>`;
  const rows = shown
    .map((s) => {
      const bold = s.playerId === playerId ? "800" : "400";
      const td = (t: string | number, align = "left", color = INK) =>
        `<td align="${align}" style="padding:6px 0;font-family:${SANS};font-size:14px;font-weight:${bold};color:${color};border-bottom:1px solid ${RULE};">${esc(t)}</td>`;
      return `<tr>${td(s.rankLabel)}${td(s.name)}${td(s.count, "right")}${td(s.prevCount || "–", "right", MUTED)}</tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr>${th("#")}${th("Player")}${th(esc(stats.monthName.slice(0, 3)), "right")}${th(esc(stats.prevMonthName.slice(0, 3)), "right", MUTED)}</tr>
    ${rows}
  </table>${rest > 0 ? `<p style="margin:6px 0 0;font-family:${SANS};font-size:13px;color:${MUTED};">And ${rest} more.</p>` : ""}`;
}

function briefsColumn(stats: RecapStats): string {
  if (stats.briefs.length === 0) return "";
  return stats.briefs
    .map(
      (b, i) =>
        `<div style="border-top:${i === 0 ? `2px solid ${INK}` : `1px solid ${RULE}`};padding:8px 0 12px;">
          <strong style="font-family:${SANS};font-size:14px;color:${INK};">${esc(b.title)}</strong>
          <span style="font-family:${SERIF};font-size:15px;line-height:1.45;color:#2b2a27;"> ${esc(b.text)}</span>
        </div>`,
    )
    .join("");
}

function statCell(big: string, small: string): string {
  return `<td class="stack" width="50%" valign="top" style="padding:0 10px 16px 0;">
    <div style="font-family:${SANS};font-size:34px;line-height:1;font-weight:900;color:${PAPER};">${esc(big)}</div>
    <div style="font-family:${SANS};font-size:14px;line-height:1.4;color:${RULE};padding-top:4px;">${esc(small)}</div>
  </td>`;
}

function yourMonth(stats: RecapStats, me: PersonalStats): string {
  const badgeLine = me.nextBadge
    ? `${me.allTime} all-time. ${me.nextBadge.toGo} more for ${me.nextBadge.name}.`
    : `${me.allTime} all-time. Every badge there is, collected.`;

  let body: string;
  if (me.count === 0) {
    body = `<p style="margin:0 0 14px;font-family:${SANS};font-size:16px;line-height:1.5;color:${PAPER};">No Mexicos for you in ${esc(stats.monthName)}. The table rolled ${stats.total} without you. See you there next month.</p>`;
  } else {
    const cells: [string, string][] = [
      [`${me.sharePct}%`, `of all ${stats.total} Mexicos were yours (${me.count}, ${me.rankLabel ? placeText(me.rankLabel) : "unranked"})`],
      [
        `${me.nightsPlayed} of ${stats.nights.length}`,
        mostNights(stats, me) ? "nights at the table, more than anyone" : "nights at the table",
      ],
    ];
    if (me.bestNight) cells.push([String(me.bestNight.count), `your best night: ${me.bestNight.when}`]);
    if (me.headToHead) {
      cells.push([
        `${me.headToHead.won}–${me.headToHead.lost}`,
        `nights won and lost against ${me.headToHead.rival} when you both played`,
      ]);
    } else {
      cells.push([
        me.prevCount > 0 ? `${me.count > me.prevCount ? "+" : ""}${me.count - me.prevCount}` : String(me.count),
        `compared with ${stats.prevMonthName}`,
      ]);
    }
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += 2) {
      rows.push(`<tr>${statCell(...cells[i])}${cells[i + 1] ? statCell(...cells[i + 1]) : "<td></td>"}</tr>`);
    }
    body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.join("")}</table>`;
  }

  return `<tr><td style="padding:22px 0 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${INK};">
      <tr><td style="padding:20px 22px;">
        <h3 style="margin:0 0 16px;font-family:${SANS};font-size:22px;font-weight:800;color:${PAPER};">Your month, ${esc(me.name)}</h3>
        ${body}
        <p style="margin:0;padding-top:12px;border-top:1px solid ${MUTED};font-family:${SANS};font-size:14px;color:${RULE};">${esc(badgeLine)}</p>
      </td></tr>
    </table>
  </td></tr>`;
}

function placeText(rankLabel: string): string {
  const tied = rankLabel.endsWith("=");
  const n = parseInt(rankLabel, 10);
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  const ord = n + (s[(v - 20) % 10] || s[v] || s[0]);
  return tied ? `joint ${ord}` : ord;
}

function mostNights(stats: RecapStats, me: PersonalStats): boolean {
  const others = stats.standings
    .filter((s) => s.playerId !== me.playerId)
    .map((s) => stats.nights.filter((n) => n.byPlayer.some((p) => p.playerId === s.playerId)).length);
  return others.every((n) => n < me.nightsPlayed);
}

function yearRace(stats: RecapStats, playerId: string | null): string {
  const max = Math.max(1, ...stats.yearRace.rows.map((r) => r.count));
  const rows = stats.yearRace.rows
    .map((r) => {
      const w = Math.max(2, Math.round((r.count / max) * 100));
      const color = r.playerId === playerId ? ACCENT : INK;
      return `<tr>
        <td width="92" style="padding:3px 8px 3px 0;font-family:${SANS};font-size:13px;color:${INK};">${esc(r.name)}</td>
        <td style="padding:3px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#DFDCD3;"><tr><td width="${w}%" style="height:10px;line-height:10px;font-size:1px;background:${color};">&nbsp;</td><td style="font-size:1px;">&nbsp;</td></tr></table></td>
        <td width="36" align="right" style="padding:3px 0 3px 8px;font-family:${SANS};font-size:13px;font-weight:600;color:${INK};">${r.count}</td>
      </tr>`;
    })
    .join("");
  return `${heading(stats.yearRace.title)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    ${stats.yearRace.note ? `<p style="margin:8px 0 0;font-family:${SANS};font-size:13px;color:${MUTED};">${esc(stats.yearRace.note)}</p>` : ""}`;
}

export function buildMonthlyRecapSubject(stats: RecapStats, preview = false): string {
  return `${preview ? "[Preview] " : ""}🎲 The Mexico Monthly: ${stats.monthLabel}`;
}

export function buildMonthlyRecapEmail(props: MonthlyRecapEmailProps): string {
  const { stats, personal, recipientName, appUrl } = props;
  const me = personal;
  const playerId = me?.playerId ?? null;
  const { headline } = stats;

  const scoreboard =
    stats.scoreboard.length > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px solid ${INK};background:#ffffff;margin-top:18px;border-collapse:collapse;">
          <tr>${stats.scoreboard
            .map(
              (s, i) => `<td width="${Math.floor(100 / stats.scoreboard.length)}%" valign="top" style="padding:16px 18px;${i > 0 ? `border-left:2px solid ${INK};` : ""}">
                <div style="font-family:${SANS};font-size:15px;font-weight:600;color:${INK};">${esc(s.name)}</div>
                <div style="font-family:${SANS};font-size:64px;line-height:1;font-weight:900;letter-spacing:-2px;color:${INK};">${s.count}</div>
                <div style="font-family:${SANS};font-size:13px;color:${MUTED};padding-top:4px;">${esc(s.note)}</div>
              </td>`,
            )
            .join("")}</tr>
        </table>`
      : "";

  const coinsStrip =
    me && me.coins > 0
      ? `<td align="right" style="font-family:${SANS};font-size:14px;font-weight:600;color:${ACCENT};">+${me.coins} coins paid into your account</td>`
      : `<td align="right" style="font-family:${SANS};font-size:14px;color:${MUTED};">${esc(stats.monthLabel)}</td>`;

  const topNight = stats.topNight
    ? `<tr><td style="padding:22px 0;border-bottom:1px solid ${INK};">
        <h2 style="margin:0 0 10px;font-family:${SANS};font-size:28px;line-height:1.1;font-weight:800;color:${INK};">${esc(stats.topNight.title)}</h2>
        <p style="margin:0;font-family:${SERIF};font-size:17px;line-height:1.5;color:#2b2a27;">${esc(stats.topNight.text)}</p>
        ${nightsChart(stats)}
        <p style="margin:10px 0 0;font-family:${SANS};font-size:13px;color:${MUTED};">Every game night in ${esc(stats.monthName)}, Mexicos per night. ${stats.nights.length} nights, ${stats.total} Mexicos${esc(changeVsLastMonth(stats))}.</p>
      </td></tr>`
    : "";

  const coinsLine = stats.coinAwards.length
    ? `Podium coins: ${stats.coinAwards.map((c) => `${c.name} +${c.coins}`).join(", ")}.`
    : "";

  const button = appUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0;"><tr><td style="background:${INK};border-radius:8px;">
        <a href="${esc(appUrl)}" style="display:inline-block;padding:14px 22px;font-family:${SANS};font-size:16px;font-weight:600;color:${PAPER};text-decoration:none;">Open Mexico</a>
      </td></tr></table>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>The Mexico Monthly: ${esc(stats.monthLabel)}</title>
<link href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;600;800;900&family=Newsreader:opsz,wght@6..72,400;6..72,600&display=swap" rel="stylesheet">
<style>
  @media (max-width: 620px) {
    .wrap { padding: 20px 18px 32px !important; }
    .col { display: block !important; width: 100% !important; padding: 0 0 22px 0 !important; }
    .masthead { font-size: 36px !important; }
    .lead { font-size: 32px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(headline.title)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};">
<tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
<tr><td class="wrap" style="padding:28px 32px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">

  <tr><td style="padding-bottom:10px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="font-family:${SANS};font-size:13px;color:${MUTED};">No. ${stats.issueNumber} · ${esc(stats.issueDate)}</td>
      <td align="right" style="font-family:${SANS};font-size:13px;color:${MUTED};">Price: one adje</td>
    </tr></table>
  </td></tr>

  <tr><td style="border-top:4px solid ${INK};border-bottom:1px solid ${INK};padding:14px 0 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td><h1 class="masthead" style="margin:0;font-family:${SANS};font-size:48px;line-height:1;font-weight:900;letter-spacing:-1.5px;color:${INK};">The Mexico Monthly</h1></td>
      <td width="84" align="right" valign="middle">
        <table role="presentation" cellpadding="0" cellspacing="0"><tr>
          <td style="padding-right:6px;">${die([2, 6], INK)}</td>
          <td>${die([4], ACCENT)}</td>
        </tr></table>
      </td>
    </tr></table>
  </td></tr>

  <tr><td style="border-bottom:1px solid ${INK};padding:8px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td style="font-family:${SANS};font-size:14px;color:${INK};">Your copy, <strong>${esc(recipientName)}</strong></td>
      ${coinsStrip}
    </tr></table>
  </td></tr>

  <tr><td style="padding:26px 0 22px;border-bottom:1px solid ${INK};">
    <p style="margin:0 0 12px;font-family:${SANS};font-size:14px;font-weight:600;color:${ACCENT};">${esc(headline.kicker)}</p>
    <h2 class="lead" style="margin:0 0 14px;font-family:${SANS};font-size:40px;line-height:1.05;font-weight:900;letter-spacing:-1px;color:${INK};">${esc(headline.title)}</h2>
    <p style="margin:0;font-family:${SERIF};font-size:18px;line-height:1.5;color:#2b2a27;">${esc(headline.standfirst)}</p>
    ${scoreboard}
  </td></tr>

  ${topNight}

  <tr><td style="padding:22px 0;border-bottom:1px solid ${INK};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="col" width="52%" valign="top" style="padding-right:24px;">
        ${heading("The standings")}
        ${standingsTable(stats, playerId)}
      </td>
      <td class="col" width="48%" valign="top">
        ${stats.briefs.length ? heading("In brief") : ""}
        ${briefsColumn(stats)}
      </td>
    </tr></table>
  </td></tr>

  ${me ? yourMonth(stats, me) : ""}

  <tr><td style="padding:22px 0;border-bottom:1px solid ${INK};">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="col" width="50%" valign="top" style="padding-right:24px;">
        ${heading(stats.adjes.title)}
        <p style="margin:0;font-family:${SERIF};font-size:15px;line-height:1.5;color:#2b2a27;">${esc(stats.adjes.text)}</p>
      </td>
      <td class="col" width="50%" valign="top">
        ${yearRace(stats, playerId)}
      </td>
    </tr></table>
  </td></tr>

  <tr><td style="padding:22px 0 0;">
    ${coinsLine ? `<p style="margin:0;font-family:${SANS};font-size:14px;color:${MUTED};">${esc(coinsLine)}</p>` : ""}
    ${button}
    <p style="margin:${button ? "0" : "14px 0 0"};font-family:${SANS};font-size:13px;color:${MUTED};">${esc(stats.nextIssue)} You get this because you're a member of Mexico.</p>
  </td></tr>

</table>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
