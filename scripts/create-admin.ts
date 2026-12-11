import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  const email = (
    parseArg("--email") ||
    process.env.ADMIN_BOOTSTRAP_EMAIL ||
    ""
  )
    .trim()
    .toLowerCase();
  const password = (
    parseArg("--password") ||
    process.env.ADMIN_BOOTSTRAP_PASSWORD ||
    ""
  ).trim();
  const name = (
    parseArg("--name") ||
    process.env.ADMIN_BOOTSTRAP_NAME ||
    "Khmer Tech Admin"
  ).trim();
  const force = process.argv.includes("--force");

  if (!email || !email.includes("@")) {
    console.error(
      "Usage: npm run admin:bootstrap -- --email admin@example.com --password <strong-password> [--name \"Admin Name\"]"
    );
    console.error("Or set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD in .env.");
    process.exit(1);
  }

  if (password.length < 10) {
    console.error("Error: Admin password must be at least 10 characters long.");
    process.exit(1);
  }

  const existingAdminCount = await prisma.user.count({
    where: { role: "ADMIN" },
  });

  if (existingAdminCount > 0 && !force) {
    console.log(
      `An admin account already exists (${existingAdminCount}). Pass --force to create or promote another admin.`
    );
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      name,
      passwordHash,
      role: "ADMIN",
    },
    update: {
      name,
      passwordHash,
      role: "ADMIN",
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
    },
  });

  console.log(`Admin account ready: ${user.email} (${user.role})`);
}

main()
  .catch((err) => {
    console.error("Failed to bootstrap admin:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
