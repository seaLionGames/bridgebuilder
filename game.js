// ==========================================
// 1. GAME STATES & GLOBAL CONSTANTS
// ==========================================
const MENU = 0;
const WAITING = 1;
const GROWING = 2; 
const FALLING = 3;
const WALKING = 4;
const GAME_OVER = 5;
const HERO_FALLING = 6;
const DIFFICULTY_SELECT = 7;
const COUNTDOWN = 8;
const COUNTDOWN_DURATION_SECONDS = 4;

const UNTIMED_MODE = 0;
const TIMED_CHALLENGE_MODE = 1;
const CHALLENGE_DURATION_SECONDS = 30;
const BUILDINGS_PER_STAGE = 5;
const CHALLENGE_BASE_STICK_SPEED = 3;
const CHALLENGE_SPEED_INCREMENT = 0.5;
const HERO_START_X = 15;
const HERO_CENTER_OFFSET = 10;
const HERO_SCREEN_ANCHOR_X = 100;
const BASE_HERO_SPEED = 2.5;
const CHALLENGE_BLOCK_SPEED_INCREMENT = 0.4;
const CAMERA_FOLLOW_RATE = 15;

let gameState = MENU;
let gameMode = UNTIMED_MODE;

// Canvas setup
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d'); 
const heroSprite = new Image();
heroSprite.addEventListener('error', () => console.error('Unable to load assets/character.png.'));
heroSprite.src = 'assets/character.png';
const scoreEntry = document.getElementById('scoreEntry');
const scoreForm = document.getElementById('scoreForm');
const playerNameInput = document.getElementById('playerName');
const scoreSaveError = document.getElementById('scoreSaveError');
const skipScoreButton = document.getElementById('skipScore');
let pendingScore = null;
let spacebarStartedBridge = false;

// Platform color palette (Moved to global scope to prevent garbage collection lag)
const PLATFORM_COLORS = [
  '#333',    // 0–4
  '#f86b6b', // 5–9
  '#f8ad6b', // 10–14
  '#f8f86b', // 15–19
  '#6bf86b', // 20–24
  '#6bf8f8', // 25–29
  '#6b6bf8', // 30–34
  '#f86bf8'  // 35+
];

// Difficulty buttons config (Moved outside draw loop)
const DIFFICULTY_BUTTONS = [
  { label: 'Easy',   x: 60,  y: 220, width: 80, height: 40, speed: 2 },
  { label: 'Normal', x: 160, y: 220, width: 80, height: 40, speed: 4 },
  { label: 'Hard',   x: 260, y: 220, width: 80, height: 40, speed: 8 }
];

const MODE_BUTTONS = [
  { label: 'Timed Challenge', x: 80, y: 220, width: 240, height: 50, mode: TIMED_CHALLENGE_MODE },
  { label: 'Untimed Play', x: 80, y: 290, width: 240, height: 50, mode: UNTIMED_MODE }
];

const SCORES_BUTTON = { label: 'Top Scores', x: 140, y: 370, width: 120, height: 40 };
const HOW_TO_PLAY_BUTTON = { label: 'How to Play', x: 140, y: 425, width: 120, height: 40 };
const BACK_BUTTON = { label: 'Back', x: 160, y: 310, width: 80, height: 40 };

// ==========================================
// 2. GAME VARIABLES
// ==========================================
let platforms = [
  { x: 0, width: 110 },
  { x: 180, width: 100 },
  { x: 330, width: 70 }
];

let score = 0;
let highScore = 0;
let stickLength = 0;
let stickAngle = 0;
let stickPivotX = 0;
let stickSpeed = 4; // Set by difficulty
let heroX = HERO_START_X;
let heroY = 320;
let heroSpeed = BASE_HERO_SPEED;
let blockRunSpeed = BASE_HERO_SPEED;
let heroFallVelocity = 0;
let heroFallAngle = 0;
let failureWalkTarget = 0;
let cameraX = HERO_START_X - HERO_SCREEN_ANCHOR_X;
let challengeStage = 1;
let challengeCrossings = 0;
let challengeTimeRemaining = CHALLENGE_DURATION_SECONDS;
let stageMessageTimer = 0;
let countdownTimeRemaining = 0;
let starsEarned = 0; // Placeholder for future stage rewards.

// Delta-time tracker to fix refresh rate / browser throttling lag
let lastTime = 0;

