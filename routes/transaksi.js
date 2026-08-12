const express = require('express');
const router = express.Router();
const { get, run, query, transaction } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

// 1. BARANG MASUK (Adds to Gudang)
router.post('/masuk', authenticateToken, async (req, res) => {
  const { id_barang, id_jenis, jumlah, keterangan } = req.body;
  const qty = parseInt(jumlah);
  const targetJenisId = parseInt(id_jenis);

  if (!id_barang || !targetJenisId || isNaN(qty) || qty <= 0) {
    return res.status(400).json({ error: 'ID Barang, Jenis Barang, dan Jumlah Masuk (positif) wajib diisi.' });
  }

  try {
    const result = await transaction(async () => {
      const item = await get('SELECT id_brand, nama_barang FROM barang WHERE id_barang = ?', [id_barang]);
      if (!item) {
        throw new Error('NOT_FOUND');
      }

      if (req.user.role === 'admin_brand' && item.id_brand !== req.user.id_brand) {
        throw new Error('FORBIDDEN');
      }

      // Check if this jenis belongs to the brand
      const jenisRow = await get('SELECT id_jenis FROM jenis_barang WHERE id_jenis = ? AND id_brand = ?', [targetJenisId, item.id_brand]);
      if (!jenisRow) {
        throw new Error('INVALID_JENIS');
      }

      const stockRow = await get('SELECT jumlah_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, targetJenisId, 'gudang']);
      const currentStock = stockRow ? stockRow.jumlah_stok : 0;
      const newStock = currentStock + qty;

      // PostgreSQL UPSERT statement
      await run(
        `INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok, updated_at) 
         VALUES (?, ?, 'gudang', ?, CURRENT_TIMESTAMP) 
         ON CONFLICT (id_barang, id_jenis, lokasi) 
         DO UPDATE SET jumlah_stok = EXCLUDED.jumlah_stok, updated_at = CURRENT_TIMESTAMP`,
        [id_barang, targetJenisId, newStock]
      );

      await run(
        `INSERT INTO transaksi 
         (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
         VALUES (?, ?, ?, ?, 'barang_masuk', null, 'gudang', ?, ?, ?, ?)`,
        [id_barang, item.id_brand, req.user.id_user, targetJenisId, qty, currentStock, newStock, keterangan || 'Barang masuk ke Gudang']
      );

      return { nama_barang: item.nama_barang, old_stock: currentStock, new_stock: newStock };
    });

    res.json({ message: `Stok gudang ${result.nama_barang} berhasil ditambah.`, data: result });

  } catch (err) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    if (err.message === 'FORBIDDEN') return res.status(403).json({ error: 'Akses ditolak. Produk milik brand lain.' });
    if (err.message === 'INVALID_JENIS') return res.status(400).json({ error: 'Jenis barang tidak sesuai dengan brand produk ini.' });
    console.error('Error in barang masuk:', err);
    res.status(500).json({ error: 'Terjadi kesalahan sistem saat memproses barang masuk.' });
  }
});

