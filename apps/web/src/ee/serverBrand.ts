import type { ServerBrand } from '@/utils/brand';
import { ZUNA_BRAND } from './brand';

export default async function serverBrand(): Promise<ServerBrand> {
  return { name: ZUNA_BRAND.name, icon: ZUNA_BRAND.icon };
}
