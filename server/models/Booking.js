const mongoose = require('mongoose');

// Each document represents one appointment. Date and time are stored as
// readable strings because customers choose a salon-local date and time.
const bookingSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  service: { type: String, required: true, trim: true, maxlength: 80 },
  date: { type: String, required: true },
  time: { type: String, required: true },
  status: { type: String, enum: ['booked', 'cancelled', 'done'], default: 'booked' },
  verificationSid: { type: String, select: false }
}, { timestamps: true });

// The database enforces this too, so simultaneous requests cannot book
// the same slot. A cancelled appointment releases its slot.
bookingSchema.index({ date: 1, time: 1 }, {
  unique: true,
  partialFilterExpression: { status: 'booked' }
});

module.exports = mongoose.model('Booking', bookingSchema);
