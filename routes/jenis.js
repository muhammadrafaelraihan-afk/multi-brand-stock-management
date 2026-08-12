const express = require('express');
const router = express.Router();
const { query, run, get } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');

// Get all kinds of goods (Jenis Barang)
router.get('/', authenticateToken, async (req, res) => {
  try {
    let sql, params;
    if (req.user.role === 'super_admin') {
      const { id_brand } = req.query;
      if (id_brand) {
        sql = 'SELECT j.*, b.nama_brand FROM jenis_barang j JOIN brands b ON j.id_brand = b.id_brand WHERE j.id_brand = ? ORDER BY j.nama_jenis ASC';
        params = [id_brand];
      } else {
        sql = 'SELECT j.*, b.nama_brand FROM jenis_barang j JOIN brands b ON j.id_brand = b.id_brand ORDER BY b.nama_brand ASC, j.nama_jenis ASC';
        params = [];
      }
    } else {
      sql = 'SELECT j.*, b.nama_brand FROM jenis_barang j JOIN brands b ON j.id_brand = b.id_brand WHERE j.id_brand = ? ORDER BY j.nama_jenis ASC';
      params = [req.user.id_brand];
    }

    const types = await query(sql, params);
    res.json(types);
  } catch (err) {
    res.status(500).json({ error: 'Gagal mengambil data jenis barang.' });
  }
});

// Create jenis barang
router.post('/', authenticateToken, async (req, res) => {
  const { id_brand, nama_jenis, status } = req.body;
  const targetBrandId = req.user.role === 'super_admin' ? id_brand : req.user.id_brand;

  if (!targetBrandId || !nama_jenis) {
    return res.status(400).json({ error: 'Brand dan Nama Jenis wajib diisi.' });
  }

  try {
    const result = await run(
      'INSERT INTO jenis_barang (id_brand, nama_jenis, status, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
      [targetBrandId, nama_jenis, status || 'active']
    );
    res.status(201).json({ id_jenis: result.id, message: 'Jenis barang berhasil ditambahkan.' });
  } catch (err) {
    if (err.message.includes('UNIQUE') || err.message.includes('unique') || err.code === '23505') {
      return res.status(400).json({ error: 'Nama jenis barang sudah terdaftar untuk brand ini.' });
    }
    res.status(500).json({ error: 'Gagal menambahkan jenis barang.' });
  }
});

// Update jenis barang
router.put('/:id', authenticateToken, async (req, res) => {
  const id_jenis = req.params.id;
  const { nama_jenis, status, id_brand } = req.body;

  try {
    const existing = await get('SELECT id_brand FROM jenis_barang WHERE id_jenis = ?', [id_jenis]);
    if (!existing) {
      return res.status(404).json({ error: 'Jenis barang tidak ditemukan.' });
    }

    if (req.user.role === 'admin_brand' && existing.id_brand !== req.user.id_brand) {
      return res.status(403).json({ error: 'Akses ditolak. Jenis barang milik brand lain.' });
    }

    const targetBrandId = req.user.role === 'super_admin' ? (id_brand || existing.id_brand) : req.user.id_brand;

    await run(
      'UPDATE jenis_barang SET id_brand = ?, nama_jenis = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id_jenis = ?',
      [targetBrandId, nama_jenis, status, id_jenis]
    );
    res.json({ message: 'Jenis barang berhasil diperbarui.' });
  } catch (err) {
    if (err.message.includes('UNIQUE') || err.message.includes('unique') || err.code === '23505') {
      return res.status(400).json({ error: 'Nama jenis barang sudah terdaftar untuk brand ini.' });
    }
    res.status(500).json({ error: 'Gagal memperbarui jenis barang.' });
  }
});

// Delete jenis barang
router.delete('/:id', authenticateToken, async (req, res) => {
  const id_jenis = req.params.id;

  try {
    const existing = await get('SELECT id_brand FROM jenis_barang WHERE id_jenis = ?', [id_jenis]);
    if (!existing) {
      return res.status(404).json({ error: 'Jenis barang tidak ditemukan.' });
    }

    if (req.user.role === 'admin_brand' && existing.id_brand !== req.user.id_brand) {
      return res.status(403).json({ error: 'Akses ditolak.' });
    }

    const hasItems = await get('SELECT id_barang FROM stok WHERE id_jenis = ? LIMIT 1', [id_jenis]);
    if (hasItems) {
      return res.status(400).json({ error: 'Jenis barang tidak dapat dihapus karena masih digunakan oleh produk. Silakan nonaktifkan saja.' });
    }

    await run('DELETE FROM jenis_barang WHERE id_jenis = ?', [id_jenis]);
    res.json({ message: 'Jenis barang berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus jenis barang.' });
  }
});

module.exports = router;
