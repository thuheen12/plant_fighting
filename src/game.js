const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const energyFill = document.getElementById("energy-fill");
const cooldownsContainer = document.getElementById("cooldowns");

const state = {
  width: window.innerWidth,
  height: window.innerHeight,
  time: 0,
  delta: 0,
  lastFrame: performance.now(),
  timeScale: 1,
  shake: { x: 0, y: 0, intensity: 0 },
  rhythmInterval: null,
};

canvas.width = state.width;
canvas.height = state.height;

const keys = new Set();
const mouse = { down: false };

const blockKeys = [" ", "arrowup", "arrowdown", "arrowleft", "arrowright"];

window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if (blockKeys.includes(key)) {
    e.preventDefault();
  }
  keys.add(key);
});

window.addEventListener("keyup", (e) => {
  keys.delete(e.key.toLowerCase());
});

window.addEventListener("mousedown", () => (mouse.down = true));
window.addEventListener("mouseup", () => (mouse.down = false));
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("blur", () => {
  keys.clear();
  mouse.down = false;
});

window.addEventListener("resize", () => {
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = state.width;
  canvas.height = state.height;
});

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
const masterGain = audioCtx.createGain();
masterGain.gain.value = 0.045;
masterGain.connect(audioCtx.destination);

const playTone = (freq, duration = 0.1, type = "sawtooth", gainValue = 1) => {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(gainValue, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(masterGain);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
};

let bgmStarted = false;
const startBackgroundPulse = () => {
  if (bgmStarted) return;
  bgmStarted = true;

  const padOsc = audioCtx.createOscillator();
  padOsc.type = "sawtooth";
  padOsc.frequency.value = 90;
  const padGain = audioCtx.createGain();
  padGain.gain.value = 0.02;
  padOsc.connect(padGain).connect(masterGain);
  padOsc.start();

  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  lfo.frequency.value = 0.25;
  lfoGain.gain.value = 20;
  lfo.connect(lfoGain).connect(padOsc.frequency);
  lfo.start();

  state.rhythmInterval = setInterval(() => {
    playTone(randomRange(40, 70), 0.25, "triangle", 0.6);
    playTone(randomRange(400, 600), 0.05, "square", 0.2);
  }, 900);
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const randomRange = (min, max) => Math.random() * (max - min) + min;
const distanceToSegment = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lengthSq;
  t = clamp(t, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
};

const player = {
  x: state.width / 2,
  y: state.height - 120,
  speed: 460,
  size: 22,
  fireRate: 0.08,
  fireTimer: 0,
  energy: 100,
  maxEnergy: 100,
  energyRegen: 22,
  color: "#2de2ff",
  shield: null,
};

const projectiles = [];
const enemies = [];
const particles = [];
const lasers = [];

const cameraEffects = {
  shake(intensity = 12, duration = 0.3) {
    state.shake.intensity = intensity;
    setTimeout(() => (state.shake.intensity = 0), duration * 1000);
  },
  distort(duration = 260) {
    canvas.classList.add("distort");
    setTimeout(() => canvas.classList.remove("distort"), duration);
  },
  slowMo(duration = 350, scale = 0.45) {
    state.timeScale = scale;
    setTimeout(() => (state.timeScale = 1), duration);
  },
};

const spawnParticles = (x, y, color, count = 12, speed = 180) => {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * randomRange(speed * 0.5, speed),
      vy: Math.sin(angle) * randomRange(speed * 0.5, speed),
      life: randomRange(0.3, 0.8),
      color,
      size: randomRange(2, 4),
    });
  }
};

