import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Khmer } from "next/font/google";
import "./globals.css";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getConfiguredSmmMode } from "@/lib/env";
import { getServerI18n } from "@/lib/i18n/server";
import { AppShell } from "@/components/AppShell";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const notoKhmer = Noto_Sans_Khmer({
  subsets: ["khmer"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-khmer",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  let brand = "Khmer Tech SMM";
  try {
    const settings = await prisma.storeSettings.findUnique({ where: { id: "default" } });
    if (settings?.brandName) brand = settings.brandName;
  } catch {
    // Fallback during build when database is not yet connected
  }
  return {
    title: `${brand} — Social Media Marketing Panel`,
    description:
      "Fast, transparent SMM services in Cambodia with English and Khmer support, wallet balance, mass orders, and live order tracking.",
    icons: {
      icon: "/logo.jpg",
      apple: "/logo.jpg",
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [{ locale, t }, sessionUser] = await Promise.all([
    getServerI18n(),
    getSessionUser().catch(() => null),
  ]);

  let brandName = "Khmer Tech SMM";
  let currency = "USD";
  try {
    const settings = await prisma.storeSettings.upsert({
      where: { id: "default" },
      create: { id: "default", brandName: "Khmer Tech SMM" },
      update: {},
    });
    brandName = settings.brandName;
    currency = settings.currency;
  } catch {
    // Fallback during build when database is not yet connected
  }

  let userWithWallet: {
    id: string;
    name: string;
    email: string;
    role: "CUSTOMER" | "ADMIN";
    walletBalance: string;
  } | null = null;

  if (sessionUser) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: sessionUser.id },
        select: { walletBalance: true },
      });
      userWithWallet = {
        ...sessionUser,
        walletBalance: dbUser?.walletBalance.toString() ?? "0.0000",
      };
    } catch {
      userWithWallet = {
        ...sessionUser,
        walletBalance: "0.0000",
      };
    }
  }

  const mode = getConfiguredSmmMode();

  return (
    <html lang={locale} className={`${jakarta.variable} ${notoKhmer.variable}`}>
      <body className="antialiased">
        <AppShell
          brandName={brandName}
          mode={mode}
          locale={locale}
          currency={currency}
          user={userWithWallet}
          t={t}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
