const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

// ─────────────────────────────────────────────
//  SUDOKU GENERATOR
// ─────────────────────────────────────────────
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function isValid(board, row, col, num) {
  for (let i = 0; i < 9; i++) {
    if (board[row][i] === num || board[i][col] === num) return false;
  }
  const r = Math.floor(row / 3) * 3;
  const c = Math.floor(col / 3) * 3;
  for (let i = r; i < r + 3; i++)
    for (let j = c; j < c + 3; j++)
      if (board[i][j] === num) return false;
  return true;
}

function fillBoard(board) {
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 9; col++) {
      if (board[row][col] === 0) {
        for (const num of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
          if (isValid(board, row, col, num)) {
            board[row][col] = num;
            if (fillBoard(board)) return true;
            board[row][col] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

function generatePuzzle(difficulty = 'medium') {
  const solution = Array.from({ length: 9 }, () => Array(9).fill(0));
  fillBoard(solution);
  const puzzle = solution.map(r => [...r]);
  const toRemove = { easy: 35, medium: 45, hard: 52, expert: 58 }[difficulty] ?? 45;
  const cells = shuffle(Array.from({ length: 81 }, (_, i) => i));
  for (let i = 0; i < toRemove; i++) {
    const r = Math.floor(cells[i] / 9);
    const c = cells[i] % 9;
    puzzle[r][c] = 0;
  }
  return { puzzle, solution };
}

// ─────────────────────────────────────────────
//  ROOM MANAGEMENT
// ─────────────────────────────────────────────
const rooms = new Map();

function makeCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function broadcastRoom(code) {
  const room = rooms.get(code);
  if (!room) return;
  io.to(code).emit('room:update', {
    code: room.code,
    host: room.host,
    players: room.players,
    gameMode: room.gameMode,
    difficulty: room.difficulty,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    status: room.status,
  });
}

// ─────────────────────────────────────────────
//  SOCKET EVENTS
// ─────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('player connected:', socket.id);

  // ── Create a new lobby ──────────────────────
  socket.on('room:create', ({ name, gameMode, difficulty, maxPlayers, isPrivate }) => {
    const code = makeCode();
    rooms.set(code, {
      code,
      host: socket.id,
      players: [{ id: socket.id, name, score: 0, combo: 0 }],
      gameMode: gameMode || 'normal',
      difficulty: difficulty || 'medium',
      maxPlayers: maxPlayers || 4,
      isPrivate: !!isPrivate,
      status: 'waiting',
      puzzle: null,
      solution: null,
    });
    socket.join(code);
    socket.data.code = code;
    socket.data.name = name;
    socket.emit('room:created', { code });
    broadcastRoom(code);
  });

  // ── Join an existing lobby ──────────────────
  socket.on('room:join', ({ code, name }) => {
    const room = rooms.get(code);
    if (!room)
      return socket.emit('room:error', 'Room not found. Check the code and try again.');
    if (room.status !== 'waiting')
      return socket.emit('room:error', 'This game has already started.');
    if (room.players.length >= room.maxPlayers)
      return socket.emit('room:error', 'This lobby is full.');

    room.players.push({ id: socket.id, name, score: 0, combo: 0 });
    socket.join(code);
    socket.data.code = code;
    socket.data.name = name;
    socket.emit('room:joined', { code });
    broadcastRoom(code);
  });

  // ── Host starts the game ────────────────────
  socket.on('game:start', () => {
    const { code } = socket.data;
    const room = rooms.get(code);
    if (!room || room.host !== socket.id) return;

    const { puzzle, solution } = generatePuzzle(room.difficulty);
    room.puzzle = puzzle;
    room.solution = solution;
    room.status = 'playing';
    room.totalEmptyCells = puzzle.flat().filter(v => v === 0).length;
    room.players.forEach(p => { p.score = 0; p.combo = 0; p.correctMoves = 0; });

    io.to(code).emit('game:started', {
      puzzle,
      gameMode: room.gameMode,
    });
    broadcastRoom(code);
  });

  // ── Player makes a move ─────────────────────
  socket.on('game:move', ({ row, col, value }) => {
    const { code } = socket.data;
    const room = rooms.get(code);
    if (!room || room.status !== 'playing') return;

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    const correct = room.solution[row][col] === value;

    if (correct) {
      player.combo += 1;
      player.correctMoves = (player.correctMoves || 0) + 1;
      const pts = 100 * Math.max(1, Math.floor(player.combo / 2));
      player.score += pts;

      io.to(code).emit('game:move-result', {
        playerId: socket.id,
        name: player.name,
        row, col, value,
        correct: true,
        points: pts,
        combo: player.combo,
        players: room.players.map(p => ({
          id: p.id, name: p.name, score: p.score, combo: p.combo,
        })),
      });

      // Check if this player finished the puzzle
      if (player.correctMoves >= room.totalEmptyCells && room.status === 'playing') {
        room.status = 'finished';
        // Bonus points for finishing first
        player.score += 500;
        io.to(code).emit('game:finished', {
          winner: { id: player.id, name: player.name, score: player.score },
          players: room.players.map(p => ({
            id: p.id, name: p.name, score: p.score, combo: p.combo,
          })),
        });
      }
    } else {
      // Wrong — reset combo, deduct points
      player.combo = 0;
      player.score = Math.max(0, player.score - 200);

      // Only tell the player who got it wrong (don't reveal to others)
      socket.emit('game:move-result', {
        playerId: socket.id,
        name: player.name,
        row, col,
        value,         // send back so client can display it in red
        correct: false,
        points: -200,
        combo: 0,
        players: room.players.map(p => ({
          id: p.id, name: p.name, score: p.score, combo: p.combo,
        })),
      });
    }
  });

  // ── List public rooms ───────────────────────
  socket.on('rooms:list', () => {
    const list = [];
    for (const room of rooms.values()) {
      if (!room.isPrivate && room.status === 'waiting') {
        list.push({
          code: room.code,
          host: room.players[0]?.name || 'unknown',
          gameMode: room.gameMode,
          difficulty: room.difficulty,
          players: room.players.length,
          maxPlayers: room.maxPlayers,
        });
      }
    }
    socket.emit('rooms:list', list);
  });

  // ── Player disconnects ──────────────────────
  socket.on('disconnect', () => {
    const { code } = socket.data;
    if (!code) return;
    const room = rooms.get(code);
    if (!room) return;

    room.players = room.players.filter(p => p.id !== socket.id);
    if (room.players.length === 0) {
      rooms.delete(code);
      console.log(`Room ${code} closed (empty)`);
    } else {
      if (room.host === socket.id) room.host = room.players[0].id;
      broadcastRoom(code);
    }
  });
});

// ─────────────────────────────────────────────
//  START SERVER
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🎮 SudokuArena server running on port ${PORT}`);
});