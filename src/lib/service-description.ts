export interface ServiceSpecs {
  linkEn: string;
  linkKm: string;
  startEn: string;
  startKm: string;
  speedEn: string;
  speedKm: string;
  refillEn: string;
  refillKm: string;
}

function normalizeAscii(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractServiceSpecs(params: {
  providerName: string;
  providerCategory: string;
  type: string;
  supportsRefill: boolean;
}): ServiceSpecs {
  const name = normalizeAscii(params.providerName);
  const category = normalizeAscii(params.providerCategory);
  const combined = `${name} ${category}`.toLowerCase();

  // 1. Link requirement
  let linkEn = "Public Target Full Link (https://...)";
  let linkKm = "តំណភ្ជាប់គោលដៅពេញលេញជា Public (https://...)";
  if (/follower|subscriber|member|channel|page|profile/i.test(combined) &&
      !/like|comment|view|play|reel|video|share|save/i.test(name.toLowerCase())) {
    linkEn = "Public Profile / Page / Channel Full Link";
    linkKm = "តំណភ្ជាប់ Profile / Page / Channel ពេញលេញ (Public)";
  } else if (/view|play|reel|video|short|post|like|comment|share|save/i.test(combined)) {
    linkEn = "Public Post / Video / Reel Full Link";
    linkKm = "តំណភ្ជាប់ Post / Video / Reel ពេញលេញ (Public)";
  }

  // 2. Start time
  let startEn = "0-1 Hour";
  let startKm = "0-1 ម៉ោង";
  const rangeStartMatch = name.match(/\b(\d+\s*-\s*\d+\s*(?:hrs?|hours?|mins?|minutes?))\b/i);
  if (/\binstant\b/i.test(combined)) {
    startEn = "Instant";
    startKm = "ភ្លាមៗ (Instant)";
  } else if (rangeStartMatch) {
    const val = rangeStartMatch[1].replace(/\s+/g, "").replace(/hrs?/i, " Hours");
    startEn = val;
    startKm = val.replace(/Hours?/i, "ម៉ោង");
  } else if (/super\s*fast/i.test(combined)) {
    startEn = "Instant / Super Fast";
    startKm = "ភ្លាមៗ / លឿនខ្លាំង";
  }

  // 3. Speed
  let speedEn = "Standard";
  let speedKm = "ធម្មតា";
  const speedMatch = name.match(/(\d+(?:\.\d+)?[kKmM]?(?:\s*-\s*\d+(?:\.\d+)?[kKmM]?)?\s*\/\s*days?)/i);
  if (speedMatch) {
    const cleaned = speedMatch[1]
      .replace(/\s+/g, "")
      .replace(/\/days?/i, " per day");
    speedEn = cleaned;
    speedKm = cleaned.replace(" per day", " ក្នុង ១ ថ្ងៃ");
  } else if (/fast speed/i.test(combined)) {
    speedEn = "Fast";
    speedKm = "លឿន";
  } else if (/medium speed/i.test(combined)) {
    speedEn = "Medium";
    speedKm = "មធ្យម";
  } else if (/slow speed/i.test(combined)) {
    speedEn = "Slow / Gradual";
    speedKm = "យឺតៗ / ថេរ";
  }

  // 4. Refill
  let refillEn = params.supportsRefill ? "Refill Available" : "No Refill";
  let refillKm = params.supportsRefill ? "មានធានា Refill" : "គ្មាន Refill (No Refill)";

  const refillDaysMatch = name.match(/\bREFILL\s*(\d+)\s*D(?:AYS?)?\b/i);
  if (/\bno\s*refill\b/i.test(combined)) {
    refillEn = "No Refill";
    refillKm = "គ្មាន Refill (No Refill)";
  } else if (refillDaysMatch) {
    const days = refillDaysMatch[1];
    refillEn = `${days} Days`;
    refillKm = `${days} ថ្ងៃ`;
  } else if (/\blifetime\b/i.test(combined)) {
    refillEn = "Lifetime";
    refillKm = "ពេញមួយជីវិត (Lifetime)";
  }

  return {
    linkEn,
    linkKm,
    startEn,
    startKm,
    speedEn,
    speedKm,
    refillEn,
    refillKm,
  };
}
