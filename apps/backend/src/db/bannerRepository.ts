import { prisma } from './prisma';
import { inDateRange, type BannerInput } from './bannerValidation';

export type { BannerInput };

export interface BannerDTO {
  id: string;
  title: string;
  text: string;
  buttonLabel: string;
  linkUrl: string;
  image: string;
  active: boolean;
  sortOrder: number;
  startsAt: string | null;
  endsAt: string | null;
}

type Row = Awaited<ReturnType<typeof prisma.banner.findFirstOrThrow>>;

const toDto = (r: Row): BannerDTO => ({
  id: r.id,
  title: r.title,
  text: r.text,
  buttonLabel: r.buttonLabel,
  linkUrl: r.linkUrl,
  image: r.image,
  active: r.active,
  sortOrder: r.sortOrder,
  startsAt: r.startsAt ? r.startsAt.toISOString() : null,
  endsAt: r.endsAt ? r.endsAt.toISOString() : null,
});

const ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

/** Everything, for the super admin editor. */
export async function listAllBanners(): Promise<BannerDTO[]> {
  return (await prisma.banner.findMany({ orderBy: ORDER })).map(toDto);
}

/** What the home page shows: active and inside their date window, in the configured order. */
export async function listVisibleBanners(now = new Date()): Promise<BannerDTO[]> {
  const rows = await prisma.banner.findMany({ where: { active: true }, orderBy: ORDER });
  return rows.filter((r) => inDateRange(r.startsAt, r.endsAt, now)).map(toDto);
}

export async function createBanner(input: BannerInput): Promise<BannerDTO> {
  const max = await prisma.banner.aggregate({ _max: { sortOrder: true } });
  return toDto(await prisma.banner.create({ data: { ...input, sortOrder: (max._max.sortOrder ?? -1) + 1 } }));
}

export async function updateBanner(id: string, input: Partial<BannerInput>): Promise<BannerDTO | null> {
  try {
    return toDto(await prisma.banner.update({ where: { id }, data: input }));
  } catch {
    return null;
  }
}

export async function deleteBanner(id: string): Promise<boolean> {
  return (await prisma.banner.deleteMany({ where: { id } })).count > 0;
}

/** `ids` in the desired order; unknown ids are ignored, banners not listed keep their relative place after them. */
export async function reorderBanners(ids: string[]): Promise<void> {
  const existing = (await prisma.banner.findMany({ orderBy: ORDER, select: { id: true } })).map((b) => b.id);
  const known = new Set(existing);
  const first = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i);
  const rest = existing.filter((id) => !first.includes(id));
  await prisma.$transaction([...first, ...rest].map((id, i) => prisma.banner.update({ where: { id }, data: { sortOrder: i } })));
}
