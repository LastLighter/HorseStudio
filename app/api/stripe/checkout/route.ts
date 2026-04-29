import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { stripeCustomers } from "@/db/schema";
import { auth } from "@/lib/auth";
import { creditPackages, type CreditPackageId, stripe } from "@/lib/stripe";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  const body = (await request.json()) as { packageId?: CreditPackageId };
  if (!body.packageId || !(body.packageId in creditPackages)) {
    return NextResponse.json({ error: "无效点数包" }, { status: 400 });
  }

  const pkg = creditPackages[body.packageId];

  const existing = await db.query.stripeCustomers.findFirst({
    where: eq(stripeCustomers.userId, session.user.id),
  });

  let stripeCustomerId = existing?.stripeCustomerId;
  if (!stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: session.user.email,
      metadata: { userId: session.user.id },
    });
    stripeCustomerId = customer.id;

    await db.insert(stripeCustomers).values({
      userId: session.user.id,
      stripeCustomerId,
    });
  }

  const origin = new URL(request.url).origin;
  const checkoutSession = await stripe.checkout.sessions.create({
    mode: "payment",
    customer: stripeCustomerId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pkg.priceCents,
          product_data: {
            name: `${pkg.name} 点数包`,
            description: `${pkg.credits} 点视频生成额度`,
          },
        },
      },
    ],
    metadata: {
      userId: session.user.id,
      credits: String(pkg.credits),
      packageId: body.packageId,
    },
    success_url: `${origin}/?payment=success`,
    cancel_url: `${origin}/?payment=cancel`,
  });

  return NextResponse.json({ url: checkoutSession.url });
}
