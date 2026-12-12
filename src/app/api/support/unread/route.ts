import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ tickets: [] }, { status: 200 });
  }

  const answeredTickets = await prisma.supportTicket.findMany({
    where: {
      userId: user.id,
      status: "ANSWERED",
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      ticketNumber: true,
      subject: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({
    tickets: answeredTickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      updatedAt: t.updatedAt.toISOString(),
    })),
  });
}
