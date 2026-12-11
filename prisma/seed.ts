import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { syncCatalogFromProvider } from "../src/lib/catalog-sync";
import { DemoSmmProviderClient } from "../src/lib/smmfollows/demo-provider";

const prisma = new PrismaClient();

async function main() {
  console.log("[seed] Initializing StoreSettings...");
  await prisma.storeSettings.upsert({
    where: { id: "default" },
    create: {
      id: "default",
      brandName: "Khmer Tech SMM",
      defaultMarkupPercent: "35.0000",
      currency: "USD",
    },
    update: {},
  });

  console.log("[seed] Syncing Demo Mode sample services...");
  const summary = await syncCatalogFromProvider(
    new DemoSmmProviderClient("SMMFOLLOWS"),
    {
      provider: "SMMFOLLOWS",
      activateSupportedNew: true,
    }
  );
  console.log("[seed] Legacy Demo catalog synced:", summary);

  const smmgenSummary = await syncCatalogFromProvider(
    new DemoSmmProviderClient("SMMGEN"),
    {
      provider: "SMMGEN",
      activateSupportedNew: false,
    }
  );
  console.log("[seed] SMMGen Demo catalog synced (unpublished for review):", smmgenSummary);

  // Add helpful bilingual descriptions to seeded demo services if not yet customized
  const descriptions: Record<number, { en: string; km: string }> = {
    1001: {
      en: "High-quality Instagram followers with 30-day automatic refill eligibility. Public profile required.",
      km: "អ្នកតាមដាន Instagram គុណភាពខ្ពស់ មានការធានាបំពេញបន្ថែម ៣០ ថ្ងៃ។ ត្រូវការគណនីសាធារណៈ។",
    },
    1002: {
      en: "Fast likes on any public Instagram post or Reel. Starts within minutes.",
      km: "ការចុច Like លឿនសម្រាប់ផុស ឬ Reel Instagram សាធារណៈ។ ចាប់ផ្ដើមក្នុងរយៈពេលប៉ុន្មាននាទី។",
    },
    1003: {
      en: "Submit your own custom comments (one per line). Priced per 1,000 comments.",
      km: "បញ្ចូលមតិផ្ទាល់ខ្លួនរបស់អ្នក (មួយមតិក្នុងមួយបន្ទាត់)។ គិតថ្លៃតាម ១,០០០ មតិ។",
    },
    2001: {
      en: "Real-looking TikTok followers with refill support and gradual natural speed.",
      km: "អ្នកតាមដាន TikTok លឿន និងធម្មជាតិ មានការគាំទ្រ Refill។",
    },
    2002: {
      en: "Ultra-fast TikTok video views to boost reach and discoverability.",
      km: "ចំនួនអ្នកមើលវីដេអូ TikTok លឿនបំផុត ដើម្បីបង្កើនការមើលឃើញ។",
    },
    2003: {
      en: "Fixed-price starter package: 1,000 TikTok views + 100 likes on one public video link.",
      km: "កញ្ចប់ចាប់ផ្ដើមតម្លៃថេរ៖ អ្នកមើល ១,០០០ + ឡៃ ១០០ សម្រាប់វីដេអូ TikTok មួយ។",
    },
    3001: {
      en: "Facebook Page followers suitable for Cambodian businesses and creators. Refill supported.",
      km: "អ្នកតាមដានទំព័រ Facebook សម្រាប់អាជីវកម្ម និងអ្នកបង្កើតមាតិកាកម្ពុជា។ មាន Refill។",
    },
    3002: {
      en: "Mix of Like and Love reactions on public Facebook posts.",
      km: "ប្រតិកម្ម Like និង Love ចម្រុះសម្រាប់ផុស Facebook សាធារណៈ។",
    },
    4001: {
      en: "High-retention YouTube video views with 30-day refill protection.",
      km: "អ្នកមើលវីដេអូ YouTube រក្សាពេលមើលខ្ពស់ មានការធានា Refill ៣០ ថ្ងៃ។",
    },
    4002: {
      en: "Custom YouTube comments — enter one comment per line in English or Khmer.",
      km: "មតិ YouTube ផ្ទាល់ខ្លួន — បញ្ចូលមួយមតិក្នុងមួយបន្ទាត់ ជាភាសាអង់គ្លេស ឬខ្មែរ។",
    },
    5001: {
      en: "Non-drop Telegram channel members for public channels with refill support.",
      km: "សមាជិកឆានែល Telegram មិនធ្លាក់ចុះ សម្រាប់ឆានែលសាធារណៈ មាន Refill។",
    },
  };

  for (const [providerServiceId, desc] of Object.entries(descriptions)) {
    await prisma.service.updateMany({
      where: {
        providerServiceId: Number(providerServiceId),
        customDescriptionEn: null,
      },
      data: {
        customDescriptionEn: desc.en,
        customDescriptionKm: desc.km,
      },
    });
  }

  // Create a demo customer account for easy local testing
  const demoCustomerEmail = "customer@khmertech.local";
  const existingCustomer = await prisma.user.findUnique({
    where: { email: demoCustomerEmail },
  });
  if (!existingCustomer) {
    const hash = await bcrypt.hash("DemoCustomer123!", 10);
    await prisma.user.create({
      data: {
        email: demoCustomerEmail,
        name: "Sokha Demo",
        passwordHash: hash,
        role: "CUSTOMER",
      },
    });
    console.log(`[seed] Created demo customer: ${demoCustomerEmail}`);
  }

  console.log("[seed] Done.");
}

main()
  .catch((err) => {
    console.error("[seed] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