const skillBlueprints = [
  {
    id: "kame",
    name: "Kamehameha",
    displayKey: "Q",
    cooldown: 10,
    cost: 60,
    trigger: () => keys.has("q"),
    execute() {
      lasers.push({
        type: "beam",
        width: 70,
        life: 0.9,
      });
      spawnParticles(player.x, player.y, "#1ec5ff", 70, 400);
      playTone(190, 0.6, "triangle");
      cameraEffects.shake(32, 0.7);
      cameraEffects.distort(420);
      cameraEffects.slowMo(420, 0.55);
      wipeEnemies(0.5);
    },
  },
  {
    id: "barrage",
    name: "Liên hoàn đạn",
    displayKey: "W",
    cooldown: 7,
    cost: 40,
    trigger: () => keys.has("w") && keys.has("shift"),
    execute() {
      for (let i = 0; i < 1000; i++) {
        const angle = randomRange(-Math.PI * 0.25, -Math.PI * 0.75);
        projectiles.push({
          x: player.x + randomRange(-14, 14),
          y: player.y,
          vx: Math.cos(angle) * randomRange(600, 950),
          vy: Math.sin(angle) * randomRange(600, 950),
          size: 3,
          color: "#ff1178",
          damage: 3,
        });
      }
      spawnParticles(player.x, player.y, "#ff1178", 90, 420);
      playTone(640, 0.2, "square");
      cameraEffects.shake(26, 0.6);
      cameraEffects.distort(320);
    },
  },
  {
    id: "nuke",
    name: "Bom hủy diệt",
    displayKey: "E",
    cooldown: 12,
    cost: 70,
    trigger: () => keys.has("e"),
    execute() {
      spawnParticles(state.width / 2, state.height / 2, "#ffed42", 240, 650);
      wipeEnemies(1);
      playTone(85, 0.8, "sine");
      cameraEffects.shake(42, 0.95);
      cameraEffects.distort(520);
      cameraEffects.slowMo(620, 0.35);
    },
  },
  {
    id: "laser",
    name: "Laser phân tách",
    displayKey: "R",
    cooldown: 8,
    cost: 50,
    trigger: () => keys.has("r") && !keys.has("shift"),
    execute() {
      lasers.push({
        type: "split",
        life: 1.3,
        timer: 0,
        stage: "split",
        segments: [
          { offset: -90, angle: -Math.PI / 2 - 0.4, length: 0 },
          { offset: 0, angle: -Math.PI / 2, length: 0 },
          { offset: 90, angle: -Math.PI / 2 + 0.4, length: 0 },
        ],
      });
      spawnParticles(player.x, player.y, "#fff", 60, 360);
      playTone(420, 0.35, "sawtooth");
      cameraEffects.shake(28, 0.6);
      cameraEffects.distort(360);
    },
  },
  {
    id: "shield",
    name: "Giáp năng lượng",
    displayKey: "Shift+R",
    cooldown: 9,
    cost: 30,
    trigger: () => keys.has("r") && keys.has("shift"),
    execute() {
      player.shield = {
        life: 6,
        pulse: 0,
        strength: 150,
      };
      spawnParticles(player.x, player.y, "#5efff5", 40, 300);
      playTone(150, 0.45, "triangle");
      cameraEffects.shake(14, 0.4);
      cameraEffects.distort(300);
    },
  },
];

const skills = skillBlueprints.map((skill) => ({
  ...skill,
  timer: skill.cooldown,
}));

const updateCooldownUI = () => {
  cooldownsContainer.innerHTML = "";
  skills.forEach((skill) => {
    const cd = Math.max(0, skill.cooldown - skill.timer).toFixed(1);
    const el = document.createElement("div");
    el.className = `cooldown ${cd <= 0.1 ? "ready" : ""}`;
    el.textContent = `${skill.displayKey}: ${skill.name} ${cd <= 0.1 ? "READY" : cd}s`;
    cooldownsContainer.appendChild(el);
  });
};

const wipeEnemies = (damageMultiplier) => {
  enemies.forEach((enemy) => (enemy.hp -= enemy.maxHp * damageMultiplier));
};

const spawnEnemy = () => {
  const roll = Math.random();
  if (roll < 0.6) {
    enemies.push(createFighter());
  } else if (roll < 0.9) {
    enemies.push(createInterceptor());
  } else if (!enemies.some((e) => e.type === "boss")) {
    enemies.push(createBoss());
  }
};

const createFighter = () => ({
  type: "fighter",
  x: randomRange(40, state.width - 40),
  y: -30,
  vx: randomRange(-30, 30),
  vy: randomRange(60, 120),
  size: 16,
  color: "#ff6b6b",
  hp: 12,
  maxHp: 12,
});

const createInterceptor = () => ({
  type: "interceptor",
  x: randomRange(60, state.width - 60),
  y: -30,
  vx: randomRange(-50, 50),
  vy: randomRange(120, 180),
  size: 22,
  color: "#ffb347",
  hp: 24,
  maxHp: 24,
});

