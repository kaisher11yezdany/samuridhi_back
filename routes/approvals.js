const express  = require('express');
const Approval = require('../models/Approval');
const AuditLog = require('../models/AuditLog');
const auth     = require('../middleware/auth');
const router   = express.Router();

const ADMIN_ROLES = ['Super Admin', 'Management'];

// GET all approvals
router.get('/', auth, async (req, res) => {
  try {
    const { type, status } = req.query;
    const filter = {};
    if (type   && type   !== 'All') filter.type   = type;
    if (status && status !== 'All') filter.status  = status;
    res.json(await Approval.find(filter).sort({ createdAt: -1 }));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST create a new approval request
router.post('/', auth, async (req, res) => {
  try {
    const count = await Approval.countDocuments();
    const doc = await Approval.create({
      ...req.body,
      approvalId: `APR-${String(count + 1).padStart(3, '0')}`,
      requestedBy: req.user.name,
      requestedByRole: req.user.role,
    });
    res.status(201).json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// POST submit a role confirmation (non-admin sign-off)
router.post('/:id/confirm', auth, async (req, res) => {
  try {
    const doc = await Approval.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Not found' });
    if (doc.status === 'Approved' || doc.status === 'Rejected') {
      return res.status(400).json({ message: 'Approval is already finalised by admin.' });
    }
    // Replace existing confirmation from same role (re-confirm)
    doc.confirmations = doc.confirmations.filter(c => c.role !== req.user.role);
    doc.confirmations.push({ role: req.user.role, name: req.user.name, remarks: req.body.remarks || '' });
    // Update overall status
    if (doc.adminStatus === 'Pending') doc.status = 'Role Confirmed';
    await doc.save();
    await AuditLog.create({
      user: req.user.name, role: req.user.role,
      action: 'Role Confirmation Submitted',
      module: 'Approval Workflows',
      target: `${doc.type}: ${doc.reference || doc.approvalId}`,
      ip: req.ip, severity: 'Info',
    });
    res.json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// PUT admin approve or reject (final decision)
router.put('/:id', auth, async (req, res) => {
  try {
    const doc = await Approval.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Not found' });

    const { status, remarks } = req.body;
    const isAdmin = ADMIN_ROLES.includes(req.user.role);

    if ((status === 'Approved' || status === 'Rejected') && !isAdmin) {
      return res.status(403).json({ message: 'Only Admin or Management can give the final approval.' });
    }

    if (status === 'Approved' || status === 'Rejected') {
      doc.adminStatus     = status;
      doc.adminRemarks    = remarks || '';
      doc.adminApprovedBy = req.user.name;
      doc.adminApprovedAt = new Date();
      doc.status          = status; // overall mirrors admin decision
    } else {
      // Allow updating other fields (reference, description, priority etc.)
      Object.assign(doc, req.body);
    }

    await doc.save();

    const action = status === 'Approved' ? 'Approval Granted' : status === 'Rejected' ? 'Approval Rejected' : 'Approval Updated';
    await AuditLog.create({
      user: req.user.name, role: req.user.role, action,
      module: 'Approval Workflows',
      target: `${doc.type}: ${doc.reference || doc.approvalId}`,
      ip: req.ip, severity: status === 'Rejected' ? 'Warning' : 'Info',
    });
    res.json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

module.exports = router;
