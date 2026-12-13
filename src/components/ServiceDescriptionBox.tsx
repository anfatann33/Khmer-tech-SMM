"use client";

import type { Locale } from "@/lib/i18n/dictionaries";
import type { ServiceSpecs } from "@/lib/service-description";

interface ServiceDescriptionBoxProps {
  specs: ServiceSpecs;
  customNote?: string | null;
  locale: Locale;
}

export function ServiceDescriptionBox({
  specs,
  customNote,
  locale,
}: ServiceDescriptionBoxProps) {
  const isKm = locale === "km";

  const notes = isKm
    ? [
        "នៅពេលសេវាកម្មមានការបញ្ជាទិញច្រើន ល្បឿនចាប់ផ្តើមអាចប្រែប្រួលបន្តិច។",
        "សូមជៀសវាងការបញ្ជាទិញលើកទី ២ លើ Link ដដែល រហូតដល់ការបញ្ជាទិញបច្ចុប្បន្នបានបញ្ចប់ (Completed) ជាមុនសិន។",
        "ប្រសិនបើអ្នកជួបបញ្ហាណាមួយជាមួយសេវាកម្ម សូមទាក់ទងមកក្រុមជំនួយ (Support Box ឬ Telegram) ដើម្បីទទួលជំនួយ។",
        "កុំដាក់ Link គណនីឯកជន (Private Account) ឬ Link ឯកជន។ ការបញ្ជាទិញសម្រាប់គណនី Private នឹងមិនដំណើរការ ហើយអាចមិនត្រូវបានបង្វិលសងប្រាក់វិញទេ។",
      ]
    : [
        "When the service is experiencing high demand, the starting speed may vary.",
        "Please avoid placing a second order on the same link until the current order is fully completed in the system.",
        "If you encounter any issues with the service, kindly reach out to our support team for assistance.",
        "Do not place orders for private accounts or private links. Orders for private content will not be processed and may not be refunded.",
      ];

  return (
    <div className="space-y-1.5">
      <div className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
        {isKm ? "ការពិពណ៌នាសេវាកម្ម (Description)" : "Description"}
      </div>
      <div className="rounded-xl border border-sky-200 border-l-4 border-l-sky-600 bg-sky-50/50 p-4 text-xs sm:text-sm text-slate-800 space-y-3 leading-relaxed">
        {customNote && customNote.trim() !== "" && (
          <p className="text-slate-700 font-medium">{customNote}</p>
        )}

        <div className="space-y-1 font-medium">
          <div>
            <span className="text-slate-500">{isKm ? "តំណភ្ជាប់ (Link):" : "Link:"}</span>{" "}
            <strong className="text-slate-900">{isKm ? specs.linkKm : specs.linkEn}</strong>
          </div>
          <div>
            <span className="text-slate-500">{isKm ? "ចាប់ផ្តើម (Start):" : "Start:"}</span>{" "}
            <strong className="text-slate-900">{isKm ? specs.startKm : specs.startEn}</strong>
          </div>
          <div>
            <span className="text-slate-500">{isKm ? "ល្បឿន (Speed):" : "Speed:"}</span>{" "}
            <strong className="text-slate-900">{isKm ? specs.speedKm : specs.speedEn}</strong>
          </div>
          <div>
            <span className="text-slate-500">{isKm ? "ធានា (Refill):" : "Refill:"}</span>{" "}
            <strong className="text-slate-900">{isKm ? specs.refillKm : specs.refillEn}</strong>
          </div>
        </div>

        <div className="pt-2 border-t border-sky-200/70 space-y-1.5">
          <div className="font-bold text-slate-900">
            {isKm ? "ចំណាំសំខាន់ៗ (Important Notes):" : "Important Notes:"}
          </div>
          <ul className="space-y-1 text-slate-700 list-none">
            {notes.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-sky-600 font-bold">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
