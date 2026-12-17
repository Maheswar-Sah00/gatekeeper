// Resend (YC W23): the approval request to the checker and the "pack approved" note.
// Key-gated: without RESEND_API_KEY the message is only logged in the case timeline.
export async function sendEmail(subject: string, html: string): Promise<{ sent: boolean; note: string }> {
  if (process.env.ENABLE_REVIEW_EMAIL !== "1") return {sent:false,note:"review email disabled"};
  const key = process.env.RESEND_API_KEY;
  const to = process.env.CHECKER_EMAIL;
  if (!key || !to) return { sent: false, note: "email not configured (RESEND_API_KEY / CHECKER_EMAIL)" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM ?? "Gatekeeper <onboarding@resend.dev>", to: [to], subject, html }),
  });
  const j = (await r.json()) as { id?: string; message?: string };
  return r.ok ? { sent: true, note: `emailed checker (Resend id ${j.id})` } : { sent: false, note: `email failed: ${j.message ?? r.status}` };
}
