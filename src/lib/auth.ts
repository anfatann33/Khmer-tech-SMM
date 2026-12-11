import crypto from "node:crypto";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendWelcomeEmail } from "@/lib/mailer";
import type { UserRole } from "@prisma/client";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

const googleProvider = isGoogleAuthConfigured()
  ? [
      Google({
        clientId: process.env.GOOGLE_CLIENT_ID!.trim(),
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      }),
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  },
  pages: {
    signIn: "/login",
  },
  trustHost: true,
  providers: [
    ...googleProvider,
    Credentials({
      name: "Email and Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials) {
        const parsed = loginSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const email = parsed.data.email.toLowerCase();
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            email: true,
            name: true,
            passwordHash: true,
            role: true,
          },
        });

        if (!user || !user.passwordHash.startsWith("$2")) return null;

        const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "google") {
        const email = user.email?.trim().toLowerCase();
        if (!email) return false;

        const emailVerified = (profile as { email_verified?: boolean } | undefined)
          ?.email_verified;
        if (emailVerified === false) return false;

        const existing = await prisma.user.findUnique({
          where: { email },
          select: { id: true, role: true },
        });

        const bootstrapAdminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || "")
          .trim()
          .toLowerCase();
        const shouldBeAdmin =
          Boolean(bootstrapAdminEmail) && email === bootstrapAdminEmail;

        if (!existing) {
          const displayName =
            user.name?.trim() || email.split("@")[0] || "Customer";
          await prisma.user.create({
            data: {
              email,
              name: displayName.slice(0, 80),
              passwordHash: `oauth-google:${crypto.randomBytes(24).toString("hex")}`,
              role: shouldBeAdmin ? "ADMIN" : "CUSTOMER",
            },
          });
          void sendWelcomeEmail({
            to: email,
            name: displayName.slice(0, 80),
          });
        } else if (shouldBeAdmin && existing.role !== "ADMIN") {
          await prisma.user.update({
            where: { id: existing.id },
            data: { role: "ADMIN" },
          });
        }
      }
      return true;
    },
    async jwt({ token, user, account }) {
      if (account?.provider === "google" && user?.email) {
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email.trim().toLowerCase() },
          select: { id: true, role: true, name: true, email: true },
        });
        if (dbUser) {
          token.id = dbUser.id;
          token.role = dbUser.role;
          token.name = dbUser.name;
          token.email = dbUser.email;
        }
      } else if (user) {
        token.id = user.id;
        token.role = (user as { role?: UserRole }).role ?? "CUSTOMER";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.id ?? "");
        session.user.role = (token.role as UserRole) ?? "CUSTOMER";
      }
      return session;
    },
  },
});

export async function getSessionUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    role: session.user.role,
  };
}