const createBoss = () => ({
  type: "boss",
  x: state.width / 2,
  y: 140,
  vx: 0,
  vy: 20,
  size: 90,
  color: "#7f5af0",
  hp: 900,
  maxHp: 900,
  phase: 1,
  timer: 0,
});

const updatePlayer = (dt) => {
  const speed = player.speed * dt;
  if (keys.has("arrowleft") || keys.has("a")) player.x -= speed;
  if (keys.has("arrowright") || keys.has("d")) player.x += speed;
  if (keys.has("arrowup") || keys.has("i")) player.y -= speed;
  if (keys.has("arrowdown") || keys.has("k")) player.y += speed;

  player.x = clamp(player.x, 30, state.width - 30);
  player.y = clamp(player.y, 60, state.height - 40);

  player.energy = clamp(player.energy + player.energyRegen * dt, 0, player.maxEnergy);
  energyFill.style.width = `${(player.energy / player.maxEnergy) * 100}%`;

  if (mouse.down || keys.has(" ")) {
    player.fireTimer -= dt;
    if (player.fireTimer <= 0) {
      player.fireTimer = player.fireRate;
      fireProjectile();
    }
  } else {
    player.fireTimer = 0;
  }
};

const fireProjectile = () => {
  projectiles.push({
    x: player.x,
    y: player.y - 16,
    vx: randomRange(-20, 20),
    vy: -620,
    size: 6,
    color: "#2de2ff",
    damage: 6,
  });
  playTone(720, 0.05, "square");
};

const updateProjectiles = (dt) => {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.y < -40 || p.y > state.height + 40 || p.x < -40 || p.x > state.width + 40) {
      projectiles.splice(i, 1);
    }
  }
};

const updateParticles = (dt) => {
  for (let i = particles.length - 1; i >= 0; i--) {
    const part = particles[i];
    part.x += part.vx * dt;
    part.y += part.vy * dt;
    part.life -= dt;
    if (part.life <= 0) particles.splice(i, 1);
  }
};

const updateEnemies = (dt) => {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;
    enemy.timer = (enemy.timer || 0) + dt;

    if (enemy.type === "interceptor") {
      enemy.vx += Math.sin(state.time * 2 + enemy.x * 0.01) * 14 * dt;
    }

    if (enemy.type === "boss") {
      updateBoss(enemy, dt);
    }

    if (enemy.hp <= 0) {
      spawnParticles(enemy.x, enemy.y, enemy.color, 30, 320);
      enemies.splice(i, 1);
      playTone(120, 0.12, "sawtooth");
      continue;
    }

    if (enemy.y > state.height + 80) {
      enemies.splice(i, 1);
    }
  }
};

const updateBoss = (boss, dt) => {
  boss.timer += dt;
  if (boss.phase === 1 && boss.hp < boss.maxHp * 0.65) {
    boss.phase = 2;
    spawnParticles(boss.x, boss.y, "#a29bfe", 80, 220);
  } else if (boss.phase === 2 && boss.hp < boss.maxHp * 0.35) {
    boss.phase = 3;
    spawnParticles(boss.x, boss.y, "#ffe066", 120, 320);
  }

  if (boss.phase === 1) {
    boss.vx = Math.sin(state.time) * 40;
  } else if (boss.phase === 2) {
    if (boss.timer > 2) {
      boss.timer = 0;
      spawnBossLaser(boss);
    }
    boss.vx = Math.sin(state.time * 2) * 80;
  } else if (boss.phase === 3) {
    if (boss.timer > 1.3) {
      boss.timer = 0;
      for (let i = 0; i < 4; i++) {
        enemies.push({
          type: "minion",
          x: boss.x + randomRange(-60, 60),
          y: boss.y + boss.size,
          vx: randomRange(-60, 60),
          vy: randomRange(150, 240),
          size: 14,
          color: "#ffe066",
          hp: 10,
          maxHp: 10,
        });
      }
      spawnBossLaser(boss);
    }
    boss.vx = Math.sin(state.time * 3) * 120;
  }
};

const spawnBossLaser = (boss) => {
  lasers.push({
    type: "boss",
    x: boss.x,
    y: boss.y + boss.size / 2,
    width: 18,
    life: 1.6,
    height: 0,
  });
  cameraEffects.shake(20, 0.5);
  playTone(120, 0.4, "sawtooth");
};

