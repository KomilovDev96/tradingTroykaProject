import { prisma } from './prisma';
import { readSetting, writeSetting } from './aiRepository';
import { readSocials, type AuthorInput, type Socials } from './authorValidation';

export type { AuthorInput };

export interface AuthorDTO {
  id: string;
  name: string;
  bio: string;
  about: string;
  socials: Socials;
  avatar: string | null;
  color: string;
  sortOrder: number;
}

const ASSIGN_KEY = 'strategy.authors';
export const STRATEGY_IDS = ['TROYKA', 'TROYKA_H1', 'AI', 'AI_LONG', 'FIBO_QM', 'FIBO_QM_H1', 'FIBO_QM_H4', 'FIBO_QM_M5', 'SR_ZONE', 'ZONA_SHAM', 'TREND_FIBO', 'KUNLIK_BIAS', 'SNR_KVAZIMODO', 'BIAS_SNR', 'MONTH_MID', 'BANK_SWEEP', 'TR_FIBO', 'ZONA_TROYKA', 'HOURLY_TROIKA', 'BRAT_30', 'TROYKA_30', 'SNR_STRATEGY'] as const;
export type Assignments = Partial<Record<(typeof STRATEGY_IDS)[number], string>>;

const toDto = (r: { id: string; name: string; bio: string; about: string; socials: unknown; avatar: string | null; color: string; sortOrder: number }): AuthorDTO => ({
  id: r.id,
  name: r.name,
  bio: r.bio,
  about: r.about,
  socials: readSocials(r.socials),
  avatar: r.avatar,
  color: r.color,
  sortOrder: r.sortOrder,
});

export async function listAuthors(): Promise<AuthorDTO[]> {
  return (await prisma.author.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })).map(toDto);
}

export async function readAssignments(): Promise<Assignments> {
  try {
    const parsed = JSON.parse((await readSetting(ASSIGN_KEY)) || '{}') as Assignments;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveAssignments(next: Assignments): Promise<Assignments> {
  const ids = new Set((await prisma.author.findMany({ select: { id: true } })).map((a) => a.id));
  const clean: Assignments = {};
  for (const s of STRATEGY_IDS) {
    const v = next[s];
    if (typeof v === 'string' && ids.has(v)) clean[s] = v;
  }
  await writeSetting(ASSIGN_KEY, JSON.stringify(clean));
  return clean;
}

export async function createAuthor(input: AuthorInput): Promise<AuthorDTO> {
  const max = await prisma.author.aggregate({ _max: { sortOrder: true } });
  return toDto(await prisma.author.create({ data: { ...input, sortOrder: (max._max.sortOrder ?? -1) + 1 } }));
}

export async function updateAuthor(id: string, input: Partial<AuthorInput>): Promise<AuthorDTO | null> {
  try {
    return toDto(await prisma.author.update({ where: { id }, data: input }));
  } catch {
    return null;
  }
}

/** Deleting an author also frees its strategies (they fall back to "no author"). */
export async function deleteAuthor(id: string): Promise<boolean> {
  const deleted = await prisma.author.deleteMany({ where: { id } });
  if (deleted.count === 0) return false;
  const current = await readAssignments();
  const next = Object.fromEntries(Object.entries(current).filter(([, v]) => v !== id)) as Assignments;
  await writeSetting(ASSIGN_KEY, JSON.stringify(next));
  return true;
}
