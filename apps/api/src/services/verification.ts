import type { EmailService } from "../providers/email.js";
import { randomBytes } from "node:crypto";

export interface VerificationCode {
  code: string;
  expiresAt: Date;
}

export function generateCode(): string {
  return randomBytes(6).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase();
}

export function generateExpiry(hours: number = 1): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

export async function sendVerificationEmail(
  email: string,
  emailService: EmailService,
): Promise<{ code: string; expiresAt: Date }> {
  const code = generateCode();
  const expiresAt = generateExpiry(1);

  await emailService.sendVerification(email, code);

  return { code, expiresAt };
}

export async function sendPasswordResetEmail(
  email: string,
  emailService: EmailService,
): Promise<{ code: string; expiresAt: Date }> {
  const code = generateCode();
  const expiresAt = generateExpiry(1);

  await emailService.sendPasswordReset(email, code);

  return { code, expiresAt };
}