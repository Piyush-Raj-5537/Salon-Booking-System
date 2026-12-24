import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';

// Start the local API with Vite, so slots and demo OTP work from one terminal.
function localBackend() {
  let backend;
  return {
    name: 'local-backend',
    async configureServer(server) {
      const alreadyRunning = await new Promise((resolve) => {
        const socket = createConnection({ host: '127.0.0.1', port: 5000 });
        socket.setTimeout(1000);
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => { socket.destroy(); resolve(false); });
        socket.once('timeout', () => { socket.destroy(); resolve(false); });
      });
      if (alreadyRunning) {
        console.log('Backend is already running on port 5000. Demo OTP appears in its terminal.');
        return;
      }
      const backendDir = fileURLToPath(new URL('../server/', import.meta.url));
      console.log('Starting the backend. Demo OTP will appear in this terminal.');
      backend = spawn(process.execPath, ['server.js'], { cwd: backendDir, stdio: 'inherit' });
      backend.on('error', (error) => console.error('Could not start backend:', error.message));
      backend.on('exit', (code) => {
        if (code) console.error(`Backend stopped (code ${code}). Check the error above.`);
      });
      server.httpServer?.once('close', () => { if (backend && !backend.killed) backend.kill(); });
    },
  };
}

export default defineConfig({
  plugins: [react(), localBackend()],
  server: { proxy: { '/api': 'http://127.0.0.1:5000' } },
});
