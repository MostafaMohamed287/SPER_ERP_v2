const express = require('express');
const { z } = require('zod');
const pool = require('../../config/database');
const { withTransaction } = require('../../database/transaction');
const authenticate = require('../../middleware/authenticate');
const authorize = require('../../middleware/authorize');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');
const { getPagination } = require('../../utils/pagination');
const { escapeLikePattern } = require('../../utils/sql');
const { uuidParamSchema, optionalQueryParam, validateBody, validateParams, validateQuery } = require('../../middleware/validate');
const { writeAudit } = require('../../utils/audit');

const router = express.Router();
router.use(authenticate);

const itemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  name_ar: z.string().trim().max(200).nullable().optional(),
  category: z.enum(['Maintenance', 'Workshop', 'Supplies', 'Chemicals', 'Fixed Assets', 'Raw Material', 'Finished Good', 'Spare Part', 'Packaging', 'Tools', 'Other']),
  category_ar: z.string().trim().max(100).nullable().optional(),
  min_quantity: z.coerce.number().int().min(0).max(1000000),
  last_purchase_price: z.coerce.number().min(0).max(99999999.99).default(0),
  supplier_name: z.string().trim().max(200).nullable().optional(),
  warehouse_type: z.enum(['raw', 'finished', 'general']).default('raw')
});

const transactionSchema = z.object({
  item_id: z.string().uuid(),
  type: z.enum(['in', 'out']),
  quantity: z.coerce.number().int().positive().max(1000000)
});

const listItemsQuerySchema = z.object({
  page: optionalQueryParam(z.string()),
  limit: optionalQueryParam(z.string()),
  search: optionalQueryParam(z.string().trim().max(200)),
  warehouseType: optionalQueryParam(z.enum(['raw', 'finished', 'general'])),
  lowStock: optionalQueryParam(z.enum(['true', 'false']))
});

router.get('/items', validateQuery(listItemsQuerySchema), asyncHandler(async (req, res) => {
  const query = req.validatedQuery;
  const { page, limit, offset } = getPagination(query, { defaultLimit: 50, maxLimit: 200 });
  const values = [];
  const conditions = [];
  if (query.search) {
    values.push(`%${escapeLikePattern(query.search)}%`);
    conditions.push(`(name ILIKE $${values.length} ESCAPE '\\' OR category ILIKE $${values.length} ESCAPE '\\' OR supplier_name ILIKE $${values.length} ESCAPE '\\')`);
  }
  if (query.warehouseType) {
    values.push(query.warehouseType);
    conditions.push(`warehouse_type = $${values.length}`);
  }
  if (query.lowStock === 'true') conditions.push('quantity <= min_quantity');
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await pool.query(`SELECT COUNT(*)::int AS total FROM inventory_items ${where}`, values);
  values.push(limit, offset);
  const result = await pool.query(
    `SELECT * FROM inventory_items ${where} ORDER BY name ASC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit, total: count.rows[0].total } });
}));

router.get('/transactions', asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 50, maxLimit: 200 });
  const result = await pool.query(
    `SELECT id, item_id, item_name, transaction_type, quantity, requested_by, processed_by, date
     FROM inventory_transactions ORDER BY date DESC LIMIT $1 OFFSET $2`,
    [limit, offset]
  );
  res.json({ success: true, data: result.rows, pagination: { page, limit } });
}));

router.post('/items', authorize('warehouse', 'admin'), validateBody(itemSchema), asyncHandler(async (req, res) => {
  const item = req.body;
  const result = await pool.query(
    `INSERT INTO inventory_items
       (name, name_ar, category, category_ar, quantity, min_quantity,
        last_purchase_price, supplier_name, warehouse_type)
     VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8) RETURNING *`,
    [item.name, item.name_ar || null, item.category, item.category_ar || null,
      item.min_quantity, item.last_purchase_price, item.supplier_name || null, item.warehouse_type]
  );
  await writeAudit({ userId: req.user.id, action: 'inventory.item_created', module: 'inventory', entityId: result.rows[0].id, req });
  res.status(201).json({ success: true, data: result.rows[0] });
}));

router.patch('/items/:id', authorize('warehouse', 'admin'), validateParams(uuidParamSchema), validateBody(itemSchema.partial().refine((value) => Object.keys(value).length > 0)), asyncHandler(async (req, res) => {
  const allowed = ['name', 'name_ar', 'category', 'category_ar', 'min_quantity', 'last_purchase_price', 'supplier_name', 'warehouse_type'];
  const values = [];
  const sets = [];
  for (const key of allowed) {
    if (Object.hasOwn(req.body, key)) {
      values.push(req.body[key]);
      sets.push(`${key} = $${values.length}`);
    }
  }
  values.push(new Date().toISOString());
  sets.push(`updated_at = $${values.length}`);
  values.push(req.params.id);
  const result = await pool.query(
    `UPDATE inventory_items SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
    values
  );
  if (!result.rowCount) throw new AppError(404, 'Inventory item not found.', 'ITEM_NOT_FOUND');
  await writeAudit({ userId: req.user.id, action: 'inventory.item_updated', module: 'inventory', entityId: req.params.id, req });
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/transactions', authorize('warehouse', 'admin'), validateBody(transactionSchema), asyncHandler(async (req, res) => {
  const payload = req.body;
  const transaction = await withTransaction(async (client) => {
    const itemResult = await client.query(
      'SELECT id, name, quantity FROM inventory_items WHERE id = $1 FOR UPDATE',
      [payload.item_id]
    );
    const item = itemResult.rows[0];
    if (!item) throw new AppError(404, 'Inventory item not found.', 'ITEM_NOT_FOUND');

    const currentQuantity = Number(item.quantity || 0);
    const nextQuantity = payload.type === 'in'
      ? currentQuantity + payload.quantity
      : currentQuantity - payload.quantity;
    if (nextQuantity < 0) throw new AppError(409, `Insufficient stock. Available quantity: ${currentQuantity}.`, 'INSUFFICIENT_STOCK');

    await client.query('UPDATE inventory_items SET quantity = $1, updated_at = NOW() WHERE id = $2', [nextQuantity, item.id]);
    const inserted = await client.query(
      `INSERT INTO inventory_transactions
         (item_id, item_name, transaction_type, quantity, requested_by, processed_by, date)
       VALUES ($1,$2,$3,$4,NULL,$5,NOW()) RETURNING *`,
      [item.id, item.name, payload.type, payload.quantity, req.user.full_name]
    );
    return { transaction: inserted.rows[0], newQuantity: nextQuantity };
  });

  await writeAudit({ userId: req.user.id, action: `inventory.stock_${payload.type}`, module: 'inventory', entityId: transaction.transaction.id, details: { item_id: payload.item_id, quantity: payload.quantity, new_quantity: transaction.newQuantity }, req });
  res.status(201).json({ success: true, data: transaction });
}));

module.exports = router;
