import { DrizzleAdapter } from "@auth/drizzle-adapter";
import NextAuth, { type NextAuthOptions } from "next-auth";
import EmailProvider from "next-auth/providers/email";
import GoogleProvider from "next-auth/providers/google";
import { Resend } from "resend";

import { db } from "@/db";
import { getEnv } from "@/lib/env";

const env = getEnv();

const resend = new Resend(env.RESEND_API_KEY);

export const authOptions: NextAuthOptions = {
  adapter: DrizzleAdapter(db),
  session: { strategy: "database" },
  providers: [
    GoogleProvider({
      clientId: env.AUTH_GOOGLE_ID,
      clientSecret: env.AUTH_GOOGLE_SECRET,
    }),
    EmailProvider({
      from: env.EMAIL_FROM,
      maxAge: 60 * 10,
      async sendVerificationRequest({ identifier, url, provider }) {
        await resend.emails.send({
          from: provider.from as string,
          to: identifier,
          subject: "登录 HorseVideo",
          html: `<p>点击下方链接登录 HorseVideo（10 分钟内有效）：</p><p><a href="${url}">${url}</a></p>`,
        });
      },
    }),
  ],
  callbacks: {
    session({ session, user }) {
      if (session.user) {
        session.user.id = user.id;
      }
      return session;
    },
  },
  pages: {
    signIn: "/",
  },
};

export const authHandler = NextAuth(authOptions);
