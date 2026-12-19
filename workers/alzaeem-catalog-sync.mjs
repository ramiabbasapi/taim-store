import { requestAlzaeemApi } from './alzaeem-api-adapter.mjs';

const cleanId = (value) => value === null || value === undefined ? '' : String(value).trim();
const safeImage = (value) => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try { const u = new URL(value); return u.protocol === 'https:' ? u.toString() : null; } catch { return null; }
};
const unwrap = (value) => value?.data && !Array.isArray(value.data) && typeof value.data === 'object' ? value.data : value;
const pickArray = (value, keys) => {
  for (const key of keys) if (Array.isArray(value?.[key])) return value[key];
  return null;
};
function categoryRows(content) {
  const root = unwrap(content);
  const categories = pickArray(root, ['categories', 'category', 'sections']);
  const products = pickArray(root, ['products', 'services', 'items']);
  if (!categories || categories.length > 5000 || !products || products.length > 10000) {
    throw new Error('استجابة Alzaeem content لا تطابق بنية الأقسام والمنتجات المتوقعة؛ لم يتم تعديل أي بيانات.');
  }
  const normalized = categories.map((item, index) => {
    const id = cleanId(item?.id ?? item?.category_id);
    const name = String(item?.name ?? item?.title ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || !name || name.length > 200) throw new Error('بيانات قسم غير صالحة في Alzaeem content/0؛ أوقفنا الاستيراد دون حفظ.');
    return { id, name, parentExternal: cleanId(item?.parent_id), index, image: safeImage(item?.image_url ?? item?.image ?? item?.img ?? item?.icon ?? item?.category_img) };
  });
  if (new Set(normalized.map(x => x.id)).size !== normalized.length) throw new Error('معرّفات الأقسام مكررة في استجابة Alzaeem.');
  return { categories: normalized, products };
}
/** Resolve a product to the deepest category endpoint that actually returned it. */
export function resolveAlzaeemProductCategories(categories, candidatesByProduct) {
  const byId = new Map(categories.map(item => [String(item.id), item]));
  const depthCache = new Map();
  const depthOf = (id, visiting = new Set()) => {
    if (depthCache.has(id)) return depthCache.get(id);
    if (visiting.has(id)) throw new Error('يوجد تسلسل دائري في شجرة أقسام Alzaeem؛ أوقفنا الاستيراد.');
    const item = byId.get(id);
    if (!item) return -1;
    if (!item.parentExternal || item.parentExternal === '0') { depthCache.set(id, 0); return 0; }
    visiting.add(id);
    const depth = depthOf(item.parentExternal, visiting) + 1;
    visiting.delete(id);
    depthCache.set(id, depth);
    return depth;
  };
  const resolved = new Map();
  for (const [productId, candidates] of candidatesByProduct) {
    const valid = [];
    for (const candidate of candidates) {
      // A category endpoint tells us where the product was returned, while
      // the product's own parent_id may identify a deeper subcategory.
      // Consider both signals and select the deepest valid category. This
      // preserves nested-endpoint precedence over stale ancestor IDs while
      // no longer discarding a valid child parent_id from the product row.
      const possibleIds = new Set([
        ...(candidate.contentId !== '0' && byId.has(candidate.contentId) ? [candidate.contentId] : []),
        ...(candidate.explicitParent && byId.has(candidate.explicitParent) ? [candidate.explicitParent] : []),
      ]);
      for (const categoryId of possibleIds) {
        valid.push({ categoryId, depth: depthOf(categoryId) });
      }
    }
    if (!valid.length) continue;
    const maxDepth = Math.max(...valid.map(item => item.depth));
    const deepest = [...new Set(valid.filter(item => item.depth === maxDepth).map(item => item.categoryId))];
    if (deepest.length > 1) {
      throw new Error('ظهر المنتج ' + productId + ' ضمن أكثر من قسم فرعي في المستوى نفسه (' + deepest.join('، ') + ')؛ أوقفنا الربط لتجنب تصنيف خاطئ.');
    }
    resolved.set(productId, deepest[0]);
  }
  return resolved;
}

/** Merge the global product list with products exposed only by category content endpoints. */
export function mergeAlzaeemProductSources(primaryProducts, candidatesByProduct, resolvedCategories) {
  const merged = new Map(primaryProducts.map(item => [cleanId(item?.id ?? item?.product_id), item]).filter(([id]) => id));
  for (const [productId, candidates] of candidatesByProduct) {
    if (merged.has(productId)) continue;
    const categoryId = resolvedCategories.get(productId);
    const candidate = candidates.find(item => item.contentId === categoryId && item.product)
      || candidates.find(item => item.contentId !== '0' && item.product)
      || candidates.find(item => item.product);
    if (candidate?.product) merged.set(productId, candidate.product);
  }
  return [...merged.values()];
}

