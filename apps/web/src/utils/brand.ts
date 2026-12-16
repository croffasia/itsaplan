import { APP_NAME, APP_SITE_URL } from './app';

// What the app shows of the instance it runs on: its name, whether the mark (`BrandMark`)
// is drawn, the icon of the browser tab (null keeps the app's own) and where the name on a
// public page links. A build can give its own through `useBrand`.
export interface Brand {
  name: string;
  mark: boolean;
  icon: string | null;
  url: string;
}

// What the server knows of the brand: the page's title and the tab's icon.
export type ServerBrand = Pick<Brand, 'name' | 'icon'>;

export const PRODUCT_BRAND: Brand = { name: APP_NAME, mark: true, icon: null, url: APP_SITE_URL };
