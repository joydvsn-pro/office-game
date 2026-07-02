/* =========================================================================
   OFFICE ESCAPE — game.js
   Полностью самодостаточная 2D top-down игра на Canvas.
   Никаких внешних библиотек, картинок или шрифтов — всё рисуется кодом.
   ========================================================================= */

(() => {
  'use strict';

  /* ======================= КОНСТАНТЫ И НАСТРОЙКИ ======================= */

  const TILE = 40;                 // размер одной клетки карты в "мировых" пикселях
  const COLS = 24;                 // количество клеток по горизонтали
  const ROWS = 15;                 // количество клеток по вертикали
  const WORLD_W = COLS * TILE;     // 960 — логическая ширина мира
  const WORLD_H = ROWS * TILE;     // 600 — логическая высота мира

  // Карта: 0 = пол, 1 = стена/стол/переговорка, 2 = выход (лифт)
  // Карта сгенерирована и проверена на связность (BFS) заранее.
  const MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,1,1,1,0,0,0,1,1,1,0,0,0,1,1,1,0,0,1,1,0,1],
    [1,0,0,1,1,1,0,0,0,1,1,1,0,0,0,1,1,1,0,1,1,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,1,1,1,1,1,1,0,1,1,0,1,1,1,0,0,1,1,0,0,0,1],
    [1,0,0,1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,0,1,0,0,2,1],
    [1,0,0,1,0,0,0,0,1,0,0,0,1,1,0,0,0,0,0,1,0,0,0,1],
    [1,0,0,1,1,0,0,1,1,0,0,0,1,1,1,1,1,1,1,1,0,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,0,1,1,1,0,0,0,1,1,0,0,0,0,0,0,1,1,1,0,0,0,1],
    [1,0,0,1,1,1,0,1,0,1,1,0,0,0,0,0,0,1,1,1,0,0,0,1],
    [1,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]
  ];

  const EXIT_TILE = { col: 22, row: 7 };
  const SPAWN_POS = { x: 1 * TILE + TILE / 2, y: 1 * TILE + TILE / 2 };

  const PLAYER_RADIUS = 13;
  const PLAYER_BASE_SPEED = 150;     // пикселей/сек
  const DASH_SPEED_MULT = 3.0;
  const DASH_DURATION = 0.18;        // сек
  const DASH_COOLDOWN = 2.2;         // сек

  const MAX_STRESS = 100;
  const STRESS_HIT_COOLDOWN = 0.7;   // сек неуязвимости после урона (чтобы не сгорал мгновенно)

  const PHRASES = [
    'Это всего на 5 минут',
    'А можешь срочно?',
    'Давай синканемся',
    'Нужно вчера',
    'Ты в копии!',
    'Просто маленькая правка',
    'Созвон на 15 минут',
    'Перекинь, пожалуйста, сегодня'
  ];

  const HIGHSCORE_KEY = 'officeEscapeHighScore';

  /* ======================= CANVAS И МАСШТАБИРОВАНИЕ ======================= */

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  let scale = 1;        // во сколько раз мировые координаты умножаются для отрисовки на экране
  let offsetX = 0;       // отступ по X для центрирования (letterbox)
  let offsetY = 0;       // отступ по Y для центрирования

  function resizeCanvas() {
    const wrapper = document.getElementById('game-wrapper');
    const availW = wrapper.clientWidth;
    const availH = wrapper.clientHeight;

    // Вписываем мир (960x600) в доступную область, сохраняя пропорции
    scale = Math.min(availW / WORLD_W, availH / WORLD_H);

    const drawW = WORLD_W * scale;
    const drawH = WORLD_H * scale;

    offsetX = (availW - drawW) / 2;
    offsetY = (availH - drawH) / 2;

    // Учитываем devicePixelRatio для чёткости на ретине/мобильных
    const dpr = window.devicePixelRatio || 1;
    canvas.width = availW * dpr;
    canvas.height = availH * dpr;
    canvas.style.width = availW + 'px';
    canvas.style.height = availH + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 200));

  /* ======================= СОСТОЯНИЕ ИГРЫ ======================= */

  const STATE = { START: 'start', PLAYING: 'playing', PAUSED: 'paused', VICTORY: 'victory', GAMEOVER: 'gameover' };
  let gameState = STATE.START;

  let elapsedTime = 0;
  let score = 0;
  let difficultyTimer = 0;
  let difficultyLevel = 0;

  const player = {
    x: SPAWN_POS.x,
    y: SPAWN_POS.y,
    radius: PLAYER_RADIUS,
    speed: PLAYER_BASE_SPEED,
    stress: 0,
    facing: { x: 0, y: 1 },
    dashCooldownLeft: 0,
    dashActiveLeft: 0,
    dashDirX: 0,
    dashDirY: 0,
    invulnLeft: 0,
    invisibleLeft: 0,     // Headphones — враги не видят игрока
    shieldCharges: 0,     // KPI Shield
    speedBuffLeft: 0,
    speedBuffMult: 1,
    stressBuffLeft: 0     // для отображения активного бонуса New MacBook и т.п.
  };

  let activeBuffLabel = null;
  let activeBuffTimeLeft = 0;

  let enemies = [];
  let powerups = [];
  let powerupSpawnTimer = 3; // первый бонус появится через 3 сек

  /* ======================= ВВОД: КЛАВИАТУРА ======================= */

  const keys = { up: false, down: false, left: false, right: false, dash: false };

  window.addEventListener('keydown', (e) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.up = true; break;
      case 'KeyS': case 'ArrowDown': keys.down = true; break;
      case 'KeyA': case 'ArrowLeft': keys.left = true; break;
      case 'KeyD': case 'ArrowRight': keys.right = true; break;
      case 'Space': keys.dash = true; e.preventDefault(); break;
      case 'KeyP': togglePause(); break;
      case 'KeyR': restartGame(); break;
    }
  });
  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.up = false; break;
      case 'KeyS': case 'ArrowDown': keys.down = false; break;
      case 'KeyA': case 'ArrowLeft': keys.left = false; break;
      case 'KeyD': case 'ArrowRight': keys.right = false; break;
      case 'Space': keys.dash = false; break;
    }
  });

  /* ======================= ВВОД: СЕНСОРНЫЕ КНОПКИ ======================= */

  // Универсальная привязка "удержания" кнопки к флагу в объекте keys
  function bindHoldButton(el, onDown, onUp) {
    const start = (e) => { e.preventDefault(); onDown(); el.classList.add('active-touch'); };
    const end = (e) => { e.preventDefault(); onUp(); el.classList.remove('active-touch'); };
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
    // На случай тестирования мышью на десктопе с эмуляцией тача
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', end);
    el.addEventListener('mouseleave', end);
  }

  bindHoldButton(document.getElementById('btn-up'), () => keys.up = true, () => keys.up = false);
  bindHoldButton(document.getElementById('btn-down'), () => keys.down = true, () => keys.down = false);
  bindHoldButton(document.getElementById('btn-left'), () => keys.left = true, () => keys.left = false);
  bindHoldButton(document.getElementById('btn-right'), () => keys.right = true, () => keys.right = false);
  bindHoldButton(document.getElementById('btn-dash-mobile'), () => keys.dash = true, () => keys.dash = false);

  // Дополнительно блокируем скролл/зум при касании всего игрового окна
  document.getElementById('game-wrapper').addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  /* ======================= ВИБРАЦИЯ ======================= */

  function vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch (err) { /* игнорируем на неподдерживаемых устройствах */ }
    }
  }

  /* ======================= КОЛЛИЗИИ СО СТЕНАМИ ======================= */

  function tileAt(px, py) {
    const col = Math.floor(px / TILE);
    const row = Math.floor(py / TILE);
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return 1;
    return MAP[row][col];
  }

  function isWallTile(col, row) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return true;
    return MAP[row][col] === 1;
  }

  // Проверка столкновения круга (cx,cy,r) со стенами методом проверки соседних клеток
  function resolveWallCollision(entity) {
    const r = entity.radius;
    const minCol = Math.floor((entity.x - r) / TILE);
    const maxCol = Math.floor((entity.x + r) / TILE);
    const minRow = Math.floor((entity.y - r) / TILE);
    const maxRow = Math.floor((entity.y + r) / TILE);

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (!isWallTile(col, row)) continue;
        const rectX = col * TILE, rectY = row * TILE;
        // Находим ближайшую точку прямоугольника к центру круга
        const closestX = clamp(entity.x, rectX, rectX + TILE);
        const closestY = clamp(entity.y, rectY, rectY + TILE);
        const dx = entity.x - closestX;
        const dy = entity.y - closestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < r * r) {
          const dist = Math.sqrt(distSq) || 0.0001;
          const overlap = r - dist;
          entity.x += (dx / dist) * overlap;
          entity.y += (dy / dist) * overlap;
        }
      }
    }
  }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  function circlesOverlap(ax, ay, ar, bx, by, br) {
    const dx = ax - bx, dy = ay - by;
    const distSq = dx * dx + dy * dy;
    const r = ar + br;
    return distSq < r * r;
  }

  /* ======================= ВРАГИ ======================= */

  const ENEMY_TYPES = {
    BOSS: { key: 'BOSS', speed: 55, radius: 20, stressDmg: 35, color: '#8b0000', label: 'Boss' },
    HR: { key: 'HR', speed: 95, radius: 15, stressDmg: 15, color: '#5e35b1', label: 'HR' },
    MEETING_CLOUD: { key: 'MEETING_CLOUD', speed: 60, radius: 22, stressDmg: 12, color: '#78909c', label: 'Meeting Cloud' },
    KPI_MONSTER: { key: 'KPI_MONSTER', speed: 70, radius: 16, stressDmg: 18, color: '#d84315', label: 'KPI Monster' },
    REPORT_GOBLIN: { key: 'REPORT_GOBLIN', speed: 135, radius: 11, stressDmg: 8, color: '#43a047', label: 'Report Goblin' }
  };

  function spawnEnemy(typeKey, pos) {
    const t = ENEMY_TYPES[typeKey];
    const spot = pos || randomFloorPosition();
    enemies.push({
      type: t.key,
      x: spot.x,
      y: spot.y,
      radius: t.radius,
      baseSpeed: t.speed,
      color: t.color,
      hitCooldown: 0,     // общий таймер неуязвимости конкретно от этого врага не нужен — используем player.invulnLeft
      wanderAngle: Math.random() * Math.PI * 2,
      cloudActive: true,       // для Meeting Cloud — фаза блокировки пути
      cloudTimer: Math.random() * 2,
      frozen: 0,                // Day Off — заморозка
      spawnTime: elapsedTime
    });
  }

  function randomFloorPosition() {
    let tries = 0;
    while (tries < 200) {
      const col = 1 + Math.floor(Math.random() * (COLS - 2));
      const row = 1 + Math.floor(Math.random() * (ROWS - 2));
      if (MAP[row][col] === 0) {
        const x = col * TILE + TILE / 2;
        const y = row * TILE + TILE / 2;
        // не спавним слишком близко к игроку
        const dx = x - player.x, dy = y - player.y;
        if (dx * dx + dy * dy > (TILE * 4) * (TILE * 4)) {
          return { x, y };
        }
      }
      tries++;
    }
    return { x: WORLD_W / 2, y: WORLD_H / 2 };
  }

  function initialEnemyWave() {
    enemies = [];
    spawnEnemy('HR');
    spawnEnemy('REPORT_GOBLIN');
    spawnEnemy('MEETING_CLOUD');
  }

  function updateEnemies(dt) {
    for (const e of enemies) {
      if (e.frozen > 0) {
        e.frozen -= dt;
        continue;
      }

      let speedMult = 1;

      // KPI Monster ускоряется со временем существования
      if (e.type === 'KPI_MONSTER') {
        const age = elapsedTime - e.spawnTime;
        speedMult = 1 + Math.min(age / 25, 1.8); // до +180% через ~45 сек
      }

      // Meeting Cloud периодически "блокирует" — то активно преследует, то пассивно дрейфует
      if (e.type === 'MEETING_CLOUD') {
        e.cloudTimer -= dt;
        if (e.cloudTimer <= 0) {
          e.cloudActive = !e.cloudActive;
          e.cloudTimer = e.cloudActive ? (2 + Math.random() * 2) : (1.5 + Math.random() * 1.5);
        }
        if (!e.cloudActive) {
          // Пассивная фаза — медленный дрейф по случайному направлению
          e.wanderAngle += (Math.random() - 0.5) * 0.5;
          const dx = Math.cos(e.wanderAngle) * e.baseSpeed * 0.4 * dt;
          const dy = Math.sin(e.wanderAngle) * e.baseSpeed * 0.4 * dt;
          e.x += dx; e.y += dy;
          resolveWallCollision(e);
          continue;
        }
      }

      // Если игрок невидим (Headphones) — враги временно "теряют" его и просто блуждают
      const playerHidden = player.invisibleLeft > 0;

      let targetX = player.x, targetY = player.y;
      if (playerHidden) {
        e.wanderAngle += (Math.random() - 0.5) * 0.3;
        targetX = e.x + Math.cos(e.wanderAngle) * 50;
        targetY = e.y + Math.sin(e.wanderAngle) * 50;
      }

      const dx = targetX - e.x, dy = targetY - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const spd = e.baseSpeed * speedMult * (1 + difficultyLevel * 0.06);

      e.x += (dx / dist) * spd * dt;
      e.y += (dy / dist) * spd * dt;
      resolveWallCollision(e);
    }
  }

  /* ======================= БОНУСЫ (POWER-UPS) ======================= */

  const POWERUP_TYPES = {
    COFFEE: { key: 'COFFEE', color: '#6d4c41', label: 'Coffee Boost', symbol: '☕' },
    HEADPHONES: { key: 'HEADPHONES', color: '#263238', label: 'Headphones', symbol: '🎧' },
    SHIELD: { key: 'SHIELD', color: '#29b6f6', label: 'KPI Shield', symbol: '🛡' },
    SALARY: { key: 'SALARY', color: '#2e7d32', label: 'Salary Bonus', symbol: '💰' },
    DAYOFF: { key: 'DAYOFF', color: '#ab47bc', label: 'Day Off', symbol: '🏖' },
    MACBOOK: { key: 'MACBOOK', color: '#9e9e9e', label: 'New MacBook', symbol: '💻' },
    FAKE_ROOM: { key: 'FAKE_ROOM', color: '#ff7043', label: 'Fake Meeting Room', symbol: '🚪' }
  };
  const POWERUP_KEYS = Object.keys(POWERUP_TYPES);

  function spawnRandomPowerup() {
    const key = POWERUP_KEYS[Math.floor(Math.random() * POWERUP_KEYS.length)];
    const pos = randomFloorPosition();
    powerups.push({ type: key, x: pos.x, y: pos.y, radius: 13, bobPhase: Math.random() * Math.PI * 2 });
  }

  function applyPowerup(type) {
    const t = POWERUP_TYPES[type];
    vibrate(30);
    switch (type) {
      case 'COFFEE':
        player.speedBuffMult = 1.6;
        player.speedBuffLeft = 5;
        setActiveBuff(t.label, 5);
        break;
      case 'HEADPHONES':
        player.invisibleLeft = 4;
        setActiveBuff(t.label, 4);
        break;
      case 'SHIELD':
        player.shieldCharges += 1;
        setActiveBuff(t.label, 999); // держим индикатор пока щит не израсходован
        break;
      case 'SALARY':
        player.stress = Math.max(0, player.stress - 20);
        setActiveBuff(t.label, 1.2);
        break;
      case 'DAYOFF':
        for (const e of enemies) e.frozen = 3;
        setActiveBuff(t.label, 3);
        break;
      case 'MACBOOK':
        player.speedBuffMult = 1.3;
        player.speedBuffLeft = 5;
        player.stress = Math.max(0, player.stress - 10);
        setActiveBuff(t.label, 5);
        break;
      case 'FAKE_ROOM': {
        const spot = randomFloorPosition();
        player.x = spot.x; player.y = spot.y;
        setActiveBuff(t.label, 1);
        break;
      }
    }
    score += 50;
  }

  function setActiveBuff(label, duration) {
    activeBuffLabel = label;
    activeBuffTimeLeft = duration;
  }

  function updatePowerups(dt) {
    powerupSpawnTimer -= dt;
    if (powerupSpawnTimer <= 0 && powerups.length < 4) {
      spawnRandomPowerup();
      powerupSpawnTimer = 5 + Math.random() * 4;
    }
    for (const p of powerups) p.bobPhase += dt * 3;

    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      if (circlesOverlap(player.x, player.y, player.radius, p.x, p.y, p.radius)) {
        applyPowerup(p.type);
        powerups.splice(i, 1);
      }
    }
  }

  /* ======================= ФРАЗЫ-ТОСТЫ ======================= */

  let phraseTimer = 0;
  const phraseToastEl = document.getElementById('phrase-toast');

  function showRandomPhrase() {
    const phrase = PHRASES[Math.floor(Math.random() * PHRASES.length)];
    phraseToastEl.textContent = phrase;
    phraseToastEl.classList.add('show');
    phraseTimer = 1.3;
  }

  function updatePhraseToast(dt) {
    if (phraseTimer > 0) {
      phraseTimer -= dt;
      if (phraseTimer <= 0) phraseToastEl.classList.remove('show');
    }
  }

  /* ======================= ИГРОК: ДВИЖЕНИЕ И DASH ======================= */

  function updatePlayer(dt) {
    // Направление движения из ввода
    let dx = 0, dy = 0;
    if (keys.up) dy -= 1;
    if (keys.down) dy += 1;
    if (keys.left) dx -= 1;
    if (keys.right) dx += 1;

    const moving = dx !== 0 || dy !== 0;
    if (moving) {
      const len = Math.sqrt(dx * dx + dy * dy);
      dx /= len; dy /= len;
      player.facing.x = dx;
      player.facing.y = dy;
    }

    // Таймеры баффов игрока
    if (player.speedBuffLeft > 0) {
      player.speedBuffLeft -= dt;
      if (player.speedBuffLeft <= 0) player.speedBuffMult = 1;
    }
    if (player.invisibleLeft > 0) player.invisibleLeft -= dt;
    if (player.invulnLeft > 0) player.invulnLeft -= dt;

    if (activeBuffTimeLeft > 0 && activeBuffTimeLeft < 999) {
      activeBuffTimeLeft -= dt;
      if (activeBuffTimeLeft <= 0) { activeBuffLabel = null; }
    }

    // Dash
    if (player.dashCooldownLeft > 0) player.dashCooldownLeft -= dt;

    if (keys.dash && player.dashCooldownLeft <= 0 && player.dashActiveLeft <= 0) {
      player.dashActiveLeft = DASH_DURATION;
      player.dashCooldownLeft = DASH_COOLDOWN;
      player.dashDirX = moving ? dx : player.facing.x;
      player.dashDirY = moving ? dy : player.facing.y;
      vibrate(15);
    }

    let speed = player.speed * player.speedBuffMult;
    let moveX = 0, moveY = 0;

    if (player.dashActiveLeft > 0) {
      player.dashActiveLeft -= dt;
      speed = player.speed * DASH_SPEED_MULT;
      moveX = player.dashDirX * speed * dt;
      moveY = player.dashDirY * speed * dt;
    } else if (moving) {
      moveX = dx * speed * dt;
      moveY = dy * speed * dt;
    }

    player.x += moveX;
    player.y += moveY;
    resolveWallCollision(player);

    // Границы мира (на всякий случай)
    player.x = clamp(player.x, player.radius, WORLD_W - player.radius);
    player.y = clamp(player.y, player.radius, WORLD_H - player.radius);
  }

  function handleEnemyCollisions(dt) {
    if (player.invulnLeft > 0) return;

    for (const e of enemies) {
      // Пассивная фаза Meeting Cloud не наносит урона
      if (e.type === 'MEETING_CLOUD' && !e.cloudActive) continue;
      if (e.frozen > 0) continue;

      if (circlesOverlap(player.x, player.y, player.radius, e.x, e.y, e.radius)) {
        const t = ENEMY_TYPES[e.type];

        if (player.shieldCharges > 0) {
          player.shieldCharges -= 1;
          if (player.shieldCharges <= 0 && activeBuffLabel === 'KPI Shield') {
            activeBuffLabel = null;
          }
        } else {
          player.stress = clamp(player.stress + t.stressDmg, 0, MAX_STRESS);
          vibrate([40, 30, 40]);
          showRandomPhrase();
        }

        player.invulnLeft = STRESS_HIT_COOLDOWN;
        break;
      }
    }
  }

  /* ======================= СЛОЖНОСТЬ СО ВРЕМЕНЕМ ======================= */

  function updateDifficulty(dt) {
    difficultyTimer += dt;
    if (difficultyTimer >= 18) {
      difficultyTimer = 0;
      difficultyLevel += 1;

      // Каждые 18 сек добавляем нового врага (с ограничением) — тип по кругу
      const pool = ['KPI_MONSTER', 'REPORT_GOBLIN', 'HR', 'BOSS', 'MEETING_CLOUD'];
      if (enemies.length < 10) {
        const type = pool[difficultyLevel % pool.length];
        spawnEnemy(type);
      }
    }
  }

  /* ======================= ПРОВЕРКА ПОБЕДЫ/ПОРАЖЕНИЯ ======================= */

  function checkWinLose() {
    if (player.stress >= MAX_STRESS) {
      endGame(false);
      return;
    }
    const tile = tileAt(player.x, player.y);
    if (tile === 2) {
      endGame(true);
    }
  }

  function endGame(won) {
    if (gameState !== STATE.PLAYING) return;
    const finalScore = Math.round(score + elapsedTime * 10);
    const best = Number(localStorage.getItem(HIGHSCORE_KEY) || 0);
    if (finalScore > best) {
      localStorage.setItem(HIGHSCORE_KEY, String(finalScore));
    }
    updateRecordDisplay();

    if (won) {
      gameState = STATE.VICTORY;
      vibrate([60, 40, 60, 40, 120]);
      document.getElementById('victory-stats').textContent =
        `Время: ${Math.round(elapsedTime)}с · Счёт: ${finalScore}`;
      showScreen('screen-victory');
    } else {
      gameState = STATE.GAMEOVER;
      vibrate(250);
      document.getElementById('gameover-stats').textContent =
        `Время: ${Math.round(elapsedTime)}с · Счёт: ${finalScore}`;
      showScreen('screen-gameover');
    }
  }

  /* ======================= ЭКРАНЫ (UI) ======================= */

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(el => el.classList.add('hidden'));
    document.getElementById(id).classList.remove('hidden');
  }

  function hideAllScreens() {
    document.querySelectorAll('.screen').forEach(el => el.classList.add('hidden'));
  }

  function updateRecordDisplay() {
    const best = Number(localStorage.getItem(HIGHSCORE_KEY) || 0);
    document.getElementById('record-value').textContent = best;
    document.getElementById('start-record-value').textContent = best;
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      gameState = STATE.PAUSED;
      showScreen('screen-pause');
    } else if (gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      hideAllScreens();
    }
  }

  function restartGame() {
    // Сброс состояния игрока
    player.x = SPAWN_POS.x;
    player.y = SPAWN_POS.y;
    player.stress = 0;
    player.dashCooldownLeft = 0;
    player.dashActiveLeft = 0;
    player.invulnLeft = 1.0;
    player.invisibleLeft = 0;
    player.shieldCharges = 0;
    player.speedBuffLeft = 0;
    player.speedBuffMult = 1;

    elapsedTime = 0;
    score = 0;
    difficultyTimer = 0;
    difficultyLevel = 0;
    powerups = [];
    powerupSpawnTimer = 3;
    activeBuffLabel = null;
    activeBuffTimeLeft = 0;

    initialEnemyWave();

    gameState = STATE.PLAYING;
    hideAllScreens();
  }

  document.getElementById('btn-start').addEventListener('click', () => restartGame());
  document.getElementById('btn-resume').addEventListener('click', () => togglePause());
  document.getElementById('btn-restart-from-pause').addEventListener('click', () => restartGame());
  document.getElementById('btn-restart-victory').addEventListener('click', () => restartGame());
  document.getElementById('btn-restart-gameover').addEventListener('click', () => restartGame());

  updateRecordDisplay();

  /* ======================= ОТРИСОВКА ======================= */

  function worldToScreen(x, y) {
    return { x: offsetX + x * scale, y: offsetY + y * scale };
  }

  function draw() {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Letterbox фон
    ctx.fillStyle = '#0d0f13';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    drawFloorAndWalls();
    drawExit();
    drawPowerups();
    drawEnemies();
    drawPlayer();

    ctx.restore();
  }

  function drawFloorAndWalls() {
    // Пол
    ctx.fillStyle = '#e4dfce';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Лёгкий узор паркета (просто полосы для атмосферы)
    ctx.strokeStyle = 'rgba(0,0,0,0.03)';
    ctx.lineWidth = 1;
    for (let x = 0; x < WORLD_W; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }

    // Стены/столы/переговорки
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (MAP[row][col] !== 1) continue;
        const x = col * TILE, y = row * TILE;

        const isBorder = row === 0 || row === ROWS - 1 || col === 0 || col === COLS - 1;
        if (isBorder) {
          ctx.fillStyle = '#37474f';
          ctx.fillRect(x, y, TILE, TILE);
          ctx.strokeStyle = '#263238';
          ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        } else {
          // "Стол/переговорка" — деревянный тон с рамкой
          ctx.fillStyle = '#a1887f';
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.strokeStyle = '#6d4c41';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
        }
      }
    }
  }

  function drawExit() {
    const x = EXIT_TILE.col * TILE, y = EXIT_TILE.row * TILE;
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 4);
    ctx.fillStyle = `rgba(76, 175, 80, ${0.7 + 0.3 * pulse})`;
    ctx.fillRect(x, y, TILE, TILE);
    ctx.strokeStyle = '#2e7d32';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🚪', x + TILE / 2, y + TILE / 2 + 1);
  }

  function drawPlayer() {
    ctx.save();
    if (player.invisibleLeft > 0) ctx.globalAlpha = 0.45;
    if (player.invulnLeft > 0 && Math.floor(elapsedTime * 12) % 2 === 0) ctx.globalAlpha *= 0.5;

    // Тело
    ctx.fillStyle = '#1565c0';
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fill();

    // "Галстук"-акцент направления взгляда
    ctx.fillStyle = '#ffca28';
    const fx = player.x + player.facing.x * player.radius * 0.6;
    const fy = player.y + player.facing.y * player.radius * 0.6;
    ctx.beginPath();
    ctx.arc(fx, fy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Щит визуально
    if (player.shieldCharges > 0) {
      ctx.strokeStyle = '#29b6f6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawEnemies() {
    for (const e of enemies) {
      ctx.save();
      if (e.type === 'MEETING_CLOUD' && !e.cloudActive) ctx.globalAlpha = 0.35;
      if (e.frozen > 0) ctx.globalAlpha *= 0.5;

      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Иконка типа врага
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(e.radius * 0.95)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const icon = e.type === 'BOSS' ? '👔' : e.type === 'HR' ? '📋' : e.type === 'MEETING_CLOUD' ? '☁' : e.type === 'KPI_MONSTER' ? '📈' : '🗒';
      ctx.fillText(icon, e.x, e.y + 1);

      if (e.frozen > 0) {
        ctx.fillStyle = '#81d4fa';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('❄', e.x + e.radius * 0.7, e.y - e.radius * 0.7);
      }

      ctx.restore();
    }
  }

  function drawPowerups() {
    for (const p of powerups) {
      const t = POWERUP_TYPES[p.type];
      const bob = Math.sin(p.bobPhase) * 3;
      ctx.save();
      ctx.translate(p.x, p.y + bob);

      ctx.fillStyle = t.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.symbol, 0, 1);

      ctx.restore();
    }
  }

  /* ======================= HUD (DOM) ======================= */

  const stressFillEl = document.getElementById('stress-bar-fill');
  const timerValueEl = document.getElementById('timer-value');
  const scoreValueEl = document.getElementById('score-value');
  const buffValueEl = document.getElementById('buff-value');
  const dashValueEl = document.getElementById('dash-value');
  const dashMobileBtn = document.getElementById('btn-dash-mobile');

  function updateHUD() {
    stressFillEl.style.width = player.stress + '%';
    timerValueEl.textContent = Math.round(elapsedTime);
    scoreValueEl.textContent = Math.round(score + elapsedTime * 10);
    buffValueEl.textContent = activeBuffLabel || '—';

    if (player.dashCooldownLeft > 0) {
      dashValueEl.textContent = player.dashCooldownLeft.toFixed(1) + 'с';
      dashValueEl.className = 'cooling';
      dashMobileBtn.classList.add('on-cooldown');
    } else {
      dashValueEl.textContent = 'готов';
      dashValueEl.className = 'ready';
      dashMobileBtn.classList.remove('on-cooldown');
    }
  }

  /* ======================= ГЛАВНЫЙ ЦИКЛ ======================= */

  let lastTime = performance.now();

  function loop(now) {
    let dt = (now - lastTime) / 1000;
    lastTime = now;
    dt = Math.min(dt, 0.05); // защита от больших скачков (например, смена вкладки)

    if (gameState === STATE.PLAYING) {
      elapsedTime += dt;
      updatePlayer(dt);
      updateEnemies(dt);
      handleEnemyCollisions(dt);
      updatePowerups(dt);
      updateDifficulty(dt);
      updatePhraseToast(dt);
      checkWinLose();
      updateHUD();
    }

    draw();
    requestAnimationFrame(loop);
  }

  /* ======================= ИНИЦИАЛИЗАЦИЯ ======================= */

  resizeCanvas();
  initialEnemyWave();
  showScreen('screen-start');
  requestAnimationFrame(loop);

})();
