export function sendResendEmail(
  apiKey: string,
  message: { from: string; to: string[]; subject: string; text: string; html?: string },
  signal?: AbortSignal,
) {
  return fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" },
    body: JSON.stringify(message),
    signal,
  });
}
