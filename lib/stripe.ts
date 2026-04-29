import Stripe from "stripe";

import { getEnv } from "@/lib/env";

export const stripe = new Stripe(getEnv().STRIPE_SECRET_KEY);

export const creditPackages = {
  starter: { name: "Starter", credits: 60, priceCents: 990 },
  pro: { name: "Pro", credits: 180, priceCents: 2490 },
  studio: { name: "Studio", credits: 480, priceCents: 5990 },
} as const;

export type CreditPackageId = keyof typeof creditPackages;