// ==========================================
// 3. HELPER FUNCTIONS
// ==========================================
function getPlatformColor(currentScore) {
  const index = Math.floor(currentScore / 5);
  return PLATFORM_COLORS[index % PLATFORM_COLORS.length];
}

function endGame() {
  if (gameState === GAME_OVER) return;
  gameState = GAME_OVER;

  const scores = ScoreStore.readTopScores(localStorage);
  if (!ScoreStore.scoreQualifies(score, scores)) return;

  pendingScore = {
    score,
    mode: gameMode === TIMED_CHALLENGE_MODE ? 'Timed Challenge' : 'Untimed Play'
  };
  if (gameMode === TIMED_CHALLENGE_MODE) {
    pendingScore.lastStage = challengeStage;
  }
  playerNameInput.value = '';
  scoreSaveError.hidden = true;
  scoreEntry.hidden = false;
  playerNameInput.focus();
}

highScore = ScoreStore.readTopScores(localStorage)[0]?.score ?? 0;

function generateNextPlatform() {
  const minGap = 50;
  const maxGap = 130;
  const minWidth = 80;
  const maxWidth = 130;

  const lastPlatform = platforms[platforms.length - 1];
  const distance = Math.random() * (maxGap - minGap) + minGap;
  const newWidth = Math.random() * (maxWidth - minWidth) + minWidth;

  platforms.push({
    x: lastPlatform.x + lastPlatform.width + distance,
    width: newWidth
  });
}

function checkLanding() {
  const stickEnd = stickPivotX + stickLength;
  const targetLeft = platforms[1].x;
  const targetRight = platforms[1].x + platforms[1].width;

  if (stickEnd >= targetLeft && stickEnd <= targetRight) {
    gameState = WALKING;
  } else {
    failureWalkTarget = Math.min(cameraX + canvas.width - 20, Math.max(heroX, stickEnd - 10));
    gameState = HERO_FALLING;
  }
}

function followHero(dt) {
  const targetCameraX = heroX - HERO_SCREEN_ANCHOR_X;
  const followAmount = 1 - Math.exp(-CAMERA_FOLLOW_RATE * dt);
  cameraX += (targetCameraX - cameraX) * followAmount;
}

function resetRun() {
  score = 0;
  stickLength = 0;
  stickAngle = 0;
  platforms = [
    { x: 0, width: 110 },
    { x: 180, width: 100 },
    { x: 330, width: 70 }
  ];
  heroX = HERO_START_X;
  heroY = 320;
  heroSpeed = BASE_HERO_SPEED;
  blockRunSpeed = BASE_HERO_SPEED;
  stickPivotX = heroX + HERO_CENTER_OFFSET;
  heroFallVelocity = 0;
  heroFallAngle = 0;
  failureWalkTarget = 0;
  cameraX = HERO_START_X - HERO_SCREEN_ANCHOR_X;
}

function finishScroll() {
  const shiftDistance = platforms[1].x;
  platforms.forEach(platform => platform.x -= shiftDistance);
  platforms.shift();
  generateNextPlatform();

  heroX -= shiftDistance;
  cameraX -= shiftDistance;
  stickLength = 0;
  stickAngle = 0;
  gameState = WAITING;
}

function startCountdown() {
  countdownTimeRemaining = COUNTDOWN_DURATION_SECONDS;
  gameState = COUNTDOWN;
}

function startChallenge() {
  resetRun();
  gameMode = TIMED_CHALLENGE_MODE;
  challengeStage = 1;
  challengeCrossings = 0;
  challengeTimeRemaining = CHALLENGE_DURATION_SECONDS;
  stageMessageTimer = 0;
  starsEarned = 0;
  stickSpeed = CHALLENGE_BASE_STICK_SPEED;
  startCountdown();
}

function resetGame() {
  resetRun();
  gameMode = UNTIMED_MODE;
  challengeStage = 1;
  challengeCrossings = 0;
  challengeTimeRemaining = CHALLENGE_DURATION_SECONDS;
  stageMessageTimer = 0;
  pendingScore = null;
  scoreEntry.hidden = true;
  gameState = MENU;
}

function drawHero() {
  ctx.save();
  ctx.translate(heroX - cameraX + 10, heroY + 15);
  if (gameState === HERO_FALLING && heroFallVelocity > 0) {
    ctx.rotate(heroFallAngle);
  }
  if (heroSprite.complete && heroSprite.naturalWidth > 0) {
    ctx.drawImage(heroSprite, -22, -16, 44, 32);
  }
  ctx.restore();
}

