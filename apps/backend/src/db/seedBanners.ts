// Opt-in example banners for demos. NOT run automatically (never at server start or in migrations).
// Run: npm run seed:banners --workspace=@troyka/backend
// Inserts two banners using the static artwork in frontend/public/banners, only when the Banner table is empty.
// The super admin can edit, replace the picture or delete them like any other banner.
import { prisma } from './prisma';

const EXAMPLES = [
  { title: 'Каждая сделка в открытой статистике', text: 'Следите за стратегиями и выбирайте те, что вам подходят.', buttonLabel: 'К стратегиям', linkUrl: '/strategies', image: '/banners/default-candles.svg' },
  { title: 'Сигналы с объяснением', text: 'Понятные условия входа, стоп и сопровождение позиции.', buttonLabel: 'Аналитика', linkUrl: '/analytics', image: '/banners/default-globe.svg' },
];

const existing = await prisma.banner.count();
if (existing > 0) {
  console.log(`Banner table already has ${existing} row(s); nothing seeded.`);
} else {
  for (const [i, b] of EXAMPLES.entries()) await prisma.banner.create({ data: { ...b, sortOrder: i } });
  console.log(`Seeded ${EXAMPLES.length} example banners.`);
}
await prisma.$disconnect();
