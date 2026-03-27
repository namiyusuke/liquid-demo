varying vec2 vUv;

void main() {
    // PlaneGeometry UVはGL座標系(0,0=左下)
    // DOM座標系(0,0=左上)に変換
    vUv = vec2(uv.x, 1.0 - uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