// ==========================================
// 4. DRAWING FUNCTION
// ==========================================
function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 1. Draw Mode Selection
  if (gameState === MENU) {
    ctx.fillStyle = '#333';
    ctx.font = '28px serif';
    ctx.textAlign = 'center';
    ctx.fillText('Bridge Builder', canvas.width / 2, 100);
    ctx.font = '16px sans-serif';
    ctx.fillText('Cross 5 buildings in 30 seconds per stage', canvas.width / 2, 170);

    MODE_BUTTONS.forEach(btn => {
      ctx.fillStyle = '#3498db';
      ctx.fillRect(btn.x, btn.y, btn.width, btn.height);

      ctx.fillStyle = '#fff';
      ctx.font = '18px sans-serif';
      ctx.fillText(btn.label, btn.x + btn.width / 2, btn.y + btn.height / 2 + 6);
    });

    ctx.fillStyle = '#3498db';
    ctx.fillRect(SCORES_BUTTON.x, SCORES_BUTTON.y, SCORES_BUTTON.width, SCORES_BUTTON.height);
    ctx.fillStyle = '#fff';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      SCORES_BUTTON.label,
      SCORES_BUTTON.x + SCORES_BUTTON.width / 2,
      SCORES_BUTTON.y + 25
    );

    ctx.fillStyle = '#3498db';
    ctx.fillRect(HOW_TO_PLAY_BUTTON.x, HOW_TO_PLAY_BUTTON.y, HOW_TO_PLAY_BUTTON.width, HOW_TO_PLAY_BUTTON.height);
    ctx.fillStyle = '#fff';
    ctx.fillText(
      HOW_TO_PLAY_BUTTON.label,
      HOW_TO_PLAY_BUTTON.x + HOW_TO_PLAY_BUTTON.width / 2,
      HOW_TO_PLAY_BUTTON.y + 25
    );

    ctx.textAlign = 'left';
    return;
  }

  if (gameState === DIFFICULTY_SELECT) {
    ctx.fillStyle = '#333';
    ctx.font = '28px serif';
    ctx.textAlign = 'center';
    ctx.fillText('Untimed Play', canvas.width / 2, 120);
    ctx.font = '20px sans-serif';
    ctx.fillText('Select Difficulty', canvas.width / 2, 170);

    DIFFICULTY_BUTTONS.forEach(btn => {
      ctx.fillStyle = '#3498db';
      ctx.fillRect(btn.x, btn.y, btn.width, btn.height);

      ctx.fillStyle = '#fff';
      ctx.font = '16px sans-serif';
      ctx.fillText(btn.label, btn.x + btn.width / 2, btn.y + 25);
    });

    ctx.fillStyle = '#3498db';
    ctx.fillRect(BACK_BUTTON.x, BACK_BUTTON.y, BACK_BUTTON.width, BACK_BUTTON.height);
    ctx.fillStyle = '#fff';
    ctx.font = '16px sans-serif';
    ctx.fillText(BACK_BUTTON.label, BACK_BUTTON.x + BACK_BUTTON.width / 2, BACK_BUTTON.y + 25);
    ctx.textAlign = 'left';
    return;
  }

  // 2. Draw Platforms
  platforms.forEach((p, index) => {
    ctx.fillStyle = getPlatformColor(score + index);
    ctx.fillRect(p.x - cameraX, 350, p.width, 150);
  });

  // 3. Draw Hero
  drawHero();

  // 4. Draw Rotating Stick
  if (stickLength > 0) {
    ctx.save();
    const pivotY = 350;
    ctx.translate(stickPivotX - cameraX, pivotY);
    ctx.rotate(stickAngle);

    ctx.strokeStyle = '#222';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -stickLength);
    ctx.stroke();

    ctx.restore();
  }

  // 5. Draw Scores
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Score: ${score}`, 20, 40);
  ctx.fillText(`High Score: ${highScore}`, 20, 70);

  if (gameMode === TIMED_CHALLENGE_MODE) {
    ctx.fillText(`Stage: ${challengeStage}`, 20, 105);
    ctx.fillText(`Buildings: ${challengeCrossings}/${BUILDINGS_PER_STAGE}`, 20, 135);
    ctx.fillStyle = challengeTimeRemaining <= 10 ? '#e74c3c' : '#fff';
    ctx.fillText(`Time: ${Math.ceil(challengeTimeRemaining)}s`, 20, 165);

    if (stageMessageTimer > 0) {
      ctx.fillStyle = '#fff';
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Stage ${challengeStage}!`, canvas.width / 2, 220);
      ctx.textAlign = 'left';
    }
  }

  if (gameState === COUNTDOWN) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const countdownNumber = Math.ceil(countdownTimeRemaining - 1);
    ctx.fillText(countdownNumber > 0 ? String(countdownNumber) : 'GO!', canvas.width / 2, canvas.height / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  // 6. Draw Game Over Overlay
  if (gameState === GAME_OVER) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#fff';
    ctx.font = '28px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      gameMode === TIMED_CHALLENGE_MODE && challengeTimeRemaining <= 0 ? "Time's Up!" : 'Game Over!',
      canvas.width / 2,
      220
    );
    ctx.font = '16px sans-serif';
    ctx.fillText('Click to Return to Menu', canvas.width / 2, 260);
    ctx.textAlign = 'left';
  }
}