function paramsFor(item) {
  if (Array.isArray(item?.params) && item.params.every(x => typeof x === 'string')) return item.params;
  if (Array.isArray(item?.params_schema)) return item.params_schema.map(x => typeof x === 'string' ? x : x?.name ?? x?.key ?? x?.param ?? x?.field).filter(x => typeof x === 'string' && x.length <= 64);
  return [];
}
function quantityBounds(item) {
  const q = item?.qty_values;
  if (q == null) return { min: 1, max: 1, valid: true };
  const parse = x => x == null || x === '' ? null : Number(x);
  if (Array.isArray(q) && q.length) {
    const values = q.map(parse);
    if (values.some(x => !Number.isSafeInteger(x) || x < 1)) return { min: 1, max: 1, valid: false };
    return { min: Math.min(...values), max: Math.max(...values), valid: true };
  }
  if (typeof q === 'object') {
    const min = parse(q.min ?? q.min_qty ?? q.minimum);
    const max = parse(q.max ?? q.max_qty ?? q.maximum);
    if ((min !== null && (!Number.isSafeInteger(min) || min < 1)) || (max !== null && (!Number.isSafeInteger(max) || max < 1)) || (min === null && max === null) || (min !== null && max !== null && max < min)) return { min: 1, max: 1, valid: false };
    return { min: min ?? 1, max: max ?? min ?? 1, valid: true };
  }
  return { min: 1, max: 1, valid: false };
}
/** Keep products that the supplier assigns directly to a parent category visible
 * without pretending that the supplier identified a specific child category.
 * They are placed in a generated "Other services" child under that parent.
 */
export function buildFallbackCategoryAssignments(categories, products, resolvedCategories) {
  const childrenByParent = new Map();
  for (const category of categories) {
    if (!category.parentExternal) continue;
    const list = childrenByParent.get(category.parentExternal) || [];
    list.push(category);
    childrenByParent.set(category.parentExternal, list);
  }
  const fallbackCategories = [];
  const assignments = new Map();
  const sourceParents = new Map();
  const usedParents = new Set();
  for (const product of products) {
    const id = cleanId(product?.id ?? product?.product_id);
    if (!id) continue;
    const sourceParent = resolvedCategories.get(id) || cleanId(product?.parent_id ?? product?.category_id);
    if (!sourceParent || !childrenByParent.has(sourceParent)) continue;
    usedParents.add(sourceParent);
    sourceParents.set(id, sourceParent);
  }
  for (const parentId of usedParents) {
    const parent = categories.find(item => item.id === parentId);
    if (!parent) continue;
    fallbackCategories.push({
      id: '__other__' + parentId,
      name: 'خدمات أخرى',
      parentExternal: parentId,
      index: Math.max(-1, ...childrenByParent.get(parentId).map(item => item.index ?? -1)) + 1,
      image: parent.image || null,
      synthetic: true,
    });
  }
  for (const [productId, parentId] of sourceParents) assignments.set(productId, '__other__' + parentId);
  return { fallbackCategories, assignments, sourceParents };
}

export function storeFields(item, providerProduct, categoryId, isNew) {
  const params = paramsFor(item);
  const required = params.map(name => ({ key: name, label_ar: name, label_en: name, type: 'text', required: true }));
  const cost = Number(item.price);
  const bounds = quantityBounds(item);
  const image = safeImage(item.image_url ?? item.image ?? item.img ?? item.product_img ?? item.icon ?? item.logo ?? item.category_img);
  const payload = {
    category_id: categoryId,
    name: String(item.name).slice(0, 200),
    name_en: String(item.name).slice(0, 200),
    cost_price: cost,
    min_qty: bounds.min,
    max_qty: Math.max(bounds.min, bounds.max),
    purchase_model: params.length ? 'manual_quantity_with_id' : 'instant_purchase',
    target_label: params[0] || 'بيانات الحساب',
    target_regex: '.*',
    required_fields: required,
    optional_fields: [],
    fulfillment: 'api',
    delivery_type: 'api',
    provider_id: providerProduct.provider_id,
    provider_sku: String(item.id),
    provider_product_id: providerProduct.id,
    provider_field_map: {},
    ...(image && !providerProduct.current_image_url ? { image_url: image } : {}),
    is_available: item.available !== false,
    updated_at: new Date().toISOString(),
  };
  if (isNew) Object.assign(payload, {
    unit: 'خدمة',
    unit_price: Math.max(0, cost * 1.2),
    profit_margin_pct: cost > 0 ? 20 : 0,
    active: true,
    is_featured: false,
    is_archived: false,
    sort: 0,
  });
  return payload;
}

