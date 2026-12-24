# Salon Appointment Booking System

A beginner-friendly MERN project for booking salon appointments. Customers choose a service, date and available time; the salon admin can see and cancel bookings.

## Requirements
- Node.js 20 or newer (includes npm)
- MongoDB Community Server running locally, or a MongoDB Atlas connection string

## Run the project
Open this project folder in VS Code. Open two terminals.

For local development, after dependencies and `server/.env` are configured, you can instead start both frontend and backend from one terminal:
```powershell
cd client
npm run dev
```
Vite starts the backend if port 5000 is free; demo OTPs appear in this terminal. If the backend is already running, its own terminal shows OTPs. Keep the terminal open. MongoDB must be running.

### 1. Start MongoDB
Start your local MongoDB service. If using Atlas, copy its connection string instead. MongoDB is required: bookings are stored in the database.

### 2. Start the backend
In terminal 1:
```powershell
cd server
npm install
Copy-Item .env.example .env
```
Open `server/.env`. Set `MONGO_URI` if you use Atlas and change `ADMIN_KEY` to a password you choose. Then run:
```powershell
npm run dev
```
The server runs at http://localhost:5000. Keep this terminal open.

### 3. Start the frontend
In terminal 2:
```powershell
cd client
npm install
npm run dev
```
Open the local address printed in the terminal (normally http://localhost:5173). Keep both terminals open. Use the same `ADMIN_KEY` in the admin screen.

## How it works
- `client/src`: React interface, forms and API calls.
- `server/server.js`: Express routes, validation and database connection.
- `server/models/Booking.js`: Mongoose schema and unique slot index.
- `GET /api/slots?date=YYYY-MM-DD`: returns available slots.
- `POST /api/bookings`: creates an appointment.
- `GET /api/admin/bookings`: lists appointments (requires `x-admin-key`).
- `PATCH /api/admin/bookings/:id/cancel`: cancels an appointment (requires `x-admin-key`).
- `DELETE /api/admin/bookings/:id`: permanently deletes an appointment (requires `x-admin-key`).

Appointments use India time and one booking per hourly slot. Cancelling releases the slot. This is a learning/demo project: before public deployment, replace the shared admin key with proper authentication and HTTPS, restrict access, and add production security and privacy controls.

## Troubleshooting
- Database connection error: check MongoDB is running and `MONGO_URI` is correct.
- Slots do not load: check the backend terminal and ensure the backend is running on port 5000.
- Admin login fails: check the password matches `ADMIN_KEY` in `server/.env`, then restart the backend after changing it.

## SMS OTP for bookings
Create a Twilio Verify service and set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VERIFY_SERVICE_SID in server/.env, then restart the backend. Booking, cancellation and completion require an OTP sent to the customer's phone. Done is available after the appointment start time in India. Active bookings must be cancelled with OTP before deletion. SMS requires a configured account and may incur charges; without it new bookings and cancellations cannot be completed. Use a 10-digit Indian mobile number or an international number with country code.

### Free demo OTP mode
Set OTP_MODE=demo in server/.env and restart the backend. OTPs appear in the server terminal instead of being sent by SMS. They expire after five minutes. This mode does not verify that the customer owns the phone number and is for local demonstrations only. Remove OTP_MODE=demo and configure Twilio for real SMS verification.
