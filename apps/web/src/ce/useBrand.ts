'use client';

import { PRODUCT_BRAND, type Brand } from '@/utils/brand';

// The product's name and mark. A build can show the instance's own in their place.
export default function useBrand(): Brand {
  return PRODUCT_BRAND;
}
