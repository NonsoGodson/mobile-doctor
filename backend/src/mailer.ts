import nodemailer from 'nodemailer';
import { config } from './config.js';

const transport = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : null;

async function sendMail(to: string, subject: string, text: string) {
  if (!transport) {
    // Development only. Production refuses to start without SMTP (see config.ts).
    console.log(`\n[dev mail] to: ${to}\n[dev mail] ${subject}\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: config.smtp.from, to, subject, text });
}

export function sendCodeEmail(to: string, purpose: 'verify' | 'reset', code: string) {
  const subject = purpose === 'verify' ? 'Verify your Mobile Doctor email' : 'Reset your Mobile Doctor password';
  const what = purpose === 'verify' ? 'verify your email address' : 'reset your password';
  const text =
    `Your code to ${what} is ${code}.\n\n` +
    `It expires in 10 minutes. If you didn't ask for this, you can ignore this email. Your account is safe.`;
  return sendMail(to, subject, text);
}
