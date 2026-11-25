import type { Config } from "../config.js";

export interface PaymentService {
  isConfigured(): boolean;
  getPlanForUser(plan: "free" | "pro"): { plan: string; priceId: string };
  createCheckoutSession(plan: "free" | "pro", successUrl: string, cancelUrl: string): Promise<{ url: string }>;
}

export class StripePaymentService implements PaymentService {
  private stripe: any = null;

  constructor(private config: Config) {
    if (config.payment.provider === "stripe" && config.payment.apiKey) {
      const Stripe = require("stripe");
      this.stripe = new Stripe(config.payment.apiKey, { apiVersion: "2025-02-28" });
    }
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  getPlanForUser(plan: "free" | "pro"): { plan: string; priceId: string } {
    const priceId = plan === "pro" ? this.config.payment.priceIds.pro : this.config.payment.priceIds.free;
    return { plan, priceId };
  }

  async createCheckoutSession(
    plan: "free" | "pro",
    successUrl: string,
    cancelUrl: string,
  ): Promise<{ url: string }> {
    if (!this.stripe) throw new Error("Stripe not configured");
    const priceId = plan === "pro" ? this.config.payment.priceIds.pro : this.config.payment.priceIds.free;
    const session = await this.stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
    return { url: session.url };
  }
}

export class DisabledPaymentService implements PaymentService {
  isConfigured(): boolean {
    return false;
  }

  getPlanForUser(plan: "free" | "pro"): { plan: string; priceId: string } {
    return { plan, priceId: "" };
  }

  async createCheckoutSession(
    _plan: "free" | "pro",
    _successUrl: string,
    _cancelUrl: string,
  ): Promise<{ url: string }> {
    throw new Error("Payment is not configured.");
  }
}