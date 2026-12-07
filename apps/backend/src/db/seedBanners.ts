// Opt-in example banner for demos. NOT run automatically (never at server start or in migrations).
// Run: npm run seed:banners --workspace=@troyka/backend
// Inserts three VantoraFX hero banners (frontend/public/banners/hero-vantora-wide.webp, hero-bull.webp, hero-bear.webp), only when the Banner table is empty.
// The picture already contains all the text, so title/text/button are empty (no overlay); the whole banner links to
// the Strategies page. The super admin can edit, replace the picture or delete it like any other banner.
// (The older SVG examples default-candles.svg / default-globe.svg stay in public/banners but are no longer seeded:
// they are 16:5 with text overlays and do not match the hero look.)
import { prisma } from './prisma';

const EXAMPLES = [
  { title: '', text: '', buttonLabel: '', linkUrl: '/strategies', image: '/banners/hero-vantora-wide.webp' },
  { title: '', text: '', buttonLabel: '', linkUrl: '/strategies', image: '/banners/hero-bull.webp' },
  { title: '', text: '', buttonLabel: '', linkUrl: '/strategies', image: '/banners/hero-bear.webp' },
];

const existing = await prisma.banner.count();
if (existing > 0) {
  console.log(`Banner table already has ${existing} row(s); nothing seeded.`);
} else {
  for (const [i, b] of EXAMPLES.entries()) await prisma.banner.create({ data: { ...b, active: true, sortOrder: i } });
  console.log(`Seeded ${EXAMPLES.length} example banner(s).`);
}
await prisma.$disconnect();
