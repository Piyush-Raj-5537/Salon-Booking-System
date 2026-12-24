import { useEffect, useState } from 'react';

const services = [
  { name: 'Signature Haircut', detail: 'A fresh cut, shaped around you.', price: '₹499', icon: '✂', number: '01' },
  { name: 'Hair Styling', detail: 'A little polish for any occasion.', price: '₹699', icon: '✳', number: '02' },
  { name: 'Beard Grooming', detail: 'A clean shape and a sharp finish.', price: '₹299', icon: '◒', number: '03' },
  { name: 'Glow Facial', detail: 'A reset for refreshed, happy skin.', price: '₹899', icon: '✦', number: '04' },
];

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function readableDate(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}
function displayTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}
async function request(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
}

function App() {
  const [service, setService] = useState(services[0].name);
  const [date, setDate] = useState(localDate);
  const [slots, setSlots] = useState([]);
  const [time, setTime] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [verificationSid, setVerificationSid] = useState('');
  const [otp, setOtp] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpMode, setOtpMode] = useState('sms');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotError, setSlotError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [bookings, setBookings] = useState(null);
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    request('/api/config').then(data => setOtpMode(data.otpMode)).catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let current = true;
    setLoadingSlots(true);
    setSlotError('');
    setTime('');
    request(`/api/slots?date=${encodeURIComponent(date)}`)
      .then(data => { if (current) setSlots(data.slots); })
      .catch(() => { if (current) { setSlots([]); setSlotError('Could not load slots. Make sure the server is running.'); } })
      .finally(() => { if (current) setLoadingSlots(false); });
    return () => { current = false; };
  }, [date, refresh]);

  async function book(event) {
    event.preventDefault();
    setError(''); setMessage('');
    if (!time) { setError('Please choose an available time slot.'); return; }
    setSubmitting(true);
    try {
      await request('/api/bookings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), phone: phone.trim(), service, date, time, verificationSid, code: otp.trim() }),
      });
      setMessage(`You're booked! ${service} on ${readableDate(date)} at ${displayTime(time)}.`);
      setName(''); setPhone(''); setOtp(''); setVerificationSid(''); setRefresh(value => value + 1);
    } catch (err) { setError(err.message); setRefresh(value => value + 1); }
    finally { setSubmitting(false); }
  }

  async function sendBookingOtp() {
    setError(''); setMessage(''); setSendingOtp(true); setVerificationSid(''); setOtp('');
    try {
      const data = await request('/api/booking-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phone.trim() }) });
      setVerificationSid(data.verificationSid); setMessage(data.message + ' Enter it below to confirm your appointment.');
    } catch (err) { setError(err.message); }
    finally { setSendingOtp(false); }
  }

  async function loadBookings(event) {
    if (event) event.preventDefault();
    setAdminError(''); setAdminLoading(true);
    try {
      const data = await request('/api/admin/bookings', { headers: { 'x-admin-key': adminKey } });
      setBookings(Array.isArray(data) ? data : data.bookings);
    } catch (err) { setBookings(null); setAdminError(err.message); }
    finally { setAdminLoading(false); }
  }
  async function cancelBooking(id) {
    if (!window.confirm('Cancel this appointment?')) return;
    setAdminError('');
    try {
      const result = await request(`/api/admin/bookings/${id}/otp`, { method: 'POST', headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel' }) });
      const code = window.prompt(result.message + ' Enter it to cancel:');
      if (code === null) return;
      await request(`/api/admin/bookings/${id}/cancel`, { method: 'PATCH', headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.trim() }) });
      await loadBookings(); setRefresh(value => value + 1);
    } catch (err) { setAdminError(err.message); }
  }
  async function markDone(id) {
    setAdminError('');
    try {
      const result = await request('/api/admin/bookings/' + id + '/otp', { method: 'POST', headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'done' }) });
      const code = window.prompt(result.message + ' Enter the OTP:');
      if (code === null) return;
      await request('/api/admin/bookings/' + id + '/done', { method: 'POST', headers: { 'x-admin-key': adminKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code.trim() }) });
      await loadBookings(); setRefresh(value => value + 1);
    } catch (err) { setAdminError(err.message); }
  }
  async function deleteBooking(id) {
    if (!window.confirm('Permanently delete this appointment? If it is booked, its time slot will become available.')) return;
    setAdminError('');
    try {
      await request(`/api/admin/bookings/${id}`, { method: 'DELETE', headers: { 'x-admin-key': adminKey } });
      await loadBookings(); setRefresh(value => value + 1);
    } catch (err) { setAdminError(err.message); }
  }

  return <>
    <header className="header">
      <a className="brand" href="#home" aria-label="Transform Salon home"><span className="brand-mark">T<span>✳</span></span><span>TRANSFORM<small>SALON</small></span></a>
      <nav aria-label="Main navigation"><a href="#services">Services</a><a href="#how">How it works</a><button className="nav-admin" onClick={() => setAdminOpen(true)}>Admin</button></nav>
      <a className="header-cta" href="#booking">Book a visit <span>↗</span></a>
    </header>
    <main id="home">
      <section className="hero shell">
        <div className="hero-copy">
          <p className="eyebrow"><span className="dot" /> YOUR MOMENT, YOUR WAY</p>
          <h1>Good hair days<br /><em>start here.</em></h1>
          <p className="hero-text">A little time for yourself goes a long way. Find your service, choose a time, and leave the rest to us.</p>
          <div className="hero-actions"><a className="button button-dark" href="#booking">Book your appointment <span>↗</span></a><a className="text-link" href="#services">Explore services <span>↓</span></a></div>
          <div className="hero-note"><span className="stars">✦ ✦ ✦</span><span>Thoughtful care, from start to finish.</span></div>
        </div>
        <div className="hero-art" aria-label="An illustration representing a moment of salon self care" role="img">
          <div className="art-sun">✳</div>
          <svg className="salon-illustration pixel-portrait" viewBox="0 0 24 24" shapeRendering="crispEdges" aria-hidden="true">
            <path fill="#f8d5ae" d="M3 4h18v17H3z"/><path fill="#fff4db" d="M2 2h2v2H2zm18 2h2v2h-2zM3 11h2v2H3zm16 3h2v2h-2z"/>
            <path fill="#364138" d="M7 5h10v1h2v3h1v9h-3V9H7v9H4V9h1V6h2z"/>
            <path fill="#dd9b76" d="M8 10h8v8h-1v2H9v-2H8z"/><path fill="#f2b795" d="M8 9h8v7h-1v2H9v-2H8z"/>
            <path fill="#364138" d="M7 8h10v2h-3V9h-3v1H7zM9 12h2v1H9zm4 0h2v1h-2z"/><path fill="#b96b59" d="M10 15h4v1h-4z"/>
            <path fill="#829d7a" d="M7 19h3v1h4v-1h3v1h2v4H5v-4h2z"/><path fill="#e7eed9" d="M9 19h1v1h4v-1h1v2H9z"/>
            <path fill="#d18c6b" d="M2 17h2v1H2zm18-9h2v1h-2z"/><path fill="#fff7e5" d="M4 7h1v1h1v1H5v1H4V9H3V8h1zm15 11h1v1h1v1h-1v1h-1v-1h-1v-1h1z"/>
          </svg>
          <div className="art-label"><span>MADE FOR YOU</span><strong>Take a little<br /><em>you time.</em></strong><span>✳ &nbsp; TRANSFORM SALON</span></div>
          <div className="art-caption">A LITTLE RITUAL FOR A BETTER DAY <span>↗</span></div>
        </div>
      </section>
      <div className="ticker" aria-hidden="true"><span>GOOD DAYS START WITH YOU</span><b>✳</b><span>A MOMENT TO UNWIND</span><b>✳</b><span>COME AS YOU ARE</span><b>✳</b><span>GOOD DAYS START WITH YOU</span></div>
      <section id="services" className="section shell">
        <div className="section-heading"><div><p className="eyebrow">01 / THE MENU</p><h2>A little something<br /><em>for you.</em></h2></div><p>From a fresh cut to a moment of calm, choose the care that feels right.</p></div>
        <div className="service-grid">{services.map(item => <button key={item.name} className={`service-card ${service === item.name ? 'selected' : ''}`} onClick={() => { setService(item.name); document.getElementById('booking').scrollIntoView({ behavior: 'smooth' }); }}><span className="card-top"><span>{item.number} / SERVICE</span><span className="card-icon">{item.icon}</span></span><span className="card-title">{item.name}</span><span className="card-detail">{item.detail}</span><span className="card-bottom"><strong>{item.price}</strong><span>Book this ↗</span></span></button>)}</div>
        <p className="price-note">Prices shown are sample prices for this demo.</p>
      </section>
      <section id="how" className="how-section"><div className="shell how-inner"><div><p className="eyebrow">02 / SIMPLE AS THAT</p><h2>More you time.<br /><em>Less planning.</em></h2></div><div className="steps"><div><span>01</span><p><strong>Pick your service</strong><small>Choose what feels right for you.</small></p></div><div><span>02</span><p><strong>Find your time</strong><small>See available slots at a glance.</small></p></div><div><span>03</span><p><strong>Enjoy your visit</strong><small>You're all set. See you soon!</small></p></div></div></div></section>
      <section id="booking" className="section shell booking-section"><div className="booking-copy"><p className="eyebrow">03 / MAKE IT HAPPEN</p><h2>Let's make<br /><em>time for you.</em></h2><p>Choose a service and a time that works. Your next good day is just a few clicks away.</p><div className="hours"><span>✳</span><div><strong>Studio hours</strong><small>Every day · 10:00 AM – 5:00 PM</small></div></div></div>
        <form className="booking-form" onSubmit={book}>
          <div className="form-heading"><div><span>YOUR APPOINTMENT</span><h3>Book your visit</h3></div><span className="form-flower">✳</span></div>
          <label htmlFor="service">Choose a service</label><select id="service" value={service} onChange={e => setService(e.target.value)}>{services.map(item => <option key={item.name}>{item.name}</option>)}</select>
          <label htmlFor="date">Choose a date</label><input id="date" type="date" value={date} min={localDate()} onChange={e => setDate(e.target.value)} required />
          <fieldset><legend>Choose a time <span>· {date ? readableDate(date) : ''}</span></legend>{loadingSlots ? <p className="helper">Finding available times…</p> : slotError ? <p className="error" role="alert">{slotError}</p> : <div className="slots">{slots.map(slot => <button key={slot.time} type="button" disabled={!slot.available} className={time === slot.time ? 'active' : ''} onClick={() => setTime(slot.time)}>{displayTime(slot.time)}</button>)}</div>}<p className="helper">Unavailable times are shown in grey. Each appointment takes one hour.</p></fieldset>
          <div className="form-row"><div><label htmlFor="name">Your name</label><input id="name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Aisha Sharma" maxLength={80} required /></div><div><label htmlFor="phone">Phone number</label><input id="phone" type="tel" value={phone} onChange={e => { setPhone(e.target.value); setVerificationSid(''); setOtp(''); setMessage(''); }} placeholder="e.g. 9876543210" maxLength={15} required /></div></div>
          <button type="button" className="button button-dark" onClick={sendBookingOtp} disabled={sendingOtp || !phone.trim()}>{sendingOtp ? 'Sending OTP…' : 'Send OTP'}</button>
          {otpMode === 'demo' && <p className="helper">Demo mode: the OTP appears in the server terminal and is not sent by SMS.</p>}<label htmlFor="otp">Enter OTP</label><input id="otp" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e => setOtp(e.target.value)} placeholder="Enter OTP" required />
          {error && <p className="notice error" role="alert">{error}</p>}{message && <p className="notice success" role="status">{message}</p>}
          <button className="button button-dark submit" disabled={submitting || loadingSlots || !!slotError || !verificationSid || !otp.trim()}>{submitting ? 'Booking…' : 'Confirm appointment'} <span>↗</span></button>
          <p className="form-foot">No payment required to book.</p>
        </form>
      </section>
    </main>
    <footer><div className="shell footer-inner"><div><a className="brand footer-brand" href="#home"><span className="brand-mark">T<span>✳</span></span><span>TRANSFORM<small>SALON</small></span></a><p>A little more care, every day.</p></div><div><span>TAKE YOUR TIME</span><p>Made for your next good day. ✳</p></div><button onClick={() => setAdminOpen(true)}>Admin access ↗</button></div><div className="shell footer-bottom">© {new Date().getFullYear()} TRANSFORM SALON <span>MADE WITH CARE</span></div></footer>
    {adminOpen && <div className="modal-backdrop" onClick={() => setAdminOpen(false)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="admin-title" onClick={e => e.stopPropagation()}><div className="modal-top"><div><p className="eyebrow">STUDIO TOOLS</p><h2 id="admin-title">Appointments</h2></div><button className="close" onClick={() => setAdminOpen(false)} aria-label="Close admin panel">×</button></div><p>Enter the admin key from your server settings to view and manage bookings.</p><form className="admin-form" onSubmit={loadBookings}><label htmlFor="key">Admin key</label><div><input id="key" type="password" value={adminKey} onChange={e => setAdminKey(e.target.value)} required placeholder="Enter admin key" /><button className="button button-dark" disabled={adminLoading}>{adminLoading ? 'Loading…' : 'View bookings'}</button></div></form>{adminError && <p className="notice error" role="alert">{adminError}</p>}{bookings && <div className="booking-list"><h3>All appointments <span>{bookings.length}</span></h3>{bookings.length === 0 ? <p>No bookings yet.</p> : bookings.map(item => <article key={item._id}><div><strong>{item.name}</strong><small>{item.service} · {readableDate(item.date)} · {displayTime(item.time)}</small><small>{item.phone}</small></div><div><span className={`status ${item.status === 'cancelled' ? 'cancelled' : ''}`}>{item.status || 'booked'}</span>{item.status === 'booked' && <><button onClick={() => cancelBooking(item._id)}>Cancel</button><button disabled={clock < Date.parse(item.date + 'T' + item.time + ':00+05:30')} title="Available after the appointment start time" onClick={() => markDone(item._id)}>Done</button></>}{item.status !== 'booked' && <button onClick={() => deleteBooking(item._id)}>Delete</button>}</div></article>)}</div>}</div></div>}
  </>;
}

export default App;
