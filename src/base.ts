// The base is deliberately not imported from the all-features barrel.
export { Grid } from './modular/Grid.js';
export type { GridProps, GridModule, ModularGridColumn, ModularGridColumn as GridColumn, ModuleContext, InteractionContext, ResolvedGridColumn, GridMenuTarget, ModularMenuItem, GridSettingsTab, GridTableOptions, GridPresentation, PresentedRow, PresentedCells, PresetParticipant } from './modular/types.js';
export type { GridValue, SortRule, ColumnFilter } from './gridModel.js';
export type { RowId, VirtualTableHandle, VirtualizationOptions } from './types.js';

export { resolveModules } from './modular/registry.js';
export type { ModuleDependencies } from './modular/registry.js';

export type { PresetAdapter, PresetCodec } from './modular/presetContract.js';
