const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const uidToSocket = new Map();
const socketToUid = new Map();
const callTimers = new Map();

app.get('/', (req, res) => res.send('WiFiCall signaling server'));

app.post('/pstn-call', async (req, res) => {
  const { fromUid, toNumber } = req.body;
  console.log('PSTN call request:', fromUid, toNumber);
  if (!toNumber) return res.status(400).json({ ok: false, message: 'Missing number' });
  if (toNumber.startsWith('+977') || toNumber.startsWith('+91') || toNumber.startsWith('+39')) {
    console.log('PSTN simulated dial OK for', toNumber);
    return res.json({ ok: true, message: 'Simulated PSTN dial initiated' });
  } else {
    return res.status(400).json({ ok:false, message: 'PSTN calls restricted to +977, +91, +39 only' });
  }
});

io.on('connection', socket => {
  console.log('socket connected', socket.id);

  socket.on('join', ({ uid }) => {
    console.log('join', uid);
    uidToSocket.set(uid, socket.id);
    socketToUid.set(socket.id, uid);
  });

  socket.on('call-offer', ({ to, offer }) => {
    const targetSocket = uidToSocket.get(to);
    if (targetSocket) {
      io.to(targetSocket).emit('call-offer', { from: socketToUid.get(socket.id), offer });
      console.log('offer forwarded to', to);
    } else {
      io.to(socket.id).emit('call-error', { message: 'User offline' });
    }
  });

  socket.on('call-answer', ({ to, answer }) => {
    const targetSocket = uidToSocket.get(to);
    if (targetSocket) {
      io.to(targetSocket).emit('call-answer', { from: socketToUid.get(socket.id), answer });
    }
  });

  socket.on('ice-candidate', ({ to, candidate }) => {
    const targetSocket = uidToSocket.get(to);
    if (targetSocket) {
      io.to(targetSocket).emit('ice-candidate', { from: socketToUid.get(socket.id), candidate });
    }
  });

  socket.on('admin-kick', ({ targetUid }) => {
    const targetSocket = uidToSocket.get(targetUid);
    if (targetSocket) {
      io.to(targetSocket).emit('kicked', { reason: 'Admin removed you' });
    }
  });

  socket.on('admin-set-limit', ({ targetUid, minutes }) => {
    callTimers.set(targetUid, { minutes, active: false });
    const targetSocket = uidToSocket.get(targetUid);
    if (targetSocket) io.to(targetSocket).emit('limit-set', { minutes });
  });

  socket.on('end-call', ({ to }) => {
    const targetSocket = uidToSocket.get(to);
    if (targetSocket) {
      io.to(targetSocket).emit('end-call');
    }
  });

  socket.on('disconnect', () => {
    const uid = socketToUid.get(socket.id);
    if (uid) {
      uidToSocket.delete(uid);
      socketToUid.delete(socket.id);
      console.log('disconnected', uid);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Signaling server running on port', PORT));
