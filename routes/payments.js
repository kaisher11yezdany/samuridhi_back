const express  = require('express');
const crypto   = require('crypto');
const Razorpay = require('razorpay');
const Payment  = require('../models/Payment');
const auth     = require('../middleware/auth');

const router = express.Router();

const rzp = new Razorpay({
  key_id:     process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/* ── List all payments ── */
router.get('/', auth, async (req, res) => {
  try {
    const filter = {};
    if (req.query.module) filter.module = req.query.module;
    if (req.query.status) filter.status = req.query.status;
    const payments = await Payment.find(filter).sort({ createdAt: -1 });
    res.json(payments);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Payment stats ── */
router.get('/stats', auth, async (req, res) => {
  try {
    const all = await Payment.find();
    const total      = all.reduce((s, p) => s + p.amount, 0);
    const paid       = all.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
    const pending    = all.filter(p => ['created','link_sent'].includes(p.status)).reduce((s, p) => s + p.amount, 0);
    const failed     = all.filter(p => p.status === 'failed').reduce((s, p) => s + p.amount, 0);
    const count      = { total: all.length, paid: 0, pending: 0, failed: 0 };
    all.forEach(p => {
      if (p.status === 'paid') count.paid++;
      else if (['created','link_sent'].includes(p.status)) count.pending++;
      else if (p.status === 'failed') count.failed++;
    });
    res.json({ total, paid, pending, failed, count });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Create Razorpay Order (for checkout embed) ── */
router.post('/create-order', auth, async (req, res) => {
  try {
    const { customer, customerEmail, customerPhone, amount, description, module, moduleId, notes } = req.body;
    if (!amount || !customer || !module) return res.status(400).json({ message: 'customer, amount, module are required' });

    const order = await rzp.orders.create({
      amount:   Math.round(amount * 100), // paise
      currency: 'INR',
      receipt:  `rcpt_${Date.now()}`,
      notes:    { customer, description: description || '', module },
    });

    const count = await Payment.countDocuments();
    const invoiceNumber = `INV-${String(count + 1).padStart(4, '0')}`;

    const payment = await Payment.create({
      razorpayOrderId: order.id,
      module, moduleId, customer, customerEmail, customerPhone,
      amount, description, notes, invoiceNumber,
      status: 'created',
    });

    res.json({ order, payment, keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Verify payment after checkout ── */
router.post('/verify', auth, async (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, paymentDbId } = req.body;

    const expectedSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expectedSig !== razorpay_signature) {
      await Payment.findByIdAndUpdate(paymentDbId, { status: 'failed' });
      return res.status(400).json({ message: 'Invalid signature — payment not verified' });
    }

    // Fetch full payment details from Razorpay
    const rzpPayment = await rzp.payments.fetch(razorpay_payment_id);

    const updated = await Payment.findByIdAndUpdate(paymentDbId, {
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
      status: 'paid',
      paidAt: new Date(),
      method: rzpPayment.method,
    }, { new: true });

    res.json({ success: true, payment: updated });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Generate Payment Link (invoice link to send customer) ── */
router.post('/create-link', auth, async (req, res) => {
  try {
    const { customer, customerEmail, customerPhone, amount, description, module, moduleId, notes, expireBy } = req.body;
    if (!amount || !customer || !module) return res.status(400).json({ message: 'customer, amount, module are required' });

    const expireTs = expireBy
      ? Math.floor(new Date(expireBy).getTime() / 1000)
      : Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60; // 7 days default

    const linkPayload = {
      amount:      Math.round(amount * 100),
      currency:    'INR',
      description: description || `Payment from ${customer}`,
      expire_by:   expireTs,
      reminder_enable: true,
      notify: {
        sms:   !!customerPhone,
        email: !!customerEmail,
      },
      notes: { module, customer },
      callback_url:    '',
      callback_method: 'get',
    };

    if (customerEmail || customerPhone) {
      linkPayload.customer = {
        name:  customer,
        email: customerEmail || undefined,
        contact: customerPhone || undefined,
      };
    }

    const link = await rzp.paymentLink.create(linkPayload);

    const count = await Payment.countDocuments();
    const invoiceNumber = `INV-${String(count + 1).padStart(4, '0')}`;

    const payment = await Payment.create({
      razorpayLinkId: link.id,
      paymentLinkUrl: link.short_url,
      module, moduleId, customer, customerEmail, customerPhone,
      amount, description, notes, invoiceNumber,
      status: 'link_sent',
    });

    res.json({ link, payment });
  } catch (err) {
    console.error('Razorpay link error:', err);
    res.status(500).json({ message: err.error?.description || err.message });
  }
});

/* ── Fetch link status from Razorpay ── */
router.get('/link-status/:linkId', auth, async (req, res) => {
  try {
    const link = await rzp.paymentLink.fetch(req.params.linkId);
    // Update DB if paid
    if (link.status === 'paid') {
      await Payment.findOneAndUpdate(
        { razorpayLinkId: link.id },
        { status: 'paid', paidAt: new Date() }
      );
    } else if (link.status === 'expired') {
      await Payment.findOneAndUpdate({ razorpayLinkId: link.id }, { status: 'expired' });
    }
    res.json(link);
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Refresh all link statuses ── */
router.post('/sync-statuses', auth, async (req, res) => {
  try {
    const pending = await Payment.find({ status: 'link_sent', razorpayLinkId: { $exists: true } });
    const updated = [];
    for (const p of pending) {
      try {
        const link = await rzp.paymentLink.fetch(p.razorpayLinkId);
        if (link.status === 'paid') {
          await Payment.findByIdAndUpdate(p._id, { status: 'paid', paidAt: new Date() });
          updated.push(p.paymentId);
        } else if (link.status === 'expired') {
          await Payment.findByIdAndUpdate(p._id, { status: 'expired' });
        }
      } catch (_) {}
    }
    res.json({ synced: pending.length, updated });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

/* ── Update payment record manually ── */
router.put('/:id', auth, async (req, res) => {
  try {
    const doc = await Payment.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!doc) return res.status(404).json({ message: 'Not found' });
    res.json(doc);
  } catch (err) { res.status(400).json({ message: err.message }); }
});

/* ── Delete ── */
router.delete('/:id', auth, async (req, res) => {
  try {
    await Payment.findByIdAndDelete(req.params.id);
    res.json({ message: 'Deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
