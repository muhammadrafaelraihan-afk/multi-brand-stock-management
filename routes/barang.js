const express = require('express');
const router = express.Router();
const { query, get, run, transaction } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

// Get all products / barang with filters and total stocks
router.get('/', authenticateToken, async (req, res) => {
  const { id_brand, id_jenis, kategori, search, status_stok } = req.query;

  // Joined query returning product details combined with all active jenis and their stock levels
  let sql = `
    SELECT 
      b.id_barang,
      b.id_brand,
      b.artikel,
      b.kode_barang,
      b.barcode,
      b.nama_barang,
      b.kategori,
      b.ukuran,
      b.satuan,
      b.stok_minimum,
      b.status,
      b.created_at,
      br.nama_brand, 
      j.id_jenis,
      j.nama_jenis,
      COALESCE(s_area.jumlah_stok, 0) as stok_area,
      COALESCE(s_gudang.jumlah_stok, 0) as stok_gudang,
      (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) as total_stok
    FROM barang b
    JOIN brands br ON b.id_brand = br.id_brand
    JOIN jenis_barang j ON b.id_brand = j.id_brand
    LEFT JOIN stok s_area ON b.id_barang = s_area.id_barang AND j.id_jenis = s_area.id_jenis AND s_area.lokasi = 'area'
    LEFT JOIN stok s_gudang ON b.id_barang = s_gudang.id_barang AND j.id_jenis = s_gudang.id_jenis AND s_gudang.lokasi = 'gudang'
    WHERE 1=1
  `;
  const params = [];

  // Enforce brand filtering based on RBAC
  if (req.user.role === 'admin_brand') {
    sql += ' AND b.id_brand = ?';
    params.push(req.user.id_brand);
  } else if (id_brand) {
    sql += ' AND b.id_brand = ?';
    params.push(id_brand);
  }

  if (id_jenis) {
    sql += ' AND j.id_jenis = ?';
    params.push(id_jenis);
  }

  if (kategori) {
    sql += ' AND b.kategori = ?';
    params.push(kategori);
  }

  if (search) {
    sql += ' AND (LOWER(b.nama_barang) LIKE ? OR LOWER(b.artikel) LIKE ? OR LOWER(b.kode_barang) LIKE ? OR b.barcode LIKE ?)';
    const searchParam = `%${search.toLowerCase()}%`;
    params.push(searchParam, searchParam, searchParam, `%${search}%`);
  }

  if (status_stok) {
    if (status_stok === 'habis') {
      sql += ' AND (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) = 0';
    } else if (status_stok === 'menipis') {
      sql += ' AND (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) <= b.stok_minimum AND (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) > 0';
    } else if (status_stok === 'aman') {
      sql += ' AND (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) > b.stok_minimum';
    }
  }

  sql += ' ORDER BY b.created_at DESC';

  try {
    const products = await query(sql, params);
    res.json(products);
  } catch (err) {
    console.error('Error fetching catalog:', err);
    res.status(500).json({ error: 'Gagal mengambil data barang.' });
  }
});

// Search by Barcode
router.get('/barcode/:barcode', authenticateToken, async (req, res) => {
  const barcode = req.params.barcode;

  try {
    const item = await get(
      `SELECT 
        b.id_barang,
        b.id_brand,
        b.artikel,
        b.kode_barang,
        b.barcode,
        b.nama_barang,
        b.kategori,
        b.ukuran,
        b.satuan,
        b.stok_minimum,
        b.status,
        b.created_at,
        br.nama_brand, 
        j.id_jenis,
        j.nama_jenis,
        COALESCE(s_area.jumlah_stok, 0) as stok_area,
        COALESCE(s_gudang.jumlah_stok, 0) as stok_gudang,
        (COALESCE(s_area.jumlah_stok, 0) + COALESCE(s_gudang.jumlah_stok, 0)) as total_stok
      FROM barang b
      JOIN brands br ON b.id_brand = br.id_brand
      JOIN jenis_barang j ON b.id_brand = j.id_brand
      LEFT JOIN stok s_area ON b.id_barang = s_area.id_barang AND j.id_jenis = s_area.id_jenis AND s_area.lokasi = 'area'
      LEFT JOIN stok s_gudang ON b.id_barang = s_gudang.id_barang AND j.id_jenis = s_gudang.id_jenis AND s_gudang.lokasi = 'gudang'
      WHERE b.barcode = ? LIMIT 1`,
      [barcode]
    );

    if (!item) {
      return res.json({ found: false, message: 'Barang tidak ditemukan.' });
    }

    // RBAC validation
    if (req.user.role === 'admin_brand' && item.id_brand !== req.user.id_brand) {
      return res.status(403).json({ error: 'Akses ditolak. Barang ini milik brand lain.' });
    }

    res.json({ found: true, data: item });
  } catch (err) {
    console.error('Error in barcode lookup:', err);
    res.status(500).json({ error: 'Gagal memproses pencarian barcode.' });
  }
});