// 2. BARANG KELUAR (Reduces from Area or Gudang)
router.post('/keluar', authenticateToken, async (req, res) => {
  const { id_barang, id_jenis, lokasi, jumlah, keterangan } = req.body;
  const qty = parseInt(jumlah);
  const targetJenisId = parseInt(id_jenis);

  if (!id_barang || !targetJenisId || !lokasi || isNaN(qty) || qty <= 0) {
    return res.status(400).json({ error: 'ID Barang, Jenis Barang, Lokasi (area/gudang), dan Jumlah Keluar wajib diisi.' });
  }

  if (lokasi !== 'area' && lokasi !== 'gudang') {
    return res.status(400).json({ error: 'Lokasi tidak valid. Harus area atau gudang.' });
  }

  try {
    const result = await transaction(async () => {
      const item = await get('SELECT id_brand, nama_barang FROM barang WHERE id_barang = ?', [id_barang]);
      if (!item) {
        throw new Error('NOT_FOUND');
      }

      if (req.user.role === 'admin_brand' && item.id_brand !== req.user.id_brand) {
        throw new Error('FORBIDDEN');
      }

      // Check if this jenis belongs to the brand
      const jenisRow = await get('SELECT id_jenis FROM jenis_barang WHERE id_jenis = ? AND id_brand = ?', [targetJenisId, item.id_brand]);
      if (!jenisRow) {
        throw new Error('INVALID_JENIS');
      }

      const stockRow = await get('SELECT jumlah_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, targetJenisId, lokasi]);
      const currentStock = stockRow ? stockRow.jumlah_stok : 0;

      if (currentStock < qty) {
        throw new Error('INSUFFICIENT_STOCK');
      }

      const newStock = currentStock - qty;

      // PostgreSQL UPSERT statement
      await run(
        `INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok, updated_at) 
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) 
         ON CONFLICT (id_barang, id_jenis, lokasi) 
         DO UPDATE SET jumlah_stok = EXCLUDED.jumlah_stok, updated_at = CURRENT_TIMESTAMP`,
        [id_barang, targetJenisId, lokasi, newStock]
      );

      await run(
        `INSERT INTO transaksi 
         (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
         VALUES (?, ?, ?, ?, 'barang_keluar', ?, null, ?, ?, ?, ?)`,
        [id_barang, item.id_brand, req.user.id_user, targetJenisId, lokasi, qty, currentStock, newStock, keterangan || 'Barang keluar dari ' + lokasi]
      );

      return { nama_barang: item.nama_barang, old_stock: currentStock, new_stock: newStock };
    });

    res.json({ message: `Stok ${result.nama_barang} di ${lokasi} berhasil dikurangi.`, data: result });

  } catch (err) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    if (err.message === 'FORBIDDEN') return res.status(403).json({ error: 'Akses ditolak. Produk milik brand lain.' });
    if (err.message === 'INVALID_JENIS') return res.status(400).json({ error: 'Jenis barang tidak sesuai dengan brand produk ini.' });
    if (err.message === 'INSUFFICIENT_STOCK') return res.status(400).json({ error: 'Transaksi ditolak. Stok tidak mencukupi untuk melakukan pengeluaran.' });
    console.error('Error in barang keluar:', err);
    res.status(500).json({ error: 'Terjadi kesalahan sistem saat memproses barang keluar.' });
  }
});