const handleCollisions = () => {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    for (let j = enemies.length - 1; j >= 0; j--) {
      const e = enemies[j];
      const dist = Math.hypot(p.x - e.x, p.y - e.y);
      if (dist < p.size + e.size) {
        e.hp -= p.damage;
        projectiles.splice(i, 1);
        spawnParticles(e.x, e.y, e.color, 8, 120);
        break;
      }
    }
  }
};

const damagePlayer = (amount) => {
  if (player.shield) {
    player.shield.strength -= amount;
    spawnParticles(player.x, player.y, "#c0fff6", 15, 240);
    if (player.shield.strength <= 0) {
      player.shield = null;
    }
    return;
  }
  player.energy = clamp(player.energy - amount, 0, player.maxEnergy);
  spawnParticles(player.x, player.y, "#ff2d75", 20, 260);
  cameraEffects.shake(14 + amount * 0.2, 0.25);
};

const checkPlayerCollisions = () => {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    const dist = Math.hypot(player.x - enemy.x, player.y - enemy.y);
    if (dist < player.size + enemy.size) {
      damagePlayer(enemy.size * 0.9);
      spawnParticles(enemy.x, enemy.y, enemy.color, 20, 300);
      enemies.splice(i, 1);
    }
  }
};

const handleSkills = (dt) => {
  skills.forEach((skill) => {
    skill.timer = Math.min(skill.cooldown, skill.timer + dt);
    if (skill.trigger() && skill.timer >= skill.cooldown && player.energy >= skill.cost) {
      skill.execute();
      player.energy -= skill.cost;
      skill.timer = 0;
    }
  });
};

const updateLasers = (dt) => {
  for (let i = lasers.length - 1; i >= 0; i--) {
    const laser = lasers[i];
    laser.life -= dt;
    if (laser.life <= 0) {
      lasers.splice(i, 1);
      continue;
    }

    if (laser.type === "beam") {
      enemies.forEach((enemy) => (enemy.hp -= 60 * dt));
    } else if (laser.type === "split") {
      laser.timer += dt;
      const originX = player.x;
      const originY = player.y;

      laser.segments.forEach((segment, index) => {
        segment.length = clamp(segment.length + 700 * dt, 0, 520);
        if (laser.stage === "split") {
          segment.offset += (index - 1) * 60 * dt;
        } else {
          segment.offset *= 0.94;
          segment.angle += (index - 1) * 0.6 * dt;
        }

        const startX = originX + segment.offset;
        const startY = originY;
        const endX = startX + Math.cos(segment.angle) * segment.length;
        const endY = startY + Math.sin(segment.angle) * segment.length;

        enemies.forEach((enemy) => {
          const dist = distanceToSegment(enemy.x, enemy.y, startX, startY, endX, endY);
          if (dist < enemy.size + 12) {
            enemy.hp -= 90 * dt;
          }
        });
      });

      if (laser.timer > 0.45 && laser.stage === "split") {
        laser.stage = "merge";
      }
      if (laser.timer > 0.9 && !laser.exploded) {
        spawnParticles(originX, originY - 200, "#ffffff", 120, 520);
        wipeEnemies(0.4);
        cameraEffects.shake(36, 0.45);
        laser.exploded = true;
      }
    } else if (laser.type === "boss") {
      laser.height = clamp(laser.height + 900 * dt, 0, state.height - laser.y);
      if (Math.abs(player.x - laser.x) < laser.width / 2 + player.size && player.y > laser.y) {
        damagePlayer(30 * dt);
      }
    }
  }
};

const updateShield = (dt) => {
  if (!player.shield) return;
  player.shield.life -= dt;
  player.shield.pulse += dt * 6;
  if (player.shield.life <= 0) {
    player.shield = null;
  }
};

const updateShake = () => {
  if (state.shake.intensity > 0) {
    state.shake.x = randomRange(-state.shake.intensity, state.shake.intensity);
    state.shake.y = randomRange(-state.shake.intensity, state.shake.intensity);
  } else {
    state.shake.x *= 0.9;
    state.shake.y *= 0.9;
  }
};

let enemySpawnTimer = 0;

