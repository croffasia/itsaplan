import { PRODUCT_BRAND, type ServerBrand } from '@/utils/brand';

// The name and the tab's icon the server puts in a page's head and the app's manifest,
// before the browser runs `useBrand`. A build can give the instance's own.
export default async function serverBrand(): Promise<ServerBrand> {
  return { name: PRODUCT_BRAND.name, icon: PRODUCT_BRAND.icon };
}
