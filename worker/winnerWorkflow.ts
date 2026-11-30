import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { sendResendEmail } from "./sendResendEmail";

type Settings = {
  DB: D1Database;
  APP_ENV?: string;
  EMAIL_FROM?: string;
  RESEND_API_KEY?: string;
  PRIZE_FROM_EMAIL?: string;
};

type Contest = {
  name: string;
  contest_start: string;
  contest_end: string;
} & Record<`prize_${number}_name`, string> & Record<`prize_${number}_amount`, number>;

type Winner = { id: number; email: string; nickname: string; indexName: string; rank: number };
type Parameters = { contestId: number; date: string; action: "preview" | "send" };

async function notify(env: Settings, params: Parameters | undefined) {
  const { contestId, date, action } = params ?? {};
  if (env.APP_ENV !== "production" || typeof contestId !== "number" || !Number.isSafeInteger(contestId)
      || contestId < 1 || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || (action !== "preview" && action !== "send")) {
    throw new Error("大会ID、最新の集計日と操作（preview または send）を指定してください。");
  }

  const contest = await env.DB.prepare("SELECT * FROM contests WHERE id=?").bind(contestId).first<Contest>();
  if (!contest) throw new Error("大会が見つかりません。");
  const result = await env.DB.prepare(`
    SELECT COUNT(*) total, COUNT(d.id) calculated,
      (SELECT MAX(v.date) FROM index_daily_values v JOIN entries e2 ON e2.id=v.entry_id
       WHERE e2.contest_id=?1 AND v.date BETWEEN ?3 AND ?4) latest
    FROM entries e LEFT JOIN index_daily_values d ON d.entry_id=e.id AND d.date=?2
    WHERE e.contest_id=?1
  `).bind(contestId, date, contest.contest_start, contest.contest_end)
    .first<{ total: number; calculated: number; latest: string | null }>();
  if (!result || date !== result.latest || result.total !== result.calculated) {
    throw new Error("最新の集計日を指定し、全エントリーの集計が揃っていることを確認してください。");
  }
  const { results: winners } = await env.DB.prepare(`
    SELECT e.id,e.email,e.nickname,e.index_name indexName,d.rank
    FROM entries e JOIN index_daily_values d ON d.entry_id=e.id
    WHERE e.contest_id=? AND d.date=? AND d.rank BETWEEN 1 AND 3
    ORDER BY d.rank,e.id
  `).bind(contestId, date).all<Winner>();
  if (winners.length !== Math.min(3, result.total) || winners.some((winner, i) => winner.rank !== i + 1)) {
    throw new Error("入賞順位に同順位または欠けがあります。賞品の扱いを確認してください。");
  }

  const { results: records } = await env.DB.prepare(
    "SELECT rank,entry_id,sent_at FROM winner_notifications WHERE contest_id=?",
  ).bind(contestId).all<{ rank: number; entry_id: number; sent_at: string | null }>();
  if (records.some(row => winners[row.rank - 1]?.id !== row.entry_id)) {
    throw new Error("現在の順位と送信記録が一致しません。");
  }
  const recipients = winners.map(winner => ({
    ...winner,
    prize: `${contest[`prize_${winner.rank}_name`]} ${contest[`prize_${winner.rank}_amount`].toLocaleString("ja-JP")}円`,
    record: records.find(record => record.rank === winner.rank),
  }));
  const summary = recipients.map(({ rank, nickname, indexName, prize, record }) => ({
    rank, nickname, indexName, prize,
    status: record ? (record.sent_at ? "送信済み" : "送信結果の確認が必要") : "未送信",
  }));
  if (action === "preview") return { contest: contest.name, date, winners: summary };

  const { RESEND_API_KEY, PRIZE_FROM_EMAIL, EMAIL_FROM } = env;
  if (!RESEND_API_KEY || !EMAIL_FROM || !PRIZE_FROM_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(PRIZE_FROM_EMAIL)) {
    throw new Error("Cloudflareのメール設定を確認してください。");
  }

  let accepted = 0;
  for (const winner of recipients) {
    if (winner.record) continue;
    const claim = await env.DB.prepare(`
      INSERT INTO winner_notifications(contest_id,rank,entry_id)
      VALUES (?,?,?) ON CONFLICT DO NOTHING RETURNING rank
    `).bind(contestId, winner.rank, winner.id).first();
    if (!claim) continue;
    try {
      const response = await sendResendEmail(RESEND_API_KEY, {
        from: EMAIL_FROM,
        to: [winner.email],
        subject: `【マイ指数レース】${contest.name} 入賞のお知らせ`,
        text: [
          `${winner.nickname} さん`, "",
          `${contest.name}で${winner.rank}位に入賞されました。おめでとうございます！`,
          `指数名：${winner.indexName}`, `賞品：${winner.prize}`, "",
          `賞品の受け取り方法は、運営のメールアドレス（${PRIZE_FROM_EMAIL}）から、エントリー時にご登録いただいたメールアドレス宛に別途ご案内します。`,
        ].join("\n"),
      }, AbortSignal.timeout(15000));
      if (!response.ok) throw new Error("Resend rejected the request");
      const { id } = await response.json<{ id?: string }>();
      if (typeof id !== "string" || !id) throw new Error("Missing Resend ID");
      await env.DB.prepare(`
        UPDATE winner_notifications SET sent_at=CURRENT_TIMESTAMP,resend_id=?
        WHERE contest_id=? AND rank=? AND entry_id=?
      `).bind(id, contestId, winner.rank, winner.id).run();
      accepted++;
    } catch {
      throw new Error(`${accepted}件をResendが受け付けました。${winner.rank}位の送信結果はResendの履歴で確認してください。`);
    }
  }
  return { contest: contest.name, date, accepted, needsReview: summary.filter(row => row.status === "送信結果の確認が必要").map(row => row.rank) };
}

export class WinnerNotificationWorkflow extends WorkflowEntrypoint<Settings, Parameters> {
  async run(event: WorkflowEvent<Parameters>, step: WorkflowStep) {
    return step.do("入賞者の確認と通知", { retries: { limit: 0, delay: "1 second" } },
      () => notify(this.env, event.payload));
  }
}
