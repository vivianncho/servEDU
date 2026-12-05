/* Real schools on ServEDU. Safe to run anywhere, including production:
 *   npm run schools
 * Adds missing schools and email domains. Never deletes anything and never
 * overwrites changes made in /admin/schools (name, colors, hidden/shown). */
import { PrismaClient } from "@prisma/client";
import type { CampusConfig } from "./campuses";

export const REAL_SCHOOLS: CampusConfig[] = [
  {
    slug: "case-western",
    name: "Case Western Reserve University",
    shortName: "Case Western",
    city: "Cleveland, OH",
    timezone: "America/New_York",
    // Student addresses look like abc123@case.edu.
    domains: ["case.edu"],
    colorPrimary: "#0a304e", // CWRU blue
    colorAccent: "#62a8e5", // light blue accent
  },
];

export async function upsertRealSchools(db: PrismaClient) {
  for (const s of REAL_SCHOOLS) {
    const existing = await db.campus.findUnique({ where: { slug: s.slug } });
    const campus =
      existing ??
      (await db.campus.create({
        data: { slug: s.slug, name: s.name, shortName: s.shortName, city: s.city, timezone: s.timezone, colorPrimary: s.colorPrimary, colorAccent: s.colorAccent },
      }));
    for (const domain of s.domains) {
      const owner = await db.campusDomain.findUnique({ where: { domain } });
      if (!owner) await db.campusDomain.create({ data: { domain, campusId: campus.id } });
      else if (owner.campusId !== campus.id) console.warn(`[schools] @${domain} already belongs to another school; skipped.`);
    }
    if (!existing) console.log(`[schools] added ${s.name}`);
  }
}

if (process.argv[1]?.endsWith("schools.ts")) {
  const db = new PrismaClient();
  upsertRealSchools(db)
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
