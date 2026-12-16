import { SearchClient } from '@/components/SearchClient';
import { fetchAreas, fetchSearchDoctors, fetchSpecialties } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const [{ items: specialties }, { items: areas }, searchRes] = await Promise.all([
    fetchSpecialties(),
    fetchAreas(),
    fetchSearchDoctors(sp),
  ]);

  return (
    <SearchClient
      initialItems={searchRes.items}
      specialties={specialties}
      areas={areas}
      initialParams={sp}
      initialPreview={searchRes.isPreview}
    />
  );
}
