import { SortingModule } from '../modules/sorting.js';
import { FilteringModule } from '../modules/filtering.js';
import { ResizingModule } from '../modules/resizing.js';
import { StatusModule } from '../modules/status.js';

/** No global registry: use this array or select modules individually. */
export const MiniModules = Object.freeze([SortingModule, FilteringModule, ResizingModule, StatusModule] as const);