// ==========================================
// 5. EVENT LISTENERS
// ==========================================
function startGrowingStick() {
  if (gameState !== WAITING) return false;

  stickPivotX = heroX + HERO_CENTER_OFFSET;
  gameState = GROWING;
  return true;
}

canvas.addEventListener('pointerdown', function(e) {
  const rect = canvas.getBoundingClientRect();
  const pointerX = (e.clientX - rect.left) * canvas.width / rect.width;
  const pointerY = (e.clientY - rect.top) * canvas.height / rect.height;

  canvas.setPointerCapture(e.pointerId);

  if (gameState === MENU) {
    if (
      pointerX >= HOW_TO_PLAY_BUTTON.x &&
      pointerX <= HOW_TO_PLAY_BUTTON.x + HOW_TO_PLAY_BUTTON.width &&
      pointerY >= HOW_TO_PLAY_BUTTON.y &&
      pointerY <= HOW_TO_PLAY_BUTTON.y + HOW_TO_PLAY_BUTTON.height
    ) {
      window.location.href = 'how-to-play.html';
      return;
    }

    if (
      pointerX >= SCORES_BUTTON.x &&
      pointerX <= SCORES_BUTTON.x + SCORES_BUTTON.width &&
      pointerY >= SCORES_BUTTON.y &&
      pointerY <= SCORES_BUTTON.y + SCORES_BUTTON.height
    ) {
      window.location.href = 'scores.html';
      return;
    }

    MODE_BUTTONS.forEach(btn => {
      if (
        pointerX >= btn.x &&
        pointerX <= btn.x + btn.width &&
        pointerY >= btn.y &&
        pointerY <= btn.y + btn.height
      ) {
        if (btn.mode === TIMED_CHALLENGE_MODE) {
          startChallenge();
        } else {
          gameMode = UNTIMED_MODE;
          gameState = DIFFICULTY_SELECT;
        }
      }
    });
  } else if (gameState === DIFFICULTY_SELECT) {
    if (
      pointerX >= BACK_BUTTON.x &&
      pointerX <= BACK_BUTTON.x + BACK_BUTTON.width &&
      pointerY >= BACK_BUTTON.y &&
      pointerY <= BACK_BUTTON.y + BACK_BUTTON.height
    ) {
      gameState = MENU;
      return;
    }

    DIFFICULTY_BUTTONS.forEach(btn => {
      if (
        pointerX >= btn.x &&
        pointerX <= btn.x + btn.width &&
        pointerY >= btn.y &&
        pointerY <= btn.y + btn.height
      ) {
        stickSpeed = btn.speed;
        resetRun();
        gameMode = UNTIMED_MODE;
        startCountdown();
      }
    });
  } else if (gameState === WAITING) {
    startGrowingStick();
  } else if (gameState === GAME_OVER) {
    resetGame();
  }
});

window.addEventListener('keydown', function(e) {
  if (e.code !== 'Space') return;
  if (e.target?.matches?.('input, textarea, select, [contenteditable="true"]')) return;

  e.preventDefault();
  if (e.repeat) return;

  if (gameState === GAME_OVER) {
    resetGame();
    return;
  }

  spacebarStartedBridge = startGrowingStick();
});

window.addEventListener('keyup', function(e) {
  if (e.code !== 'Space' || !spacebarStartedBridge) return;

  e.preventDefault();
  spacebarStartedBridge = false;
  stopGrowingStick();
});

