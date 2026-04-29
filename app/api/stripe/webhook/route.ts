import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import Stripe from "stripe";

import { db } from "@/db";
import { creditLedger, stripeEvents } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "缺少签名" }, { status: 400 });
  }

  const payload = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(
      payload,
      signature,
      getEnv().STRIPE_WEBHOOK_SECRET,
    );
  } catch {
    return NextResponse.json({ error: "签名校验失败" }, { status: 400 });
  }

  const exists = await db.query.stripeEvents.findFirst({
    where: eq(stripeEvents.eventId, event.id),
  });
  if (exists?.processed) {
    return NextResponse.json({ ok: true });
  }

  if (event.type === "checkout.session.completed") {
    const checkout = event.data.object as Stripe.Checkout.Session;
    const userId = checkout.metadata?.userId;
    const credits = Number(checkout.metadata?.credits ?? "0");

    if (userId && credits > 0) {
      await db.insert(creditLedger).values({
        userId,
        amount: credits,
        reason: "PURCHASE",
        referenceId: checkout.id,
        metadata: JSON.stringify({
          source: "stripe",
          packageId: checkout.metadata?.packageId ?? null,
        }),
      });
    }
  }

  if (exists) {
    await db
      .update(stripeEvents)
      .set({ processed: true })
      .where(eq(stripeEvents.id, exists.id));
  } else {
    await db.insert(stripeEvents).values({
      eventId: event.id,
      eventType: event.type,
      processed: true,
    });
  }

  return NextResponse.json({ ok: true });
}