// Create product and stocks inside Transaction
router.post('/', authenticateToken, async (req, res) => {
  const {
    id_brand,
    id_jenis,
    artikel,
    kode_barang,
    barcode,
    nama_barang,
    kategori,
    ukuran,
    satuan,
    stok_minimum,
    stok_awal_area,
    stok_awal_gudang,
    keterangan
  } = req.body;

  const targetBrandId = req.user.role === 'super_admin' ? id_brand : req.user.id_brand;

  if (!targetBrandId || !id_jenis || !artikel || !kode_barang || !barcode || !nama_barang || !kategori || !ukuran || !satuan) {
    return res.status(400).json({ error: 'Mohon lengkapi semua field produk utama yang bertanda wajib.' });
  }

  try {
    const result = await transaction(async () => {
      // Check code uniqueness within the same brand
      const codeExists = await get('SELECT id_barang FROM barang WHERE id_brand = ? AND kode_barang = ?', [targetBrandId, kode_barang]);
      if (codeExists) {
        throw new Error('UNIQUE_CODE');
      }

      // Check barcode globally
      const barcodeExists = await get('SELECT id_barang FROM barang WHERE barcode = ?', [barcode]);
      if (barcodeExists) {
        throw new Error('UNIQUE_BARCODE');
      }

      // Insert product core metadata
      const itemInsert = await run(
        `INSERT INTO barang 
         (id_brand, artikel, kode_barang, barcode, nama_barang, kategori, ukuran, satuan, stok_minimum, status, updated_at) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', CURRENT_TIMESTAMP)`,
        [targetBrandId, artikel, kode_barang, barcode, nama_barang, kategori, ukuran, satuan, stok_minimum || 0]
      );
      
      const newId = itemInsert.id;

      // Seed stocks (Area and Gudang)
      const stockAreaVal = parseInt(stok_awal_area) || 0;
      const stockGudangVal = parseInt(stok_awal_gudang) || 0;

      if (stockAreaVal < 0 || stockGudangVal < 0) {
        throw new Error('NEGATIVE_STOCK');
      }

      // Create stock records bound to id_jenis
      await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [newId, id_jenis, 'area', stockAreaVal]);
      await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [newId, id_jenis, 'gudang', stockGudangVal]);

      // Record Initial Stock Transaction Logs
      if (stockAreaVal > 0) {
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'area', ?, 0, ?, ?)`,
          [newId, targetBrandId, req.user.id_user, id_jenis, stockAreaVal, stockAreaVal, keterangan || 'Stok Awal Area (Input Baru)']
        );
      } else {
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'area', 0, 0, 0, ?)`,
          [newId, targetBrandId, req.user.id_user, id_jenis, keterangan || 'Pencatatan Awal Area']
        );
      }

      if (stockGudangVal > 0) {
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'gudang', ?, 0, ?, ?)`,
          [newId, targetBrandId, req.user.id_user, id_jenis, stockGudangVal, stockGudangVal, keterangan || 'Stok Awal Gudang (Input Baru)']
        );
      } else {
        await run(
          `INSERT INTO transaksi 
           (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'gudang', 0, 0, 0, ?)`,
          [newId, targetBrandId, req.user.id_user, id_jenis, keterangan || 'Pencatatan Awal Gudang']
        );
      }

      return newId;
    });

    res.status(201).json({ id_barang: result, message: 'Barang dan stok awal berhasil ditambahkan.' });

  } catch (err) {
    if (err.message === 'UNIQUE_CODE') {
      return res.status(400).json({ error: 'Kode barang sudah digunakan dalam brand ini.' });
    }
    if (err.message === 'UNIQUE_BARCODE') {
      return res.status(400).json({ error: 'Barcode sudah terdaftar pada produk lain.' });
    }
    if (err.message === 'NEGATIVE_STOCK') {
      return res.status(400).json({ error: 'Jumlah stok awal tidak boleh negatif.' });
    }
    console.error('Error inserting barang:', err);
    res.status(500).json({ error: 'Gagal menambahkan barang ke database.' });
  }
});

// Update product
router.put('/:id', authenticateToken, async (req, res) => {
  const id_barang = req.params.id;
  const {
    id_brand,
    artikel,
    kode_barang,
    barcode,
    nama_barang,
    kategori,
    ukuran,
    satuan,
    stok_minimum,
    status
  } = req.body;

  try {
    const existing = await get('SELECT id_brand FROM barang WHERE id_barang = ?', [id_barang]);
    if (!existing) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }

    if (req.user.role === 'admin_brand' && existing.id_brand !== req.user.id_brand) {
      return res.status(403).json({ error: 'Akses ditolak. Produk milik brand lain.' });
    }

    const targetBrandId = req.user.role === 'super_admin' ? (id_brand || existing.id_brand) : req.user.id_brand;

    await transaction(async () => {
      // Check code uniqueness
      const codeExists = await get(
        'SELECT id_barang FROM barang WHERE id_brand = ? AND kode_barang = ? AND id_barang != ?',
        [targetBrandId, kode_barang, id_barang]
      );
      if (codeExists) {
        throw new Error('UNIQUE_CODE');
      }

      // Check barcode uniqueness
      const barcodeExists = await get(
        'SELECT id_barang FROM barang WHERE barcode = ? AND id_barang != ?',
        [barcode, id_barang]
      );
      if (barcodeExists) {
        throw new Error('UNIQUE_BARCODE');
      }

      await run(
        `UPDATE barang 
         SET id_brand = ?, artikel = ?, kode_barang = ?, barcode = ?, 
             nama_barang = ?, kategori = ?, ukuran = ?, satuan = ?, stok_minimum = ?, status = ?, updated_at = CURRENT_TIMESTAMP 
         WHERE id_barang = ?`,
        [targetBrandId, artikel, kode_barang, barcode, nama_barang, kategori, ukuran, satuan, stok_minimum, status, id_barang]
      );
    });

    res.json({ message: 'Barang berhasil diperbarui.' });

  } catch (err) {
    if (err.message === 'UNIQUE_CODE') {
      return res.status(400).json({ error: 'Kode barang sudah digunakan oleh produk lain pada brand ini.' });
    }
    if (err.message === 'UNIQUE_BARCODE') {
      return res.status(400).json({ error: 'Barcode sudah terdaftar pada produk lain.' });
    }
    res.status(500).json({ error: 'Gagal memperbarui barang.' });
  }
});

// Delete product
router.delete('/:id', authenticateToken, async (req, res) => {
  const id_barang = req.params.id;

  try {
    const existing = await get('SELECT id_brand FROM barang WHERE id_barang = ?', [id_barang]);
    if (!existing) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }

    if (req.user.role === 'admin_brand' && existing.id_brand !== req.user.id_brand) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }

    await run('DELETE FROM barang WHERE id_barang = ?', [id_barang]);
    res.json({ message: 'Barang berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus barang.' });
  }
});

// Batch Import from CSV
router.post('/import', authenticateToken, async (req, res) => {
  const { items } = req.body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Data import kosong atau tidak valid.' });
  }

  const targetBrandId = req.user.id_brand;
  
  try {
    let successCount = 0;
    let failCount = 0;
    const errors = [];

    await transaction(async () => {
      for (const [idx, item] of items.entries()) {
        const itemBrandId = req.user.role === 'super_admin' ? item.id_brand : targetBrandId;

        if (!itemBrandId || !item.artikel || !item.kode_barang || !item.barcode || !item.nama_barang) {
          failCount++;
          errors.push(`Baris ${idx + 1}: Data mandatory tidak lengkap.`);
          continue;
        }

        const existsBarcode = await get('SELECT id_barang FROM barang WHERE barcode = ?', [item.barcode]);
        if (existsBarcode) {
          failCount++;
          errors.push(`Baris ${idx + 1}: Barcode ${item.barcode} sudah terdaftar.`);
          continue;
        }

        const existsSKU = await get('SELECT id_barang FROM barang WHERE id_brand = ? AND kode_barang = ?', [itemBrandId, item.kode_barang]);
        if (existsSKU) {
          failCount++;
          errors.push(`Baris ${idx + 1}: Kode Barang ${item.kode_barang} sudah terdaftar pada brand ini.`);
          continue;
        }

        let jenisId = null;
        if (item.nama_jenis) {
          const jenisRow = await get('SELECT id_jenis FROM jenis_barang WHERE id_brand = ? AND nama_jenis = ?', [itemBrandId, item.nama_jenis]);
          if (jenisRow) {
            jenisId = jenisRow.id_jenis;
          } else {
            const newJenis = await run('INSERT INTO jenis_barang (id_brand, nama_jenis) VALUES (?, ?)', [itemBrandId, item.nama_jenis]);
            jenisId = newJenis.id;
          }
        } else {
          // Find first available jenis for this brand as fallback
          const defaultJenis = await get('SELECT id_jenis FROM jenis_barang WHERE id_brand = ? LIMIT 1', [itemBrandId]);
          if (defaultJenis) {
            jenisId = defaultJenis.id_jenis;
          } else {
            // Create a default 'Umum' type
            const newJenis = await run('INSERT INTO jenis_barang (id_brand, nama_jenis) VALUES (?, ?)', [itemBrandId, 'Umum']);
            jenisId = newJenis.id;
          }
        }

        const inserted = await run(
          `INSERT INTO barang (id_brand, artikel, kode_barang, barcode, nama_barang, kategori, ukuran, satuan, stok_minimum, status) 
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
          [
            itemBrandId,
            item.artikel,
            item.kode_barang,
            item.barcode,
            item.nama_barang,
            item.kategori || 'Umum',
            item.ukuran || 'All Size',
            item.satuan || 'PCS',
            item.stok_minimum || 0
          ]
        );

        const newId = inserted.id;
        const startArea = parseInt(item.stok_awal_area) || 0;
        const startGudang = parseInt(item.stok_awal_gudang) || 0;

        await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [newId, jenisId, 'area', startArea]);
        await run('INSERT INTO stok (id_barang, id_jenis, lokasi, jumlah_stok) VALUES (?, ?, ?, ?)', [newId, jenisId, 'gudang', startGudang]);

        await run(
          `INSERT INTO transaksi (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'area', ?, 0, ?, 'Import Data Awal Area')`,
          [newId, itemBrandId, req.user.id_user, jenisId, startArea, startArea]
        );

        await run(
          `INSERT INTO transaksi (id_barang, id_brand, id_user, id_jenis, jenis_transaksi, lokasi_asal, lokasi_tujuan, jumlah, stok_sebelum, stok_sesudah, keterangan) 
           VALUES (?, ?, ?, ?, 'stok_awal', null, 'gudang', ?, 0, ?, 'Import Data Awal Gudang')`,
          [newId, itemBrandId, req.user.id_user, jenisId, startGudang, startGudang]
        );

        successCount++;
      }
    });

    res.json({
      successCount,
      failCount,
      errors,
      message: `${successCount} produk berhasil diimport, ${failCount} gagal.`
    });

  } catch (err) {
    console.error('Import error:', err);
    res.status(500).json({ error: 'Gagal memproses import data barang.' });
  }
});

module.exports = router;
