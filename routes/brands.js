const express = require('express');
const router = express.Router();
const { query, run, get } = require('../config/db');
const { authenticateToken, requireSuperAdmin } = require('../middleware/auth');

// Get Brands list (Super Admin gets all, Brand Admin gets their own)
router.get('/', authenticateToken, async (req, res) => {
  try {
    let brands;
    if (req.user.role === 'super_admin') {
      brands = await query('SELECT * FROM brands ORDER BY nama_brand ASC');
    } else {
      brands = await query('SELECT * FROM brands WHERE id_brand = ?', [req.user.id_brand]);
    }
    res.json(brands);
  } catch (err) {
    res.status(500).json({ error: 'Gagal mengambil data brand.' });
  }
});

// Create Brand (Super Admin only)
router.post('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  const { nama_brand, logo, deskripsi, status } = req.body;
  if (!nama_brand) {
    return res.status(400).json({ error: 'Nama brand wajib diisi.' });
  }

  try {
    const result = await run(
      'INSERT INTO brands (nama_brand, logo, deskripsi, status, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)',
      [nama_brand, logo || `https://placehold.co/100x100?text=${nama_brand}`, deskripsi || '', status || 'active']
    );
    res.status(201).json({ id_brand: result.id, message: 'Brand berhasil ditambahkan.' });
  } catch (err) {
    if (err.message.includes('UNIQUE') || err.message.includes('unique') || err.code === '23505') {
      return res.status(400).json({ error: 'Nama brand sudah terdaftar.' });
    }
    res.status(500).json({ error: 'Gagal menambahkan brand.' });
  }
});

// Update Brand (Super Admin only)
router.put('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  const { nama_brand, logo, deskripsi, status } = req.body;
  const id_brand = req.params.id;

  if (!nama_brand) {
    return res.status(400).json({ error: 'Nama brand wajib diisi.' });
  }

  try {
    await run(
      'UPDATE brands SET nama_brand = ?, logo = ?, deskripsi = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id_brand = ?',
      [nama_brand, logo, deskripsi, status, id_brand]
    );
    res.json({ message: 'Brand berhasil diperbarui.' });
  } catch (err) {
    if (err.message.includes('UNIQUE') || err.message.includes('unique') || err.code === '23505') {
      return res.status(400).json({ error: 'Nama brand sudah terdaftar.' });
    }
    res.status(500).json({ error: 'Gagal memperbarui brand.' });
  }
});

// Delete Brand (Super Admin only)
router.delete('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  const id_brand = req.params.id;

  try {
    // Check if brand contains users
    const hasUsers = await get('SELECT id_user FROM users WHERE id_brand = ? LIMIT 1', [id_brand]);
    if (hasUsers) {
      return res.status(400).json({ error: 'Brand tidak dapat dihapus karena masih memiliki admin yang terdaftar. Silakan nonaktifkan brand saja.' });
    }

    // Check if brand contains products
    const hasProducts = await get('SELECT id_barang FROM barang WHERE id_brand = ? LIMIT 1', [id_brand]);
    if (hasProducts) {
      return res.status(400).json({ error: 'Brand tidak dapat dihapus karena masih memiliki data barang. Silakan nonaktifkan brand saja.' });
    }

    await run('DELETE FROM brands WHERE id_brand = ?', [id_brand]);
    res.json({ message: 'Brand berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus brand.' });
  }
});

module.exports = router;
