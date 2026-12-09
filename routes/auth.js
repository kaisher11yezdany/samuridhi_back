const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Role = require('../models/Role');
const AuditLog = require('../models/AuditLog');
const auth = require('../middleware/auth');
const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user || !(await user.matchPassword(password))) {
      await AuditLog.create({ user: username, role: '-', action: 'Failed Login', module: 'Authentication', target: `Username: ${username}`, ip: req.ip, severity: 'Warning' });
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    let permissions = null;
    if (user.roleId) {
      const role = await Role.findById(user.roleId).lean();
      if (role) permissions = role.permissions;
    }

    const payload = { id: user._id, username: user.username, role: user.role, name: user.name, permissions };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '24h' });

    await AuditLog.create({ user: user.name, role: user.role, action: 'Login', module: 'Authentication', target: `Username: ${username}`, ip: req.ip, severity: 'Info' });
    res.json({ token, user: { id: user._id, name: user.name, username: user.username, role: user.role, email: user.email, permissions } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/me', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password').populate('roleId', 'name permissions');
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update own profile (name, email, phone)
router.put('/me', auth, async (req, res) => {
  try {
    const { name, email, phone } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { ...(name && { name }), ...(email !== undefined && { email }), ...(phone !== undefined && { phone }) },
      { new: true }
    ).select('-password');
    await AuditLog.create({ user: user.name, role: user.role, action: 'Profile Updated', module: 'Authentication', target: `Username: ${user.username}`, ip: req.ip, severity: 'Info' });
    res.json(user);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Change own password
router.put('/me/password', auth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) return res.status(400).json({ message: 'Both current and new password are required' });
    const user = await User.findById(req.user.id);
    if (!(await user.matchPassword(currentPassword))) return res.status(401).json({ message: 'Current password is incorrect' });
    user.password = newPassword;
    await user.save();
    await AuditLog.create({ user: user.name, role: user.role, action: 'Password Changed', module: 'Authentication', target: `Username: ${user.username}`, ip: req.ip, severity: 'Warning' });
    res.json({ message: 'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