const update = () => {
  const now = performance.now();
  state.delta = ((now - state.lastFrame) / 1000) * state.timeScale;
  state.lastFrame = now;
  state.time += state.delta;

  const dt = state.delta;
  enemySpawnTimer -= dt;
  if (enemySpawnTimer <= 0) {
    enemySpawnTimer = randomRange(0.35, 0.85);
    spawnEnemy();
  }

  updatePlayer(dt);
  updateProjectiles(dt);
  updateEnemies(dt);
  updateParticles(dt);
  handleCollisions();
  checkPlayerCollisions();
  handleSkills(dt);
  updateLasers(dt);
  updateShield(dt);
  updateShake();
  updateCooldownUI();

  draw();
  requestAnimationFrame(update);
};

const draw = () => {
  ctx.save();
  ctx.clearRect(0, 0, state.width, state.height);
  ctx.translate(state.shake.x, state.shake.y);
  drawBackground();
  drawPlayer();
  drawProjectiles();
  drawEnemies();
  drawParticles();
  drawLasers();
  ctx.restore();
};

const drawBackground = () => {
  ctx.fillStyle = "#05070c";
  ctx.fillRect(0, 0, state.width, state.height);
  ctx.fillStyle = "rgba(255,255,255,0.03)";
  for (let i = 0; i < 80; i++) {
    ctx.fillRect((i * 37) % state.width, (i * 59) % state.height, 2, 2);
  }
};

const drawPlayer = () => {
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.fillStyle = player.color;
  ctx.beginPath();
  ctx.moveTo(0, -player.size);
  ctx.lineTo(player.size, player.size);
  ctx.lineTo(-player.size, player.size);
  ctx.closePath();
  ctx.fill();

  if (player.shield) {
    const gradient = ctx.createRadialGradient(0, 0, 10, 0, 0, player.size * 1.9);
    gradient.addColorStop(0, `hsla(${(player.shield.pulse * 70) % 360}, 90%, 70%, 0.65)`);
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, player.size * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

const drawProjectiles = () => {
  ctx.fillStyle = "#2de2ff";
  projectiles.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  });
};

const drawParticles = () => {
  particles.forEach((part) => {
    ctx.fillStyle = part.color;
    ctx.globalAlpha = Math.max(0, part.life);
    ctx.beginPath();
    ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
};

const drawEnemies = () => {
  enemies.forEach((enemy) => {
    ctx.fillStyle = enemy.color;
    ctx.beginPath();
    ctx.arc(enemy.x, enemy.y, enemy.size, 0, Math.PI * 2);
    ctx.fill();
    if (enemy.type === "boss") {
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, enemy.size * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      ctx.fillRect(enemy.x - 70, enemy.y - enemy.size - 28, 140, 8);
      ctx.fillStyle = "#ff3366";
      ctx.fillRect(
        enemy.x - 70,
        enemy.y - enemy.size - 28,
        140 * (enemy.hp / enemy.maxHp),
        8
      );
    }
  });
};

const drawLasers = () => {
  lasers.forEach((laser) => {
    if (laser.type === "beam") {
      const gradient = ctx.createLinearGradient(player.x, player.y, player.x, 0);
      gradient.addColorStop(0, "rgba(30,197,255,0.95)");
      gradient.addColorStop(0.3, "rgba(30,197,255,0.4)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(player.x - laser.width / 2, 0, laser.width, player.y);
    } else if (laser.type === "split") {
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      laser.segments.forEach((segment) => {
        const startX = player.x + segment.offset;
        const startY = player.y;
        const endX = startX + Math.cos(segment.angle) * segment.length;
        const endY = startY + Math.sin(segment.angle) * segment.length;
        const gradient = ctx.createLinearGradient(startX, startY, endX, endY);
        gradient.addColorStop(0, "#ffffff");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        ctx.strokeStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      });
    } else if (laser.type === "boss") {
      ctx.fillStyle = "rgba(255,0,0,0.35)";
      ctx.fillRect(laser.x - laser.width / 2, laser.y, laser.width, laser.height);
    }
  });
};

const init = () => {
  updateCooldownUI();
  update();
};

const kickAudio = () => {
  audioCtx.resume().then(startBackgroundPulse).catch(() => {});
};

window.addEventListener("pointerdown", kickAudio, { once: true });
window.addEventListener("keydown", kickAudio, { once: true });

init();