// 3. MUTASI BARANG (Gudang -> Area, or Area -> Gudang)
router.post('/mutasi', authenticateToken, async (req, res) => {
  const { id_barang, id_jenis, lokasi_asal, lokasi_tujuan, jumlah, keterangan } = req.body;
  const qty = parseInt(jumlah);
  const targetJenisId = parseInt(id_jenis);

  if (!id_barang || !targetJenisId || !lokasi_asal || !lokasi_tujuan || isNaN(qty) || qty <= 0) {
    return res.status(400).json({ error: 'ID Barang, Jenis Barang, Lokasi Asal, Lokasi Tujuan, dan Jumlah Mutasi wajib diisi.' });
  }

  if (lokasi_asal === lokasi_tujuan) {
    return res.status(400).json({ error: 'Lokasi asal dan lokasi tujuan tidak boleh sama.' });
  }

  if (!['area', 'gudang'].includes(lokasi_asal) || !['area', 'gudang'].includes(lokasi_tujuan)) {
    return res.status(400).json({ error: 'Lokasi tidak valid. Harus area atau gudang.' });
  }

  try {
    const result = await transaction(async () => {
      const item = await get('SELECT id_brand, nama_barang FROM barang WHERE id_barang = ?', [id_barang]);
      if (!item) {
        throw new Error('NOT_FOUND');
      }

      if (req.user.role === 'admin_brand' && item.id_brand !== req.user.id_brand) {
        throw new Error('FORBIDDEN');
      }

      // Check if this jenis belongs to the brand
      const jenisRow = await get('SELECT id_jenis FROM jenis_barang WHERE id_jenis = ? AND id_brand = ?', [targetJenisId, item.id_brand]);
      if (!jenisRow) {
        throw new Error('INVALID_JENIS');
      }

      const sourceStockRow = await get('SELECT jumlah_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, targetJenisId, lokasi_asal]);
      const currentSourceStock = sourceStockRow ? sourceStockRow.jumlah_stok : 0;

      if (currentSourceStock < qty) {
        throw new Error('INSUFFICIENT_STOCK');
      }

      const destStockRow = await get('SELECT jumlah_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, targetJenisId, lokasi_tujuan]);
      const currentDestStock = destStockRow ? destStockRow.jumlah_stok : 0;

      const newSourceStock = currentSourceStock - qty;
      const newDestStock = currentDestStock + qty;

      // Update source location
      await run(
        `INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok, updated_at) 
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) 
         ON CONFLICT (id_barang, id_jenis, lokasi) 
         DO UPDATE SET jumlah_stok = EXCLUDED.jumlah_stok, updated_at = CURRENT_TIMESTAMP`,
        [id_barang, targetJenisId, lokasi_asal, newSourceStock]
      );

      // Update destination location
      await run(
        `INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok, updated_at) 
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) 
         ON CONFLICT (id_barang, id_jenis, lokasi) 
         DO UPDATE SET jumlah_stok = EXCLUDED.jumlah_stok, updated_at = CURRENT_TIMESTAMP`,
        [id_barang, targetJenisId, lokasi_tujuan, newDestStock]
      );

      const typeLabel = `mutasi_${lokasi_asal}_${lokasi_tujuan}`;
      await run(
        `INSERT INTO transaksi 
         (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id_barang, item.id_brand, req.user.id_user, targetJenisId, typeLabel, lokasi_asal, lokasi_tujuan, qty, currentSourceStock, newSourceStock, keterangan || `Mutasi ${lokasi_asal} ke ${lokasi_tujuan}`]
      );

      return { nama_barang: item.nama_barang, source_stock: newSourceStock, dest_stock: newDestStock };
    });

    res.json({ message: `Mutasi ${result.nama_barang} dari ${lokasi_asal} ke ${lokasi_tujuan} berhasil.`, data: result });

  } catch (err) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    if (err.message === 'FORBIDDEN') return res.status(403).json({ error: 'Akses ditolak. Produk milik brand lain.' });
    if (err.message === 'INVALID_JENIS') return res.status(400).json({ error: 'Jenis barang tidak sesuai dengan brand produk ini.' });
    if (err.message === 'INSUFFICIENT_STOCK') return res.status(400).json({ error: 'Stok pada lokasi asal tidak mencukupi untuk mutasi.' });
    console.error('Error in mutasi:', err);
    res.status(500).json({ error: 'Terjadi kesalahan sistem saat memproses mutasi.' });
  }
});

// 4. STOCK OPNAME (Audit Adjustment)
router.post('/opname', authenticateToken, async (req, res) => {
  const { id_barang, id_jenis, lokasi, stok_fisik, alasan } = req.body;
  const physicalQty = parseInt(stok_fisik);
  const targetJenisId = parseInt(id_jenis);

  if (!id_barang || !targetJenisId || !lokasi || isNaN(physicalQty) || physicalQty < 0 || !alasan) {
    return res.status(400).json({ error: 'ID Barang, Jenis Barang, Lokasi (area/gudang), Stok Fisik (minimal 0), dan Alasan Penyesuaian wajib diisi.' });
  }

  if (lokasi !== 'area' && lokasi !== 'gudang') {
    return res.status(400).json({ error: 'Lokasi tidak valid. Harus area atau gudang.' });
  }

  try {
    const result = await transaction(async () => {
      const item = await get('SELECT id_brand, nama_barang FROM barang WHERE id_barang = ?', [id_barang]);
      if (!item) {
        throw new Error('NOT_FOUND');
      }

      if (req.user.role === 'admin_brand' && item.id_brand !== req.user.id_brand) {
        throw new Error('FORBIDDEN');
      }

      // Check if this jenis belongs to the brand
      const jenisRow = await get('SELECT id_jenis FROM jenis_barang WHERE id_jenis = ? AND id_brand = ?', [targetJenisId, item.id_brand]);
      if (!jenisRow) {
        throw new Error('INVALID_JENIS');
      }

      const stockRow = await get('SELECT jumlah_stok FROM stok WHERE id_barang = ? AND id_jenis = ? AND lokasi = ?', [id_barang, targetJenisId, lokasi]);
      const systemQty = stockRow ? stockRow.jumlah_stok : 0;
      const difference = physicalQty - systemQty;

      // PostgreSQL UPSERT statement
      await run(
        `INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok, updated_at) 
         VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) 
         ON CONFLICT (id_barang, id_jenis, lokasi) 
         DO UPDATE SET jumlah_stok = EXCLUDED.jumlah_stok, updated_at = CURRENT_TIMESTAMP`,
        [id_barang, targetJenisId, lokasi, physicalQty]
      );

      await run(
        `INSERT INTO stock_opname (id_barang, id_brand, id_user, id_jenis, lokasi, stok_sistem, stok_fisik, selisih, alasan, status) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')`,
        [id_barang, item.id_brand, req.user.id_user, targetJenisId, lokasi, systemQty, physicalQty, difference, alasan]
      );

      await run(
        `INSERT INTO transaksi 
         (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
         VALUES (?, ?, ?, ?, 'stock_opname', ?, ?, ?, ?, ?, ?)`,
        [id_barang, item.id_brand, req.user.id_user, targetJenisId, lokasi, lokasi, Math.abs(difference), systemQty, physicalQty, `Stock Opname: ${alasan} (Selisih: ${difference})`]
      );

      return { nama_barang: item.nama_barang, system_qty: systemQty, physical_qty: physicalQty, diff: difference };
    });

    res.json({ message: `Stock opname ${result.nama_barang} di ${lokasi} selesai. Selisih: ${result.diff}.`, data: result });

  } catch (err) {
    if (err.message === 'NOT_FOUND') return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    if (err.message === 'FORBIDDEN') return res.status(403).json({ error: 'Akses ditolak. Produk milik brand lain.' });
    if (err.message === 'INVALID_JENIS') return res.status(400).json({ error: 'Jenis barang tidak sesuai dengan brand produk ini.' });
    console.error('Error in stock opname:', err);
    res.status(500).json({ error: 'Terjadi kesalahan sistem saat memproses stock opname.' });
  }
});

