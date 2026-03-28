precision highp float;

uniform sampler2D tMap;
uniform float uHover;
uniform float uHoverX;
uniform float uReveal;
uniform float uTime;
uniform vec2 uMouse;
uniform vec4 uCharRect;   // この文字の画面上の矩形 (x, y, w, h)
uniform vec4 uGroupRect;  // 単語全体の矩形
uniform vec3 uHoverColor;
uniform float uWaveFreq;
uniform float uWaveSpeed;
uniform float uWaveFreqs;
uniform float uWaveDecay;
uniform float uWaveAmp;

varying vec2 vUv;

// ============================================================
// 元コードのapplyMSDFLiquid — 一切変更なし
// ============================================================
vec2 applyMSDFLiquid(vec2 uv, vec2 mouseLocal, float hover, float reveal) {
    float localMouseX = mouseLocal.x - 0.5;
    float hoverDistortStrength = tan(length(uv.x + localMouseX * -2.) * 1.58);
    float hoverInfluence = (0.2 * pow(1.0 - abs(localMouseX * (2.0 - abs(localMouseX * -1.0))), 2.0));
    float hoverDistort = hoverDistortStrength * (-0.01) * hoverInfluence * (hover * 40.0);

    float virtualMouseX = mix(-0.5, 1.5, uHoverX);
    float baseWave = sin(uv.x * uWaveFreq - uHoverX * uWaveSpeed);
    float sharpWave = tan(pow(baseWave * 0.5 + 0.5, 4.0) * 1.5);
    float waveMask = smoothstep(-0.4, 0.0, uv.x - virtualMouseX) * smoothstep(0.2, 0.0, virtualMouseX - uv.x);
    waveMask *= smoothstep(1.0, 0.9, uHoverX);
    float revealDistort = sharpWave * 0.015 * waveMask;

    float distBehind = virtualMouseX - uv.x;
    float bounce = 0.0;
    if (distBehind > 0.0) {
        float decay = uWaveDecay;
        float freq = uWaveFreqs;
        float amp = uWaveAmp;
        bounce = amp * exp(-decay * distBehind) * -cos(freq * distBehind * 3.14159);
        bounce *= smoothstep(1.0, 0.9, uHoverX);
    }

    float hideMask = smoothstep(-0.05, 0.05, uv.x - virtualMouseX);
    float revealShift = 3.0 * hideMask;

    uv.x += hoverDistort + revealShift + bounce + revealDistort;
    return uv;
}

void main() {
    // bleed付きクリッピング（グループ領域外をdiscard）
    float bleed = 0.15; // グループ矩形の15%まで描画許可
    if (vUv.x < uGroupRect.x - uGroupRect.z * bleed ||
        vUv.x > uGroupRect.x + uGroupRect.z * (1.0 + bleed) ||
        vUv.y < uGroupRect.y - uGroupRect.w * bleed ||
        vUv.y > uGroupRect.y + uGroupRect.w * (1.0 + bleed)) {
        discard;
    }

    // グループ内ローカルUV (0-1)
    vec2 groupUv = (vUv - uGroupRect.xy) / uGroupRect.zw;

    // マウスのグループ内ローカル座標
    vec2 mouseLocal = clamp((uMouse - uGroupRect.xy) / uGroupRect.zw, .0, 2.0);

    // 歪み適用
    vec2 distortedGroupUv = applyMSDFLiquid(groupUv, mouseLocal, uHover, uReveal);
    vec2 groupDisplacement = distortedGroupUv - groupUv;

    // 歪み後の画面座標
    vec2 distortedScreenPos = vUv + (groupDisplacement * uGroupRect.zw);

    // 歪み後の座標を、この文字の矩形内のローカルUV (0-1) に変換
    vec2 charUv = (distortedScreenPos - uCharRect.xy) / uCharRect.zw;

    // 範囲外なら描画しない
    if (charUv.x < -0.1 || charUv.x > 1.1 || charUv.y < -0.1 || charUv.y > 1.1) {
        discard;
    }

    // テクスチャサンプリング（Canvas描画なのでそのまま使用）
    vec2 texUv = clamp(charUv, 0.0, 1.0);
    float alpha = texture2D(tMap, texUv).r;

    if (alpha < 0.3) discard;

    // 色：通常色 → ホバー色のブレンド（元コードと同じロジック）
    vec3 baseColor = vec3(0.0, 0.0, 0.0);
    float hoverBounce = max(0.0, uHover);
    vec3 finalRGB = mix(baseColor, uHoverColor, hoverBounce);

    // バネが1.0を超えた時のハイライト発光（元コードと同じ）
    float popFlash = max(0.0, uHover - 1.0) * 4.2;
    finalRGB += vec3(popFlash);

    // 歪み量に応じたシャドウ（元コードと同じ）
    float shadow = smoothstep(0.0, 0.25, length(groupDisplacement));
    finalRGB *= mix(1.0, 0.7, shadow * uHover);

    // エッジのアンチエイリアス
    float edgeSoftness = fwidth(alpha) * 1.5;
    float a = smoothstep(0.35 - edgeSoftness, 0.35 + edgeSoftness, alpha);

    gl_FragColor = vec4(finalRGB, a);
}
