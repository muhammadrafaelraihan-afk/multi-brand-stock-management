const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { query, run, get } = require('../config/db');
const { authenticateToken, requireSuperAdmin } = require('../middleware/auth');

// Get all admins (Super Admin only)
router.get('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  try {
    const users = await query(
      `SELECT u.id_user, u.id_brand, u.nama, u.username, u.email, u.role, u.status, u.created_at, b.nama_brand 
       FROM users u
       LEFT JOIN brands b ON u.id_brand = b.id_brand
       ORDER BY u.role DESC, u.nama ASC`
    );
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: 'Gagal mengambil data user.' });
  }
});

// Create admin (Super Admin only)
router.post('/', authenticateToken, requireSuperAdmin, async (req, res) => {
  const { id_brand, nama, username, email, password, role, status } = req.body;

  if (!nama || !username || !email || !password || !role) {
    return res.status(400).json({ error: 'Semua field (Nama, Username, Email, Password, Role) wajib diisi.' });
  }

  if (role === 'admin_brand' && !id_brand) {
    return res.status(400).json({ error: 'Admin Brand wajib dikaitkan dengan sebuah Brand.' });
  }

  try {
    const hashedPassword = bcrypt.hashSync(password, 10);
    const result = await run(
      `INSERT INTO users (id_brand, nama, username, email, password, role, status, updated_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [role === 'super_admin' ? null : id_brand, nama, username, email, hashedPassword, role, status || 'active']
    );
    res.status(201).json({ id_user: result.id, message: 'Admin berhasil ditambahkan.' });
  } catch (err) {
    const msg = (err.message || '').toLowerCase();
    const detail = (err.detail || '').toLowerCase();
    if (msg.includes('username') || detail.includes('username')) {
      return res.status(400).json({ error: 'Username sudah digunakan.' });
    }
    if (msg.includes('email') || detail.includes('email')) {
      return res.status(400).json({ error: 'Email sudah digunakan.' });
    }
    res.status(500).json({ error: 'Gagal menambahkan admin.' });
  }
});

// Update admin (Super Admin only)
router.put('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  const id_user = req.params.id;
  const { id_brand, nama, username, email, password, role, status } = req.body;

  if (!nama || !username || !email || !role) {
    return res.status(400).json({ error: 'Field Nama, Username, Email, dan Role wajib diisi.' });
  }

  if (role === 'admin_brand' && !id_brand) {
    return res.status(400).json({ error: 'Admin Brand wajib dikaitkan dengan sebuah Brand.' });
  }

  try {
    let sql, params;
    if (password && password.trim() !== '') {
      const hashedPassword = bcrypt.hashSync(password, 10);
      sql = `UPDATE users SET id_brand = ?, nama = ?, username = ?, email = ?, password = ?, role = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id_user = ?`;
      params = [role === 'super_admin' ? null : id_brand, nama, username, email, hashedPassword, role, status, id_user];
    } else {
      sql = `UPDATE users SET id_brand = ?, nama = ?, username = ?, email = ?, role = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id_user = ?`;
      params = [role === 'super_admin' ? null : id_brand, nama, username, email, role, status, id_user];
    }

    await run(sql, params);
    res.json({ message: 'Data admin berhasil diperbarui.' });
  } catch (err) {
    const msg = (err.message || '').toLowerCase();
    const detail = (err.detail || '').toLowerCase();
    if (msg.includes('username') || detail.includes('username')) {
      return res.status(400).json({ error: 'Username sudah digunakan.' });
    }
    if (msg.includes('email') || detail.includes('email')) {
      return res.status(400).json({ error: 'Email sudah digunakan.' });
    }
    res.status(500).json({ error: 'Gagal memperbarui admin.' });
  }
});

// Delete admin (Super Admin only)
router.delete('/:id', authenticateToken, requireSuperAdmin, async (req, res) => {
  const id_user = req.params.id;

  if (parseInt(id_user) === req.user.id_user) {
    return res.status(400).json({ error: 'Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif.' });
  }

  try {
    await run('DELETE FROM users WHERE id_user = ?', [id_user]);
    res.json({ message: 'Admin berhasil dihapus.' });
  } catch (err) {
    res.status(500).json({ error: 'Gagal menghapus admin.' });
  }
});

module.exports = router;