function stopGrowingStick() {
  if (gameState === GROWING) {
    gameState = FALLING;
  }
}

window.addEventListener('pointerup', stopGrowingStick);
window.addEventListener('pointercancel', stopGrowingStick);
window.addEventListener('blur', function() {
  spacebarStartedBridge = false;
  stopGrowingStick();
});

scoreForm.addEventListener('submit', function(e) {
  e.preventDefault();
  if (!pendingScore) return;

  const name = playerNameInput.value.trim();
  if (!name) {
    playerNameInput.focus();
    return;
  }

  if (!ScoreStore.saveTopScore({ ...pendingScore, name }, localStorage)) {
    scoreSaveError.hidden = false;
    return;
  }

  highScore = Math.max(highScore, pendingScore.score);
  pendingScore = null;
  scoreEntry.hidden = true;
});

skipScoreButton.addEventListener('click', function() {
  pendingScore = null;
  scoreEntry.hidden = true;
});

// ==========================================
// 6. MAIN ANIMATION LOOP (DELTA TIME)
// ==========================================
function update(currentTime) {
  if (!lastTime) lastTime = currentTime;
  
  // Calculate seconds elapsed since last frame
  const dt = (currentTime - lastTime) / 1000;
  lastTime = currentTime;

  // Normalize speed against 60 FPS standard reference
  const timeScale = dt > 0.1 ? 1 : dt * 60;

  if (gameMode === TIMED_CHALLENGE_MODE && gameState !== MENU && gameState !== DIFFICULTY_SELECT && gameState !== COUNTDOWN && gameState !== GAME_OVER) {
    challengeTimeRemaining = Math.max(0, challengeTimeRemaining - dt);
    if (challengeTimeRemaining === 0) {
      endGame();
    }
  }

  stageMessageTimer = Math.max(0, stageMessageTimer - dt);

  if (gameState === COUNTDOWN) {
    countdownTimeRemaining = Math.max(0, countdownTimeRemaining - dt);
    if (countdownTimeRemaining === 0) {
      gameState = WAITING;
    }
  } else if (gameState === WAITING) {
    heroX += blockRunSpeed * timeScale;
    followHero(dt);
    const platformRight = platforms[0].x + platforms[0].width;
    if (heroX + HERO_CENTER_OFFSET >= platformRight) {
      heroX = platformRight - HERO_CENTER_OFFSET;
      heroFallVelocity = 1;
      heroFallAngle = 0;
      gameState = HERO_FALLING;
    }
  } else if (gameState === GROWING) {
    stickLength += stickSpeed * timeScale;
  } else if (gameState === FALLING) {
    stickAngle += 0.08 * timeScale;
    if (stickAngle >= Math.PI / 2) {
      stickAngle = Math.PI / 2;
      checkLanding();
    }
  } else if (gameState === HERO_FALLING) {
    if (heroFallVelocity === 0) {
      heroX = Math.min(failureWalkTarget, heroX + heroSpeed * timeScale);
      followHero(dt);
      if (heroX >= failureWalkTarget) {
        heroFallVelocity = 1;
      }
    } else {
      heroY += heroFallVelocity * timeScale;
      heroFallVelocity += 0.5 * timeScale;
      heroFallAngle += 0.08 * timeScale;

      if (heroY > canvas.height) {
        endGame();
      }
    }
  } else if (gameState === WALKING) {
    heroX += heroSpeed * timeScale;
    const targetX = platforms[1].x + HERO_START_X;

    if (heroX >= targetX) {
      heroX = targetX;
    }
    followHero(dt);

    if (heroX >= targetX) {
      score++;
      if (gameMode === TIMED_CHALLENGE_MODE) {
        challengeCrossings++;
        if (challengeCrossings === BUILDINGS_PER_STAGE) {
          challengeStage++;
          challengeCrossings = 0;
          challengeTimeRemaining = CHALLENGE_DURATION_SECONDS;
          stickSpeed = CHALLENGE_BASE_STICK_SPEED + (challengeStage - 1) * CHALLENGE_SPEED_INCREMENT;
          blockRunSpeed = BASE_HERO_SPEED + (challengeStage - 1) * CHALLENGE_BLOCK_SPEED_INCREMENT;
          stageMessageTimer = 1.5;
        }
      }

      finishScroll();
    }
  }

  if (score > highScore) {
    highScore = score;
  }

  draw();
  requestAnimationFrame(update);
}

// Single startup execution point
requestAnimationFrame(update);