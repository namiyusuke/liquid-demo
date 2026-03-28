import * as THREE from 'three';
import GUI from 'lil-gui';
import './style.css';
import fragmentShader from './shaders/fragment.glsl';
import vertexShader from './shaders/vertex.glsl';

/* ================================================================
   一文字テクスチャ生成
   Canvas に1文字描画 → Three.js テクスチャに変換
   ================================================================ */
function createCharTexture(char, fontSize) {
  const size = fontSize * 1.35;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${fontSize}px "Instrument Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(char, size / 2, size / 2);
  // インク領域（文字が実際に描画されたピクセル範囲）を計測
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  let minX = size, minY = size, maxX = 0, maxY = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (d[(y * size + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.needsUpdate = true;

  return { tex, size };
}

/* ================================================================
   Three.js セットアップ
   ================================================================ */
const container = document.getElementById('c');
const scene = new THREE.Scene();

// 正規化座標 (-1〜1) で描画するための正射影カメラ
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
camera.position.z = 1;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0xffffff, 1);
container.appendChild(renderer.domElement);

await document.fonts.ready;

/* ================================================================
   一文字のレイアウト計算
   座標系: 0,0=左上, 1,1=右下（正規化スクリーン座標）
   ================================================================ */
const W = window.innerWidth;
const H = window.innerHeight;
const aspect = W / H;

// 一文字だけ生成
const { tex, size: canvasSize } = createCharTexture('AB', 400);

// キャンバスは正方形なので、rectも正方形にする（テクスチャと一致）
const charScreenH = canvasSize / H;
const charScreenW = charScreenH / aspect;

// 画面中央に配置
const charX = 0.5 - charScreenW / 2;
const charY = 0.5 - charScreenH / 2;

// 文字の矩形 (x, y, width, height)
// 一文字なので charRect = groupRect（文字矩形＝グループ矩形）
const rect = new THREE.Vector4(charX, charY, charScreenW, charScreenH);

/* ================================================================
   メッシュ作成（フルスクリーン Plane + シェーダー）
   ================================================================ */
const uniforms = {
  tMap:        { value: tex },           // 文字テクスチャ
  uHover:      { value: 0.0 },          // ホバー量（バネ補間後）
  uHoverX:     { value: 0.0 },          // 文字内マウスX位置 0〜1
  uReveal:     { value: 1.0 },          // 出現アニメ進行度 0→1
  uTime:       { value: 0.0 },          // 経過時間
  uMouse:      { value: new THREE.Vector2(0.5, 0.5) }, // マウス座標（正規化）
  uCharRect:   { value: rect },          // この文字の矩形
  uGroupRect:  { value: rect },          // グループ矩形（＝同じ）
  uHoverColor: { value: new THREE.Vector3(1.0, 0.42, 0.29) }, // ホバー時の色
  uWaveFreq:   { value: 15.0 },         // 液体波の周波数
  uWaveSpeed:  { value: 30.0 },         // 液体波の速度
  uWaveFreqs:  { value: 25.0 },         // バウンス周波数
  uWaveDecay:  { value: 12.0 },         // バウンス減衰
  uWaveAmp:    { value: 0.5 },          // バウンス振幅
};

const material = new THREE.ShaderMaterial({
  vertexShader,
  fragmentShader,
  uniforms,
  transparent: true,
  depthWrite: false,
});

// PlaneGeometry(2,2) → 正射影カメラ(-1〜1)でフルスクリーン
const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
scene.add(mesh);

// ホバーアニメーション用のバネ状態
let hoverTarget = 0;     // 目標値（0 or 1）
let hoverCurrent = 0;    // 現在値（バネ補間中）
let hoverVelocity = 0;   // バネの速度

/* ================================================================
   マウス → ホバー判定
   ================================================================ */
window.addEventListener('mousemove', (e) => {
  // マウス座標を 0〜1 に正規化
  const mx = e.clientX / window.innerWidth;
  const my = e.clientY / window.innerHeight;

  uniforms.uMouse.value.set(mx, my);

  // マウスのX位置を文字内で0〜1にマッピング
  const hoverX = Math.max(0, Math.min(1, (mx - rect.x) / rect.z));
  uniforms.uHoverX.value = hoverX;

  // マウスが文字の矩形内にあるか判定
  const inX = mx >= rect.x && mx <= rect.x + rect.z;
  const inY = my >= rect.y && my <= rect.y + rect.w;
  hoverTarget = (inX && inY) ? 1.0 : 0.0;
});

/* ================================================================
   lil-gui（パラメータ調整UI）
   ================================================================ */
const params = {
  reveal: 1.0,
  waveFreq: 15.0,
  waveSpeed: 30.0,
  waveDecay: 12.0,
  waveAmp: 0.2,
  waveFreqs: 25.0,
};

const gui = new GUI({ title: 'Shader Parameters' });
// const revealCtrl = gui.add(params, 'reveal', 0, 1, 0.005)
//   .onChange(v => { uniforms.uReveal.value = v; });
gui.add(params, 'waveFreq', 1, 40, 0.5).name('Wave Freq')
  .onChange(v => { uniforms.uWaveFreq.value = v; });
gui.add(params, 'waveSpeed', 1, 60, 0.5).name('Wave Speed')
  .onChange(v => { uniforms.uWaveSpeed.value = v; });
gui.add(params, 'waveDecay', 1, 30, 0.5).name('Wave Decay')
  .onChange(v => { uniforms.uWaveDecay.value = v; });
gui.add(params, 'waveAmp', 0, 1, 0.01).name('Wave Amp')
  .onChange(v => { uniforms.uWaveAmp.value = v; });
gui.add(params, 'waveFreqs', 5, 60, 0.5).name('Bounce Freq')
  .onChange(v => { uniforms.uWaveFreqs.value = v; });

let isPlaying = false, playStart = 0;
const playDuration = 2.0;

const actions = {
  playReveal() {
    if (isPlaying) return;
    isPlaying = true;
    playStart = performance.now() / 1000;
    params.reveal = 0;
    uniforms.uReveal.value = 0;
    revealCtrl.updateDisplay();
  },
  reset() {
    isPlaying = false;
    params.reveal = 0;
    uniforms.uReveal.value = 0;
    hoverCurrent = 0;
    hoverVelocity = 0;
    uniforms.uHover.value = 0;
    revealCtrl.updateDisplay();
  },
};

// gui.add(actions, 'playReveal').name('▶ Play Reveal');
gui.add(actions, 'reset').name('↺ Reset');

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

/* ================================================================
   描画ループ
   ================================================================ */
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now() / 1000;
  const dt = 1 / 60;

  // --- Reveal アニメーション（easeOutCubic で 0→1） ---
  if (isPlaying) {
    const elapsed = now - playStart;
    const t = Math.min(elapsed / playDuration, 1.0);
    const eased = 1.0 - Math.pow(1.0 - t, 3);
    params.reveal = eased;
    uniforms.uReveal.value = eased;
    revealCtrl.updateDisplay();
    if (t >= 1.0) isPlaying = false;
  }

  // --- ホバーのバネ補間 ---
  // stiffness: バネの硬さ、damping: 減衰
  const stiffness = 120, damping = 12;
  const force = stiffness * (hoverTarget - hoverCurrent);
  hoverVelocity += force * dt;
  hoverVelocity *= Math.exp(-damping * dt);
  hoverCurrent += hoverVelocity * dt;
  uniforms.uHover.value = hoverCurrent;

  uniforms.uTime.value = now;
  renderer.render(scene, camera);
}
animate();
