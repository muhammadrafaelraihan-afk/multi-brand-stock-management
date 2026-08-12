const express = require('express');
const router = express.Router();
const { get, query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

router.get('/stats', authenticateToken, async (req, res) => {
  const { id_brand } = req.query;
  const isSuper = req.user.role === 'super_admin';
  const targetBrandId = isSuper ? id_brand : req.user.id_brand;

  try {
    // 1. Core counters
    let countBrands, countAdmins;
    if (isSuper) {
      const bRes = await get('SELECT COUNT(id_brand) as total FROM brands');
      countBrands = bRes.total;
      const uRes = await get("SELECT COUNT(id_user) as total FROM users WHERE role = 'admin_brand'");
      countAdmins = uRes.total;
    }

    // Products counter
    let productSql = 'SELECT COUNT(id_barang) as total FROM barang WHERE 1=1';
    let productParams = [];
    if (targetBrandId) {
      productSql += ' AND id_brand = ?';
      productParams.push(targetBrandId);
    }
    const productRes = await get(productSql, productParams);
    const countItems = productRes.total;

    // Stock Levels counters
    let stockSql = `
      SELECT 
        SUM(CASE WHEN s.lokasi = 'area' THEN s.jumlah_stok ELSE 0 END) as total_area,
        SUM(CASE WHEN s.lokasi = 'gudang' THEN s.jumlah_stok ELSE 0 END) as total_gudang,
        SUM(s.jumlah_stok) as total_all
      FROM stok s
      JOIN barang b ON s.id_barang = b.id_barang
      WHERE 1=1
    `;
    let stockParams = [];
    if (targetBrandId) {
      stockSql += ' AND b.id_brand = ?';
      stockParams.push(targetBrandId);
    }
    const stockRes = await get(stockSql, stockParams);
    const stokArea = stockRes.total_area || 0;
    const stokGudang = stockRes.total_gudang || 0;
    const stokTotal = stockRes.total_all || 0;

    // Low stock / out of stock counters (aggregated using scalar subqueries to avoid cross-joins)
    let lowStockSql = `
      SELECT 
        SUM(CASE WHEN total_stok = 0 THEN 1 ELSE 0 END) as out_of_stock,
        SUM(CASE WHEN total_stok <= b.stok_minimum AND total_stok > 0 THEN 1 ELSE 0 END) as low_stock
      FROM (
        SELECT b.id_barang, b.id_brand, b.stok_minimum,
               (
                 COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'area'), 0) +
                 COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'gudang'), 0)
               ) as total_stok
        FROM barang b
      ) b
      WHERE 1=1
    `;
    let lowStockParams = [];
    if (targetBrandId) {
      lowStockSql += ' AND b.id_brand = ?';
      lowStockParams.push(targetBrandId);
    }
    const lowStockRes = await get(lowStockSql, lowStockParams);
    const countHabis = lowStockRes.out_of_stock || 0;
    const countMenipis = lowStockRes.low_stock || 0;

    // Daily Transaction Counts
    const today = new Date().toISOString().split('T')[0];
    let transSql = "SELECT COUNT(id_transaksi) as total FROM transaksi WHERE created_at >= ? AND created_at <= ?";
    let transParams = [today + ' 00:00:00', today + ' 23:59:59'];
    if (targetBrandId) {
      transSql += ' AND id_brand = ?';
      transParams.push(targetBrandId);
    }
    const transRes = await get(transSql, transParams);
    const countTransactionsToday = transRes.total;

    // Chart Data 1: Stock levels per Brand (Super Admin)
    let brandChartData = [];
    if (isSuper && !id_brand) {
      brandChartData = await query(
        `SELECT 
          br.nama_brand,
          COALESCE(SUM(s.jumlah_stok), 0) as total_stok
         FROM brands br
         LEFT JOIN barang b ON br.id_brand = b.id_brand
         LEFT JOIN stok s ON b.id_barang = s.id_barang
         GROUP BY br.id_brand, br.nama_brand
         ORDER BY br.nama_brand ASC`
      );
    }

    // Chart Data 2: Top category stock
    let categoryChartData = [];
    let catSql = `
      SELECT 
        b.kategori,
        SUM(s.jumlah_stok) as total_stok
      FROM barang b
      JOIN stok s ON b.id_barang = s.id_barang
      WHERE 1=1
    `;
    let catParams = [];
    if (targetBrandId) {
      catSql += ' AND b.id_brand = ?';
      catParams.push(targetBrandId);
    }
    catSql += ' GROUP BY b.kategori ORDER BY total_stok DESC LIMIT 5';
    categoryChartData = await query(catSql, catParams);

    // List of recent transactions
    let recentSql = `
      SELECT t.*, b.nama_barang, b.kode_barang, u.nama as nama_admin, br.nama_brand
      FROM transaksi t
      JOIN barang b ON t.id_barang = b.id_barang
      JOIN brands br ON t.id_brand = br.id_brand
      LEFT JOIN users u ON t.id_user = u.id_user
      WHERE 1=1
    `;
    let recentParams = [];
    if (targetBrandId) {
      recentSql += ' AND t.id_brand = ?';
      recentParams.push(targetBrandId);
    }
    recentSql += ' ORDER BY t.created_at DESC LIMIT 5';
    const recentTransactions = await query(recentSql, recentParams);

    // List of low/out stock items (uses scalar subquery aggregates to prevent duplication)
    let alertItemsSql = `
      SELECT 
        b.id_barang, b.nama_barang, b.kode_barang, b.barcode, b.artikel, b.stok_minimum, br.nama_brand,
        (
          COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'area'), 0) +
          COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'gudang'), 0)
        ) as total_stok
      FROM barang b
      JOIN brands br ON b.id_brand = br.id_brand
      WHERE (
        COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'area'), 0) +
        COALESCE((SELECT SUM(jumlah_stok) FROM stok WHERE id_barang = b.id_barang AND lokasi = 'gudang'), 0)
      ) <= b.stok_minimum
    `;
    let alertItemsParams = [];
    if (targetBrandId) {
      alertItemsSql += ' AND b.id_brand = ?';
      alertItemsParams.push(targetBrandId);
    }
    alertItemsSql += ' ORDER BY total_stok ASC LIMIT 5';
    const alertItems = await query(alertItemsSql, alertItemsParams);

    // Summary tables per brand (Super Admin dashboard list)
    let brandSummary = [];
    if (isSuper) {
      brandSummary = await query(
        `SELECT 
          br.id_brand, br.nama_brand, br.status,
          COUNT(DISTINCT b.id_barang) as total_items,
          SUM(CASE WHEN s.lokasi = 'area' THEN s.jumlah_stok ELSE 0 END) as stok_area,
          SUM(CASE WHEN s.lokasi = 'gudang' THEN s.jumlah_stok ELSE 0 END) as stok_gudang,
          COALESCE(SUM(s.jumlah_stok), 0) as total_stok
         FROM brands br
         LEFT JOIN barang b ON br.id_brand = b.id_brand
         LEFT JOIN stok s ON b.id_barang = s.id_barang
         GROUP BY br.id_brand, br.nama_brand, br.status
         ORDER BY br.nama_brand ASC`
      );
    }

    res.json({
      countBrands,
      countAdmins,
      countItems,
      stokArea,
      stokGudang,
      stokTotal,
      countHabis,
      countMenipis,
      countTransactionsToday,
      brandChartData,
      categoryChartData,
      recentTransactions,
      alertItems,
      brandSummary
    });

  } catch (err) {
    console.error('Error generating dashboard stats:', err);
    res.status(500).json({ error: 'Gagal memuat statistik dashboard.' });
  }
});

module.exports = router;
