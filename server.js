'use strict';

const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const http = require('node:http');
const { networkInterfaces } = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { WebSocketServer } = require('ws');

const port = Number(process.env.PORT || 8765);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT must be an integer between 1 and 65535.');
  process.exit(1);
}

const token = randomBytes(18).toString('hex');
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/controller.js', ['controller.js', 'text/javascript']],
  ['/drums.js', ['drums.js', 'text/javascript']],
  ['/sequencer.mjs', ['sequencer.mjs', 'text/javascript']]
].map(([route, [file, contentType]]) => [
  route, { contentType, body: readFileSync(path.join(__dirname, file)) }
]));
const bridge = spawn(path.join(__dirname, '.midi-bridge'), [], { stdio: ['pipe', 'pipe', 'inherit'] });
const controllers = new WebSocketServer({ noServer: true, maxPayload: 125 });
const noteOwners = new Map();
const connections = new Map();
let stopping = false;

const server = http.createServer((req, res) => {
  const asset = assets.get(req.url);
  if (req.method !== 'GET' || !asset) {
    res.writeHead(404);
    return res.end();
  }

  res.writeHead(200, {
    'Content-Type': `${asset.contentType}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(asset.body);
});

server.on('upgrade', (req, socket, head) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    socket.destroy();
    return;
  }

  if (stopping || url.pathname !== '/control' || url.searchParams.get('token') !== token) {
    socket.destroy();
    return;
  }

  controllers.handleUpgrade(req, socket, head, client => {
    controllers.emit('connection', client);
  });
});

function sendBridge(line) {
  if (bridge.stdin.writable) {
    bridge.stdin.write(`${line}\n`);
  }
}

function sendMidi(status, note, velocity) {
  sendBridge(`${status} ${note} ${velocity}`);
}

function cancelLearn(connection) {
  if (!connection.learning) return;
  connection.learning = false;
  if (![...connections.values()].some(item => item.learning)) sendBridge('UNLEARN');
}

function releaseNote(notes, note) {
  if (!notes.delete(note)) return;

  const remaining = noteOwners.get(note) - 1;
  if (remaining === 0) {
    noteOwners.delete(note);
    sendMidi(128, note, 0);
  } else {
    noteOwners.set(note, remaining);
  }
}

controllers.on('connection', client => {
  const notes = new Set();
  const connection = { awaitingPong: false, learning: false, notes };
  connections.set(client, connection);

  client.on('pong', () => {
    connection.awaitingPong = false;
  });
  client.on('message', (payload, isBinary) => {
    if (stopping || isBinary) return;

    let message;
    try {
      message = JSON.parse(payload.toString());
    } catch {
      return;
    }

    const { type, note, velocity } = message ?? {};
    if (type === 'learn') {
      connection.learning = true;
      sendBridge('LEARN');
      return;
    }
    if (type === 'cancel-learn' || type === 'panic') {
      cancelLearn(connection);
      if (type === 'panic') {
        for (const heldNote of notes) releaseNote(notes, heldNote);
      }
      return;
    }
    if (!Number.isInteger(note) || note < 0 || note > 127) return;

    if (type === 'on' && !notes.has(note)) {
      const count = noteOwners.get(note) ?? 0;
      notes.add(note);
      noteOwners.set(note, count + 1);
      if (count === 0) {
        const validVelocity = Number.isInteger(velocity) && velocity >= 1 && velocity <= 127;
        sendMidi(144, note, validVelocity ? velocity : 100);
      }
    }

    if (type === 'off') releaseNote(notes, note);
  });
  client.on('error', () => client.terminate());
  client.on('close', () => {
    connections.delete(client);
    if (!stopping) cancelLearn(connection);
    for (const note of notes) releaseNote(notes, note);
  });
});

// A sleeping phone can disappear from Wi-Fi without sending a close frame.
const heartbeat = setInterval(() => {
  for (const [client, connection] of connections) {
    if (connection.awaitingPong) {
      client.terminate();
    } else {
      connection.awaitingPong = true;
      client.ping();
    }
  }
}, 15000);
heartbeat.unref();

async function printPairingLinks() {
  console.log(`\nOn this Mac, open http://localhost:${port}/#${token}`);
  console.log('\nFor a phone on the same Wi-Fi, scan a QR code or open its address:');

  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses) {
      if (stopping) return;
      if (address.family !== 'IPv4' || address.internal) continue;

      const url = `http://${address.address}:${port}/#${token}`;
      console.log(`\n  ${url}`);
      await new Promise(resolve => {
        const qr = spawn('swift', [path.join(__dirname, 'qr-code.swift')], { stdio: ['pipe', 'inherit', 'inherit'] });
        qr.stdin.on('error', () => {});
        qr.on('close', code => {
          if (code !== 0) console.error('Could not generate QR code. Use the URL above.');
          resolve();
        });
        qr.on('error', () => {});
        qr.stdin.end(url + '\n');
      });
    }
  }

  console.log('Keep the links and QR codes private. Press Ctrl+C to stop.');
}

function stop(error) {
  if (stopping) return;

  stopping = true;
  if (error) {
    console.error(error);
    process.exitCode = 1;
  }

  clearInterval(heartbeat);
  for (const [client, { notes }] of connections) {
    for (const note of notes) releaseNote(notes, note);
    client.terminate();
  }
  controllers.close();
  server.close();
  bridge.stdin.end();
}

let ready = false;
readline.createInterface({ input: bridge.stdout }).on('line', line => {
  if (stopping) return;
  if (!ready && line === 'READY') {
    ready = true;
    console.log('MIDI bridge ready.');
    server.listen(port, '0.0.0.0', printPairingLinks);
    return;
  }

  const match = /^LEARNED (\d{1,3})$/.exec(line);
  const note = match ? Number(match[1]) : null;
  const response = note !== null && note <= 127
    ? { type: 'learned', note }
    : line === 'LEARN_UNAVAILABLE' ? { type: 'learn-unavailable' } : null;
  if (!response) return;

  for (const [client, connection] of connections) {
    if (!connection.learning) continue;
    connection.learning = false;
    if (client.readyState === client.OPEN) client.send(JSON.stringify(response));
  }
});

server.on('error', error => stop(error.message));
bridge.on('error', error => stop(error.message));
bridge.stdin.on('error', error => stop(error.message));
bridge.on('exit', (code, signal) => stop(`MIDI bridge exited (${signal ?? code}).`));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
