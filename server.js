'use strict';
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const path = require('path');

const port = Number(process.env.PORT || 8765);
const token = crypto.randomBytes(18).toString('hex');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const bridge = spawn(path.join(__dirname, '.midi-bridge'), [], { stdio: ['pipe', 'pipe', 'inherit'] });
let ready = false;
bridge.stdout.on('data', data => { if (data.toString().includes('READY')) { ready = true; console.log('MIDI bridge ready.'); } });
bridge.on('exit', code => { console.error(`MIDI bridge exited (${code}); stopping server.`); process.exit(1); });
bridge.on('error', err => { console.error(err.message); process.exit(1); });
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/') { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(page);
});
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://localhost');
  const key = req.headers['sec-websocket-key'];
  if (!ready || url.pathname !== '/control' || url.searchParams.get('token') !== token || req.headers.upgrade?.toLowerCase() !== 'websocket' || !key) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let buffer = Buffer.alloc(0);
  const active = new Set();
  function sendMidi(status, note, velocity) { if (ready && bridge.stdin.writable) bridge.stdin.write(`${status} ${note} ${velocity}\n`); }
  function release() { for (const note of active) sendMidi(128, note, 0); active.clear(); }
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 4096) return socket.destroy();
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 15, length = buffer[1] & 127;
      if (!(buffer[0] & 128) || !(buffer[1] & 128) || length >= 126) return socket.destroy();
      if (buffer.length < length + 6) return;
      const mask = buffer.subarray(2, 6), payload = Buffer.from(buffer.subarray(6, 6 + length));
      buffer = buffer.subarray(6 + length);
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      if (opcode === 8) return socket.end();
      if (opcode !== 1) return socket.destroy();
      let msg; try { msg = JSON.parse(payload.toString('utf8')); } catch { continue; }
      if (!Number.isInteger(msg.note) || msg.note < 0 || msg.note > 127) continue;
      if (msg.type === 'on' && !active.has(msg.note)) { const velocity = Number.isInteger(msg.velocity) && msg.velocity >= 1 && msg.velocity <= 127 ? msg.velocity : 100; active.add(msg.note); sendMidi(144, msg.note, velocity); }
      if (msg.type === 'off' && active.delete(msg.note)) sendMidi(128, msg.note, 0);
    }
  });
  socket.on('error', () => {});
  socket.on('close', release);
});
server.listen(port, '0.0.0.0', async () => {
  console.log('\nScan a QR code or open its address on your phone (keep both private):');
  for (const addresses of Object.values(os.networkInterfaces())) for (const a of addresses) {
    if (a.family !== 'IPv4' || a.internal) continue;
    const url = `http://${a.address}:${port}/#${token}`;
    console.log(`\n  ${url}`);
    await new Promise(resolve => {
      const qr = spawn('swift', [path.join(__dirname, 'qr-code.swift')], { stdio: ['pipe', 'inherit', 'inherit'] });
      qr.on('error', () => { console.error('Could not generate QR code; use the URL above.'); resolve(); });
      qr.on('close', code => { if (code) console.error('Could not generate QR code; use the URL above.'); resolve(); });
      qr.stdin.on('error', () => {});
      qr.stdin.end(url + '\n');
    });
  }
  console.log('Phone and Mac must be on the same network. Press Ctrl+C to stop.');
});
process.on('SIGINT', () => { bridge.kill(); process.exit(0); });
process.on('SIGTERM', () => { bridge.kill(); process.exit(0); });