// 5. RIWAYAT TRANSAKSI (Audit Log Listing)
router.get('/riwayat', authenticateToken, async (req, res) => {
  const { id_brand, type, id_barang, search, date_start, date_end } = req.query;

  let sql = `
    SELECT 
      t.*, 
      b.nama_barang, b.artikel, b.kode_barang, b.barcode,
      br.nama_brand,
      j.nama_jenis,
      u.nama as nama_admin
    FROM transaksi t
    JOIN barang b ON t.id_barang = b.id_barang
    JOIN brands br ON t.id_brand = br.id_brand
    LEFT JOIN jenis_barang j ON t.id_jenis = j.id_jenis
    LEFT JOIN users u ON t.id_user = u.id_user
    WHERE 1=1
  `;
  const params = [];

  // RBAC Brand Lock
  if (req.user.role === 'admin_brand') {
    sql += ' AND t.id_brand = ?';
    params.push(req.user.id_brand);
  } else if (id_brand) {
    sql += ' AND t.id_brand = ?';
    params.push(id_brand);
  }

  if (type) {
    sql += ' AND t.jenis_transaksi = ?';
    params.push(type);
  }

  if (id_barang) {
    sql += ' AND t.id_barang = ?';
    params.push(id_barang);
  }

  if (search) {
    sql += ' AND (LOWER(b.nama_barang) LIKE ? OR LOWER(b.kode_barang) LIKE ? OR b.barcode LIKE ? OR LOWER(t.keterangan) LIKE ?)';
    const searchParam = `%${search.toLowerCase()}%`;
    params.push(searchParam, searchParam, `%${search}%`, searchParam);
  }

  if (date_start) {
    sql += ' AND t.created_at >= ?';
    params.push(date_start + ' 00:00:00');
  }

  if (date_end) {
    sql += ' AND t.created_at <= ?';
    params.push(date_end + ' 23:59:59');
  }

  sql += ' ORDER BY t.created_at DESC, t.id_transaksi DESC';

  try {
    const transactions = await query(sql, params);
    res.json(transactions);
  } catch (err) {
    console.error('Error fetching riwayat:', err);
    res.status(500).json({ error: 'Gagal mengambil riwayat transaksi.' });
  }
});

module.exports = router;
