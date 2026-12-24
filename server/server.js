require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const Booking = require('./models/Booking');
const DemoOtp = require('./models/DemoOtp');
const crypto = require('crypto');

const app = express();
const path = require('node:path');
app.use(express.static(path.join(__dirname, '../client/dist')));

const TIMES = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00'];
app.use(cors());
app.use(express.json());
app.get('/api/config', (req, res) => res.json({ otpMode: process.env.OTP_MODE === 'demo' ? 'demo' : 'sms' }));

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}
function today() {
  // Salon time is India time, independently of the server's timezone.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function slotHasPassed(date, time) {
  if (date !== today()) return false;
  const currentTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
  return time <= currentTime;
}
function adminOnly(req, res, next) {
  if (!process.env.ADMIN_KEY || req.get('x-admin-key') !== process.env.ADMIN_KEY) {
    return res.status(401).json({ message: 'Invalid admin password.' });
  }
  next();
}

function hasStarted(booking) {
  return Date.now() >= Date.parse(`${booking.date}T${booking.time}:00+05:30`);
}
function phoneForSms(phone) {
  const cleaned = phone.replace(/[\s()-]/g, '');
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  return null;
}
async function verifyRequest(endpoint, fields) {
  if (process.env.OTP_MODE === 'demo') {
    if (endpoint === 'Verifications') {
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      const sid = `VE${crypto.randomBytes(16).toString('hex')}`;
      await DemoOtp.create({ sid, phone: fields.To, codeHash: crypto.createHash('sha256').update(`${sid}:${code}`).digest('hex'), expiresAt: new Date(Date.now() + 5 * 60 * 1000) });
      console.log(`[DEMO OTP] ${fields.To}: ${code} (expires in 5 minutes; not sent by SMS)`);
      return { sid };
    }
    const otp = await DemoOtp.findOneAndUpdate({ sid: fields.VerificationSid, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } }, { new: true });
    if (!otp) { const error = new Error('OTP expired or invalid. Please request a new OTP.'); error.status = 400; throw error; }
    const hash = crypto.createHash('sha256').update(`${otp.sid}:${fields.Code}`).digest('hex');
    if (hash !== otp.codeHash) return { status: 'pending' };
    const consumed = await DemoOtp.findOneAndDelete({ _id: otp._id, codeHash: hash, expiresAt: { $gt: new Date() } });
    return consumed ? { status: 'approved', to: otp.phone } : { status: 'pending' };
  }
  const { TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token, TWILIO_VERIFY_SERVICE_SID: service } = process.env;
  if (!account || !token || !service) {
    const error = new Error('SMS OTP is not configured. Set up Twilio Verify in server/.env.'); error.status = 503; throw error;
  }
  const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(service)}/${endpoint}`, {
    method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${account}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields), signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(endpoint === 'VerificationCheck' && response.status === 404 ? 'OTP expired or invalid. Please request a new OTP.' : 'OTP service could not process the request. Please try again.'); error.status = 400; throw error; }
  return data;
}

app.post('/api/admin/bookings/:id/otp', adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid booking ID.' });
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status !== 'booked') return res.status(400).json({ message: 'OTP is available only for booked appointments.' });
    if (req.body?.action === 'done' && !hasStarted(booking)) return res.status(400).json({ message: 'The appointment has not started yet.' });
    if (!['done', 'cancel'].includes(req.body?.action)) return res.status(400).json({ message: 'Choose a valid action.' });
    const phone = phoneForSms(booking.phone);
    if (!phone) return res.status(400).json({ message: 'The saved phone number is invalid. Use a 10-digit Indian mobile number or an international number with country code.' });
    const verification = await verifyRequest('Verifications', { To: phone, Channel: 'sms' });
    await Booking.updateOne({ _id: booking._id, status: 'booked' }, { $set: { verificationSid: verification.sid } });
    res.json({ message: process.env.OTP_MODE === 'demo' ? 'Demo OTP is shown in the server terminal.' : 'OTP sent to the customer’s phone.' });
  } catch (error) { next(error); }
});

app.post('/api/booking-otp', async (req, res, next) => {
  try {
    const phone = typeof req.body?.phone === 'string' && phoneForSms(req.body.phone);
    if (!phone) return res.status(400).json({ message: 'Enter a valid Indian mobile number or international number with country code.' });
    const verification = await verifyRequest('Verifications', { To: phone, Channel: 'sms' });
    res.json({ verificationSid: verification.sid, message: process.env.OTP_MODE === 'demo' ? 'Demo OTP is shown in the server terminal.' : 'OTP sent to your phone.' });
  } catch (error) { next(error); }
});

app.post('/api/admin/bookings/:id/done', adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid booking ID.' });
    const code = req.body?.code;
    if (typeof code !== 'string' || !/^\d{4,10}$/.test(code)) return res.status(400).json({ message: 'Enter a valid OTP.' });
    const booking = await Booking.findById(req.params.id).select('+verificationSid');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status !== 'booked' || !hasStarted(booking)) return res.status(400).json({ message: 'Only booked appointments that have started can be marked done.' });
    if (!booking.verificationSid) return res.status(400).json({ message: 'Request an OTP for this appointment first.' });
    const result = await verifyRequest('VerificationCheck', { VerificationSid: booking.verificationSid, Code: code });
    if (result.status !== 'approved') return res.status(400).json({ message: 'Incorrect OTP. Please try again.' });
    const updated = await Booking.findOneAndUpdate({ _id: booking._id, status: 'booked', verificationSid: booking.verificationSid }, { $set: { status: 'done' }, $unset: { verificationSid: 1 } }, { new: true });
    if (!updated) return res.status(409).json({ message: 'Appointment changed. Please refresh the list.' });
    res.json({ message: 'Appointment marked done.', booking: updated });
  } catch (error) { next(error); }
});

app.get('/api/slots', async (req, res, next) => {
  try {
    const { date } = req.query;
    if (!validDate(date) || date < today()) return res.status(400).json({ message: 'Choose a valid future date.' });
    const bookings = await Booking.find({ date, status: 'booked' }).select('time -_id').lean();
    const taken = new Set(bookings.map((booking) => booking.time));
    res.json({ slots: TIMES.map((time) => ({ time, available: !taken.has(time) && !slotHasPassed(date, time) })) });
  } catch (error) { next(error); }
});

app.post('/api/bookings', async (req, res, next) => {
  try {
    const { name, phone, service, date, time, verificationSid, code } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 ||
        typeof service !== 'string' || !service.trim() || service.trim().length > 80 ||
        typeof phone !== 'string' || !/^[\d\s+()-]{7,20}$/.test(phone) ||
        !validDate(date) || date < today() || !TIMES.includes(time) || slotHasPassed(date, time)) {
      return res.status(400).json({ message: 'Please enter valid details and choose an available date and time.' });
    }
    const normalizedPhone = phoneForSms(phone);
    if (!normalizedPhone || typeof verificationSid !== 'string' || !/^VE[0-9a-fA-F]{32}$/.test(verificationSid) || typeof code !== 'string' || !/^\d{4,10}$/.test(code)) return res.status(400).json({ message: 'Please request and enter the OTP sent to your phone.' });
    if (await Booking.exists({ date, time, status: 'booked' })) return res.status(409).json({ message: 'This slot is already booked. Please choose another time.' });
    const verification = await verifyRequest('VerificationCheck', { VerificationSid: verificationSid, Code: code });
    if (verification.status !== 'approved' || verification.to !== normalizedPhone) return res.status(400).json({ message: 'OTP is incorrect or does not match this phone number.' });
    const booking = await Booking.create({ name, phone, service, date, time });
    res.status(201).json({ message: 'Appointment booked successfully!', booking });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'This slot was just booked. Please choose another time.' });
    next(error);
  }
});

app.get('/api/admin/bookings', adminOnly, async (req, res, next) => {
  try {
    const bookings = await Booking.find().sort({ date: 1, time: 1 }).lean();
    res.json({ bookings });
  } catch (error) { next(error); }
});

app.patch('/api/admin/bookings/:id/cancel', adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid booking ID.' });
    const code = req.body?.code;
    if (typeof code !== 'string' || !/^\d{4,10}$/.test(code)) return res.status(400).json({ message: 'Enter a valid OTP.' });
    const booking = await Booking.findById(req.params.id).select('+verificationSid');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.status !== 'booked' || !booking.verificationSid) return res.status(400).json({ message: 'Request an OTP for this booked appointment first.' });
    const result = await verifyRequest('VerificationCheck', { VerificationSid: booking.verificationSid, Code: code });
    if (result.status !== 'approved') return res.status(400).json({ message: 'Incorrect OTP. Please try again.' });
    const updated = await Booking.findOneAndUpdate({ _id: booking._id, status: 'booked', verificationSid: booking.verificationSid }, { $set: { status: 'cancelled' }, $unset: { verificationSid: 1 } }, { new: true });
    if (!updated) return res.status(409).json({ message: 'Appointment changed. Please refresh the list.' });
    res.json({ message: 'Appointment cancelled.', booking: updated });
  } catch (error) { next(error); }
});

app.delete('/api/admin/bookings/:id', adminOnly, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid booking ID.' });
    const booking = await Booking.findOneAndDelete({ _id: req.params.id, status: { $in: ['cancelled', 'done'] } });
    if (!booking) return res.status(400).json({ message: 'Only cancelled or completed appointments can be deleted.' });
    res.json({ message: 'Appointment deleted.' });
  } catch (error) { next(error); }
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(error.status || 500).json({ message: error.status ? error.message : 'Something went wrong. Please try again.' });
});

async function start() {
  if (!process.env.MONGO_URI || !process.env.ADMIN_KEY) throw new Error('Set MONGO_URI and ADMIN_KEY in server/.env first.');
  await mongoose.connect(process.env.MONGO_URI);
  await Booking.init(); // Ensure the unique slot index exists before accepting requests.
  app.listen(process.env.PORT || 5000, () => console.log(`Server running on port ${process.env.PORT || 5000}`));
}
start().catch((error) => { console.error('Could not start server:', error.message); process.exit(1); });


