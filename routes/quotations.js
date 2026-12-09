const express    = require('express');
const Razorpay   = require('razorpay');
const Quotation  = require('../models/Quotation');
const AuditLog   = require('../models/AuditLog');
const auth       = require('../middleware/auth');
const router     = express.Router();

const rzp = new Razorpay({
  key_id:     process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// GET all quotations
router.get('/', auth, async (req, res) => {
  try {
    const { status } = req.query;
    const filter = status && status !== 'All' ? { status } : {};
    res.json(await Quotation.find(filter).sort({ createdAt: -1 }));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET single quotation
router.get('/:id', auth, async (req, res) => {
  try {
    const doc = await Quotation.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Not found' });
    res.json(doc);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST create quotation
router.post('/', auth, async (req, res) => {
  try {
    const doc = await Quotation.create({ ...req.body, createdBy: req.user.name });
    await AuditLog.create({ user: req.user.name, role: req.user.role, action: 'Quotation Created', module: 'Quotations', target: doc.quotationId, ip: req.ip, severity: 'Info' });
    res.status(201).json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// PUT update quotation
router.put('/:id', auth, async (req, res) => {
  try {
    const doc = await Quotation.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!doc) return res.status(404).json({ message: 'Not found' });
    res.json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

// DELETE quotation
router.delete('/:id', auth, async (req, res) => {
  try {
    await Quotation.findByIdAndDelete(req.params.id);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// POST generate Razorpay payment link from quotation
router.post('/:id/payment-link', auth, async (req, res) => {
  try {
    const doc = await Quotation.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Not found' });
    if (!doc.total || doc.total <= 0) return res.status(400).json({ message: 'Quotation total must be greater than zero.' });

    const expireBy = req.body.expireBy || Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60; // 7 days

    const link = await rzp.paymentLink.create({
      amount:      Math.round(doc.total * 100),
      currency:    'INR',
      accept_partial: false,
      description: `Payment for Quotation ${doc.quotationId}`,
      customer: {
        name:  doc.customerName  || '',
        email: doc.customerEmail || '',
        contact: doc.customerPhone || '',
      },
      notify: { sms: !!doc.customerPhone, email: !!doc.customerEmail },
      reminder_enable: true,
      expire_by: expireBy,
      notes: { quotationId: doc.quotationId, source: 'elevatorX' },
    });

    doc.paymentLinkId     = link.id;
    doc.paymentLinkUrl    = link.short_url;
    doc.paymentLinkStatus = link.status;
    doc.status            = 'Sent';
    await doc.save();

    await AuditLog.create({ user: req.user.name, role: req.user.role, action: 'Payment Link Created', module: 'Quotations', target: doc.quotationId, ip: req.ip, severity: 'Info' });
    res.json(doc);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET refresh payment link status
router.get('/:id/payment-link/status', auth, async (req, res) => {
  try {
    const doc = await Quotation.findById(req.params.id);
    if (!doc || !doc.paymentLinkId) return res.status(404).json({ message: 'No payment link found' });
    const link = await rzp.paymentLink.fetch(doc.paymentLinkId);
    if (link.status === 'paid') { doc.status = 'Paid'; doc.paymentLinkStatus = 'paid'; }
    else if (link.status === 'expired') { doc.paymentLinkStatus = 'expired'; }
    else { doc.paymentLinkStatus = link.status; }
    await doc.save();
    res.json(doc);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
