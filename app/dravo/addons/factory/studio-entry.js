/* SPDX-License-Identifier: Apache-2.0 */
/**
 * What Dravo takes from the 3DGEN-Factory studio's own engine (engine-build.mjs bundles this with the studio's sources;
 * '@studio' is its src folder). The parametric products, their menus, production lists, prices, drawings and catalogues stay
 * the studio's: one source, nothing copied into Dravo. Its app, its second 3D scene and its React panels are not taken.
 */
export { MODELS_REGISTRY } from '@studio/models/registry.js';
export { getProduct, canProduce } from '@studio/plugins/core/productTemplate.js';
export { pickLabel, getPath, setIn, isVisible } from '@studio/plugins/core/menuSchema.js';
export { priceSpec } from '@studio/plugins/core/production/pricing.js';
export { loadFactoryConfig } from '@studio/plugins/core/production/factoryConfig.js';
export { MATERIAL_CATALOG } from '@studio/engine/materialSystem.js';
export { disposeObjectTree } from '@studio/engine/disposeTree.js';

export { DOOR_MENU } from '@studio/plugins/door/menu.js';
export { DESIGN_FAMILIES, listDesigns, designPatch } from '@studio/plugins/door/designs/index.js';
export { STAIR_TYPES } from '@studio/plugins/stairs/generator.js';
export { listItems } from '@studio/plugins/furniture/registry.js';
export { CLASSIC_CATEGORIES, CLASSIC_ITEMS } from '@studio/plugins/classic/catalog.js';
export { selectClassicItem } from '@studio/plugins/classic/params.js';
export { ORNAMENT_CACHE } from '@studio/plugins/classic/glbAssets.js';

export { STYLE_OPTIONS } from '@studio/plugins/kitchen2/model.js';
export { KITCHEN_STYLES, applyKitchenStyle } from '@studio/plugins/kitchen2/styles.js';
export { MODULES } from '@studio/plugins/kitchen2/catalog.js';
export { insertModule, moveModule, removeModule, updateModule } from '@studio/plugins/kitchen2/edit.js';
export { LACQUERS } from '@studio/plugins/kitchen2/materials.js';
export { PH_SETS, STONE_SETS, phOfKind, stonesFor } from '@studio/plugins/kitchen2/library.js';
export { DRESS_OPTIONS } from '@studio/plugins/kitchen2/dressing.js';
export { APPLIANCE_KINDS } from '@studio/plugins/kitchen2/appliances/options.js';

/** Loaded when they are needed: the workshop's PDF (jsPDF; items: { plugin, params, context, qty }) and the catalogue's pictures (their own small renderer). */
export const productPdf = async (items, { lang = 'az', showPrices = false } = {}) => {
  const { exportOrderPdf } = await import('@studio/plugins/core/production/pdf/exportProduct.js');
  const doc = await exportOrderPdf({ number: 'Dravo', customer: {}, note: '', status: 'new', items: items.map((it, i) => ({ id: `i${i}`, note: '', qty: 1, ...it })) }, { lang, showPrices, save: false });
  return new Uint8Array(doc.output('arraybuffer'));
};
export const productPicture = async (build, params, context = {}) => (await import('@studio/plugins/core/production/snapshot.js')).renderProductSnapshot(build, params, context, 'interior', { transparent: true });