/** Imports the authoritative Alzaeem category tree and keeps linked TAIM catalog entries in sync. */
export async function syncAlzaeemCatalog(db, provider, { audit = true } = {}) {
  const [productsResponse, rootContentResponse] = await Promise.all([
    requestAlzaeemApi(provider, '/client/api/products'),
    requestAlzaeemApi(provider, '/client/api/content/0'),
  ]);
  if (!productsResponse.response.ok || !Array.isArray(productsResponse.data) || !productsResponse.data.length || productsResponse.data.length > 10000) {
    throw new Error('تعذر جلب منتجات Alzaeem: ' + String(productsResponse.data?.msg || productsResponse.data?.message || productsResponse.response.status).slice(0, 300));
  }
  if (!rootContentResponse.response.ok) throw new Error('تعذر جلب بنية أقسام Alzaeem (content/0): HTTP ' + rootContentResponse.response.status);

  // Alzaeem exposes the hierarchy incrementally: content/0 returns the root
  // level, while content/{categoryId} returns that category's children/items.
  // Walk every discovered category so leaf categories such as 973 are not lost.
  const categoryByExternal = new Map();
  const contentProductCandidates = new Map();
  const visitedContent = new Set();
  const pendingContent = ['0'];
  while (pendingContent.length) {
    const contentId = pendingContent.shift();
    if (visitedContent.has(contentId)) continue;
    visitedContent.add(contentId);
    if (visitedContent.size > 5001) throw new Error('تجاوزت شجرة أقسام Alzaeem الحد الآمن؛ أوقفنا الاستيراد دون تعديل المنتجات.');
    const response = contentId === '0' ? rootContentResponse : await requestAlzaeemApi(provider, '/client/api/content/' + encodeURIComponent(contentId));
    if (!response.response.ok) throw new Error('تعذر جلب محتوى قسم Alzaeem ' + contentId + ': HTTP ' + response.response.status);
    const parsed = categoryRows(response.data);
    for (const item of parsed.categories) {
      const normalized = {
        ...item,
        parentExternal: item.parentExternal && item.parentExternal !== '0' ? item.parentExternal : (contentId === '0' ? '' : contentId),
      };
      const previous = categoryByExternal.get(normalized.id);
      if (previous && previous.parentExternal !== normalized.parentExternal) {
        throw new Error('وجدنا تعارضاً في الأب للقسم ' + normalized.name + '؛ أوقفنا الاستيراد دون حفظ شجرة غير صحيحة.');
      }
      if (!previous) categoryByExternal.set(normalized.id, normalized);
      if (!visitedContent.has(normalized.id)) pendingContent.push(normalized.id);
    }
    for (const item of parsed.products) {
      const id = cleanId(item?.id ?? item?.product_id);
      if (!id) continue;
      const candidates = contentProductCandidates.get(id) || [];
      candidates.push({
        contentId,
        explicitParent: cleanId(item?.parent_id ?? item?.category_id),
        product: item,
      });
      contentProductCandidates.set(id, candidates);
    }
  }
  const categories = [...categoryByExternal.values()];
  if (!categories.length) throw new Error('لم تُرجع Alzaeem أي أقسام؛ أوقفنا الاستيراد دون تعديل البيانات.');
  // Validate parent references only after all content/{id} responses have been collected.
  const allCategoryIds = new Set(categories.map(item => item.id));
  const orphaned = categories.filter(item => item.parentExternal && item.parentExternal !== '0' && !allCategoryIds.has(item.parentExternal));
  if (orphaned.length) {
    const sample = orphaned.slice(0, 5).map(item => item.name + ' (parent ' + item.parentExternal + ')').join('، ');
    throw new Error('بعض أقسام Alzaeem تشير إلى آباء لم تظهر في أي استجابة للمحتوى: ' + sample + '. لم نكمل الاستيراد حفاظاً على ترتيب الأقسام.');
  }
  const productCategory = resolveAlzaeemProductCategories(categories, contentProductCandidates);
  // Alzaeem sometimes assigns many services to a parent category even though
  // that parent has subcategories. Never guess which child they belong to:
  // create a visible catch-all child and route only those parent-level items there.
  const fallbackProducts = mergeAlzaeemProductSources(productsResponse.data, contentProductCandidates, productCategory);
  const { fallbackCategories, assignments: fallbackAssignments, sourceParents: fallbackSourceParents } =
    buildFallbackCategoryAssignments(categories, fallbackProducts, productCategory);
  categories.push(...fallbackCategories);
  const storeCategoryByProduct = new Map(productCategory);
  for (const [productId, fallbackId] of fallbackAssignments) storeCategoryByProduct.set(productId, fallbackId);
  // The documented catalog commonly exposes category_img on product records
  // rather than image_url on category records. Use that source artwork for
  // the category when the category endpoint itself has no image.
  const categoryImageByExternal = new Map();
  for (const [productId, candidates] of contentProductCandidates) {
    const categoryId = productCategory.get(productId);
    if (!categoryId) continue;
    for (const candidate of candidates) {
      const image = safeImage(candidate.product?.category_img);
      if (image && !categoryImageByExternal.has(categoryId)) categoryImageByExternal.set(categoryId, image);
    }
  }
  for (const category of categories) {
    if (!category.image) category.image = categoryImageByExternal.get(category.id) || null;
  }
  // Some Alzaeem products are present in /content/{categoryId} but absent
  // from /products. Merge both sources so those category-only services are
  // not silently omitted from the imported catalog.
  const catalogProducts = mergeAlzaeemProductSources(productsResponse.data, contentProductCandidates, productCategory);
  const categoryDb = new Map();
  const byId = new Map(categories.map(item => [item.id, item]));
  const depthCache = new Map();
  const depthOf = (id, visiting = new Set()) => {
    if (depthCache.has(id)) return depthCache.get(id);
    if (visiting.has(id)) throw new Error('يوجد تسلسل دائري في شجرة أقسام Alzaeem؛ أوقفنا الاستيراد.');
    const item = byId.get(id);
    if (!item) throw new Error('قسم أب غير موجود في شجرة Alzaeem.');
    if (!item.parentExternal || item.parentExternal === '0') { depthCache.set(id, 0); return 0; }
    visiting.add(id);
    const depth = depthOf(item.parentExternal, visiting) + 1;
    visiting.delete(id);
    depthCache.set(id, depth);
    return depth;
  };
  const maxDepth = Math.max(...categories.map(item => depthOf(item.id)));
  const categoryDepthCounts = {};
  for (const item of categories) {
    const depth = depthOf(item.id);
    categoryDepthCounts[depth] = (categoryDepthCounts[depth] || 0) + 1;
  }
  const { data: existingCategoryImages, error: categoryImageReadError } = await db.from('categories')
    .select('slug,image_url').like('slug', 'alzaeem-cat-%');
  if (categoryImageReadError) throw new Error('تعذر قراءة صور الأقسام الحالية: ' + categoryImageReadError.message);
  const existingCategoryImageBySlug = new Map((existingCategoryImages || []).map(item => [item.slug, item.image_url]));
  for (let depth = 0; depth <= maxDepth; depth++) {
    const level = categories.filter(item => depthCache.get(item.id) === depth);
    const levelRows = level.map(item => {
      const parentId = item.parentExternal && item.parentExternal !== '0' ? categoryDb.get(item.parentExternal) : null;
      if (item.parentExternal && item.parentExternal !== '0' && !parentId) throw new Error('تعذر ربط القسم الفرعي ' + item.name + ' بقسمه الرئيسي.');
      return {
        title: item.name, name: item.name, title_en: item.name, description_ar: '', description_en: '',
        emoji: '🎮', color_primary: '#172554', c1: '#172554', color_secondary: '#312e81', c2: '#312e81',
        image_url: existingCategoryImageBySlug.get('alzaeem-cat-' + item.id) || item.image,
        parent_id: parentId, sort: item.index, active: true,
        slug: 'alzaeem-cat-' + item.id, updated_at: new Date().toISOString(),
      };
    });
    for (let offset = 0; offset < levelRows.length; offset += 200) {
      const { data, error } = await db.from('categories').upsert(levelRows.slice(offset, offset + 200), { onConflict: 'slug' }).select('id,slug');
      if (error || !data) throw new Error('تعذر حفظ بنية أقسام Alzaeem: ' + (error?.message || 'unknown'));
      for (const saved of data) categoryDb.set(saved.slug.slice('alzaeem-cat-'.length), saved.id);
    }
  }

  const rows = catalogProducts.map(item => {
    const externalId = cleanId(item?.id);
    const price = Number(item?.price);
    if (!/^\d+$/.test(externalId) || typeof item?.name !== 'string' || !item.name.trim() || !Number.isFinite(price) || price < 0) throw new Error('منتج غير صالح في كتالوج Alzaeem؛ أوقفنا المزامنة.');
    const qty = quantityBounds(item);
    const categoryExternal = storeCategoryByProduct.get(externalId) || productCategory.get(externalId) || cleanId(item.parent_id);
    if (!categoryDb.has(categoryExternal)) throw new Error('لم نجد القسم الأصلي للمنتج ' + item.name + ' (ID ' + externalId + ')؛ لم نربط المنتج بقسم عشوائي.');
    return {
      provider_id: provider.id, external_product_id: externalId, external_sku: externalId,
      name: item.name.slice(0, 200), external_name: item.name.slice(0, 200), name_en: '',
      currency_code: 'USD', currency: 'USD', provider_price: price, cost_price: price,
      min_qty: qty.min, max_qty: qty.max, active: item.available !== false && qty.valid,
      raw_catalog: item,
      raw_meta: { source: 'alzaeem_api_catalog_sync', provider_name: provider.name, source_currency: 'USD', currency_verified: true,
        metadata: { product_type: item.product_type ?? null, params: item.params ?? null, params_schema: item.params_schema ?? null,
          qty_values: item.qty_values ?? null, quantity_config_valid: qty.valid,
          provider_available: item.available !== false, availability_reported: Object.prototype.hasOwnProperty.call(item, 'available'),
          parent_id: fallbackSourceParents.get(externalId) || categoryExternal,
          category_name: fallbackAssignments.has(externalId) ? 'خدمات أخرى' : (categoryByExternal.get(categoryExternal)?.name ?? null), category_img: item.category_img ?? null } },
      synced_at: new Date().toISOString(),
    };
  });
  if (new Set(rows.map(x => x.external_product_id)).size !== rows.length) throw new Error('كتالوج Alzaeem يحتوي معرفات منتجات مكررة.');
  for (let offset = 0; offset < rows.length; offset += 500) {
    const { error } = await db.from('provider_products').upsert(rows.slice(offset, offset + 500), { onConflict: 'provider_id,external_product_id' });
    if (error) throw new Error('تعذر حفظ خدمات Alzaeem: ' + error.message);
  }

  const providerRows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: page, error: readError } = await db.from('provider_products')
      .select('id,external_product_id,product_id,provider_id').eq('provider_id', provider.id)
      .order('id').range(offset, offset + 999);
    if (readError) throw readError;
    providerRows.push(...(page || []));
    if (!page || page.length < 1000) break;
  }
  const providerRowByExternal = new Map(providerRows.map(x => [String(x.external_product_id), x]));
  const sourceById = new Map(rows.map(x => [x.external_product_id, x.raw_catalog]));
  const productsToUpsert = [];
  const productsToInsert = [];
  const existingStoreProducts = new Map();
  const linkedStoreIds = providerRows.map(row => row.product_id).filter(Boolean);
  for (let offset = 0; offset < linkedStoreIds.length; offset += 500) {
    const { data: currentProducts, error: currentProductsError } = await db.from('products')
      .select('*').in('id', linkedStoreIds.slice(offset, offset + 500));
    if (currentProductsError) throw new Error('تعذر قراءة صور المنتجات الحالية: ' + currentProductsError.message);
    for (const product of currentProducts || []) existingStoreProducts.set(product.id, product);
  }
  for (const [externalId, link] of providerRowByExternal) {
    const source = sourceById.get(externalId);
    if (!source) continue;
    const externalCategory = storeCategoryByProduct.get(externalId) || productCategory.get(externalId) || cleanId(source.parent_id);
    const categoryId = categoryDb.get(externalCategory);
    if (!categoryId) throw new Error('تعذر العثور على القسم الأصلي للمنتج ' + externalId + '؛ أوقفنا ربط المنتجات حتى لا تظهر في قسم خاطئ.');
    if (link.product_id) {
      const existingProduct = existingStoreProducts.get(link.product_id);
      if (!existingProduct) throw new Error('المنتج المرتبط بمصدر Alzaeem غير موجود في جدول المنتجات: ' + link.product_id);
      productsToUpsert.push({
        ...existingProduct,
        ...storeFields(source, { ...link, current_image_url: existingProduct.image_url || null }, categoryId, false),
        id: link.product_id,
      });
    } else if (Number(source.price) > 0) {
      productsToInsert.push(storeFields(source, link, categoryId, true));
    }
  }
  let added = 0;
  // Existing linked products are upserted with their full current row so omitted
  // columns (notably required fields such as unit) are preserved rather than
  // being sent as NULL by PostgREST's default upsert behavior.
  for (let offset = 0; offset < productsToUpsert.length; offset += 200) {
    const { error } = await db.from('products').upsert(productsToUpsert.slice(offset, offset + 200), { onConflict: 'id' });
    if (error) throw new Error('تعذر تحديث منتجات Alzaeem: ' + error.message);
  }
  // New products use INSERT so database defaults remain effective for columns
  // that are intentionally not part of the provider catalog payload.
  for (let offset = 0; offset < productsToInsert.length; offset += 200) {
    const { data: saved, error } = await db.from('products').insert(productsToInsert.slice(offset, offset + 200)).select('id,provider_product_id');
    if (error) throw new Error('تعذر إضافة منتجات Alzaeem: ' + error.message);
    for (const row of saved || []) {
      const { error: linkError } = await db.from('provider_products').update({ product_id: row.id, updated_at: new Date().toISOString() })
        .eq('id', row.provider_product_id).is('product_id', null);
      if (linkError) throw new Error('تم إنشاء منتج لكن تعذر ربطه بمصدره: ' + linkError.message);
      added++;
    }
  }
  // Retire only legacy flat-import categories; keep the new source IDs active.
  const activeSlugs = new Set(categories.map(item => 'alzaeem-cat-' + item.id));
  const { data: existingCategories, error: existingCategoriesError } = await db.from('categories')
    .select('id,slug').like('slug', 'alzaeem-cat-%');
  if (existingCategoriesError) throw new Error('تعذر قراءة الأقسام القديمة: ' + existingCategoriesError.message);
  const legacyIds = (existingCategories || []).filter(item => !activeSlugs.has(item.slug)).map(item => item.id);
  for (let offset = 0; offset < legacyIds.length; offset += 200) {
    const { error } = await db.from('categories').update({ active: false, updated_at: new Date().toISOString() })
      .in('id', legacyIds.slice(offset, offset + 200));
    if (error) throw new Error('تعذر إخفاء الأقسام القديمة: ' + error.message);
  }
  if (audit) {
    const productsSeenInCategoryEndpoints = [...contentProductCandidates.values()].filter(items => items.some(item => item.contentId !== '0')).length;
    const productsOnlyInCategoryEndpoints = catalogProducts.length - productsResponse.data.length;
    const productsUsingOnlyProductParent = rows.filter(item => !contentProductCandidates.get(item.external_product_id)?.some(candidate => candidate.contentId !== '0')).length;
    const productsRoutedToOtherServices = fallbackAssignments.size;
    const productsByAssignedDepth = {};
    for (const row of rows) {
      const categoryId = storeCategoryByProduct.get(row.external_product_id)
        || productCategory.get(row.external_product_id)
        || cleanId(sourceById.get(row.external_product_id)?.parent_id);
      if (!categoryId || !byId.has(categoryId)) continue;
      const depth = depthOf(categoryId);
      productsByAssignedDepth[depth] = (productsByAssignedDepth[depth] || 0) + 1;
    }
    // Worker runs with the server-side service role, not an authenticated
    // admin session. Record this as a system event (admin_id = NULL) instead
    // of calling the admin-only RPC, which correctly requires auth.uid().
    const { error } = await db.from('admin_log').insert({
      admin_id: null,
      action: 'provider_catalog_synced',
      details: {
        provider_id: provider.id, products_count: rows.length, categories_count: categories.length,
        auto_added: added, adapter: 'alzaeem_api', category_depth_counts: categoryDepthCounts,
        products_seen_in_nested_content: productsSeenInCategoryEndpoints,
        products_only_in_category_endpoints: productsOnlyInCategoryEndpoints,
        products_using_only_product_parent: productsUsingOnlyProductParent,
        products_routed_to_other_services: productsRoutedToOtherServices,
        fallback_categories_count: fallbackCategories.length,
        products_by_assigned_depth: productsByAssignedDepth,
        actor: 'system_worker',
      },
    });
    if (error) throw new Error('تمت المزامنة لكن تعذر تسجيلها في سجل الإدارة: ' + error.message);
  }
  return { products: rows.length, categories: categories.length, added };
}
