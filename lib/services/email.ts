import { appendFileSync } from "node:fs";
import nodemailer from "nodemailer";
import { getCompanySettings } from "@/lib/services/settings";

// Sends email through the SMTP account in EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS and
// EMAIL_FROM. Email goes out in the current company's name, with replies to its own address. For
// tests, EMAIL_OUTBOX_FILE writes messages to a file and sends nothing.

export interface EmailMessage {
  to: string;
  subject: string;
  /** Plain paragraphs. Bare links are made clickable in the HTML version. */
  paragraphs: string[];
}

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function toHtml(companyName: string, paragraphs: string[]) {
  const body = paragraphs
    .map((p) => `<p>${escapeHtml(p).replace(/https?:\/\/\S+/g, (url) => `<a href="${url}">${url}</a>`)}</p>`)
    .join("");
  return `<div style="font-family:sans-serif;font-size:14px;line-height:1.5;color:#222"><p style="font-size:16px;font-weight:600">${escapeHtml(companyName)}</p>${body}</div>`;
}

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransport() {
  const { EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS } = process.env;
  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) throw new Error("Email isn't configured on the server.");
  const port = Number(EMAIL_PORT) || 587;
  transport ??= nodemailer.createTransport({ host: EMAIL_HOST, port, secure: port === 465, auth: { user: EMAIL_USER, pass: EMAIL_PASS } });
  return transport;
}

/** The sending address from EMAIL_FROM, which may be `Name <address>` or just the address. */
function senderAddress() {
  const from = process.env.EMAIL_FROM || process.env.EMAIL_USER || "no-reply@example.com";
  return /<([^>]+)>/.exec(from)?.[1] ?? from;
}

export async function sendEmail(message: EmailMessage) {
  const company = await getCompanySettings();
  const mail = {
    // An object, so nothing in a company's name can alter the address.
    from: { name: company.name.replace(/[\r\n]/g, " "), address: senderAddress() },
    to: message.to,
    replyTo: company.email || undefined,
    subject: message.subject,
    text: message.paragraphs.join("\n\n"),
    html: toHtml(company.name, message.paragraphs),
  };
  const outbox = process.env.EMAIL_OUTBOX_FILE;
  if (outbox) {
    appendFileSync(outbox, `${JSON.stringify(mail)}\n`);
    return;
  }
  await getTransport().sendMail(mail);
}
