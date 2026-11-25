import { createTransport, type Transporter } from "nodemailer";

export interface EmailService {
  sendVerification(to: string, code: string): Promise<void>;
  sendPasswordReset(to: string, code: string): Promise<void>;
  sendTtsComplete(to: string, documentTitle: string): Promise<void>;
  isConfigured(): boolean;
}

export class SmtpEmailService implements EmailService {
  private transport: Transporter | null = null;
  private readonly from: string;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const host = env.SMTP_HOST?.trim();
    const port = Number(env.SMTP_PORT ?? "587");
    const user = env.SMTP_USER?.trim();
    const pass = env.SMTP_PASSWORD?.trim();
    this.from = env.SMTP_FROM?.trim() || "GIR <noreply@gir.local>";

    if (host && user && pass) {
      this.transport = createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
    }
  }

  isConfigured(): boolean {
    return this.transport !== null;
  }

  private async send(to: string, subject: string, html: string): Promise<void> {
    if (!this.transport) {
      console.warn("[email] SMTP not configured; skipping email to", to);
      return;
    }
    await this.transport.sendMail({ from: this.from, to, subject, html });
  }

  async sendVerification(to: string, code: string): Promise<void> {
    await this.send(
      to,
      "Verify your GIR account",
      `<p>Your verification code is: <strong>${code}</strong></p><p>Valid for 1 hour.</p>`,
    );
  }

  async sendPasswordReset(to: string, code: string): Promise<void> {
    await this.send(
      to,
      "Reset your GIR password",
      `<p>Your password reset code is: <strong>${code}</strong></p><p>Valid for 1 hour.</p>`,
    );
  }

  async sendTtsComplete(to: string, documentTitle: string): Promise<void> {
    await this.send(
      to,
      "TTS generation complete",
      `<p>Your audio for "<strong>${documentTitle}</strong>" is ready to listen.</p>`,
    );
  }
}
