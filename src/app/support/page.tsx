import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { getServerI18n } from "@/lib/i18n/server";
import { SupportClient } from "@/components/SupportClient";

export const dynamic = "force-dynamic";

export default async function SupportPage(props: {
  searchParams: Promise<{ ticket?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login?callbackUrl=/support");
  }

  const [{ locale }, params, tickets] = await Promise.all([
    getServerI18n(),
    props.searchParams,
    prisma.supportTicket.findMany({
      where: { userId: user.id },
      include: {
        messages: {
          include: { sender: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <SupportClient
      locale={locale}
      initialSelectedTicketId={params.ticket ?? null}
      initialTickets={tickets.map((t) => ({
        id: t.id,
        ticketNumber: t.ticketNumber,
        category: t.category,
        orderNumber: t.orderNumber,
        subject: t.subject,
        status: t.status,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        messages: t.messages.map((m) => ({
          id: m.id,
          senderName: m.sender.name,
          senderRole: m.senderRole,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
      }))}
    />
  );
}
