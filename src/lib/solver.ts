import highsLoader from 'highs';
import wasmUrl from 'highs/runtime?url';
import storeTerms from '../../data/stores.json';
import type { DeliveryTerms, StoreId } from '../../shared/types';

export const STORE_TERMS = storeTerms as Record<StoreId, DeliveryTerms>;

let instance: ReturnType<typeof highsLoader> | undefined;

/** The HiGHS MILP solver (WebAssembly), loaded once on first use. */
export const getHighs = () => (instance ??= highsLoader({ locateFile: () => wasmUrl }));
