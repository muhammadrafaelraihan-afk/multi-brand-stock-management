const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { get } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'multi_brand_stock_secret_key_2026';

router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  
  console.log(`[DEBUG AUTH] Login attempt received. Username: "${username}", Password Length: ${password ? password.length : 0}`);

  if (!username || !password) {
    console.log('[DEBUG AUTH] Rejected: Username or password missing in request body.');
    return res.status(400).json({ error: 'Username/Email dan Password wajib diisi.' });
  }

  try {
    const searchVal = username.trim().toLowerCase();
    console.log(`[DEBUG AUTH] Searching user with username/email: "${searchVal}" (case-insensitive)`);

    const user = await get(
      `SELECT u.*, b.nama_brand 
       FROM users u 
       LEFT JOIN brands b ON u.id_brand = b.id_brand 
       WHERE (LOWER(u.username) = ? OR LOWER(u.email) = ?) AND u.status = 'active'`,
      [searchVal, searchVal]
    );

    if (!user) {
      console.log(`[DEBUG AUTH] Failed: User "${searchVal}" not found in database or is inactive.`);
      return res.status(400).json({ error: 'Username atau password salah.' });
    }

    console.log(`[DEBUG AUTH] User found in database: ID=${user.id_user}, Username="${user.username}", Role="${user.role}", BrandID=${user.id_brand}`);

    const isPasswordValid = bcrypt.compareSync(password, user.password);
    console.log(`[DEBUG AUTH] Bcrypt validation output: ${isPasswordValid}`);

    if (!isPasswordValid) {
      console.log(`[DEBUG AUTH] Failed: Password comparison failed for user "${user.username}".`);
      return res.status(400).json({ error: 'Username atau password salah.' });
    }

    const payload = {
      id_user: user.id_user,
      nama: user.nama,
      username: user.username,
      email: user.email,
      role: user.role,
      id_brand: user.id_brand,
      nama_brand: user.nama_brand
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
    console.log(`[DEBUG AUTH] JWT token successfully generated for user "${user.username}". Access Granted.`);

    res.json({
      token,
      user: payload
    });

  } catch (err) {
    console.error('Login route error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server saat login.' });
  }
});

router.get('/me', authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
