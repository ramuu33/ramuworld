// 水紋（コースティクス）と、海の生き物・植物の影のシェーダー
// prototypes/water-sea.html から移したもの。昼は影、夜は光（night）。波が消えたら重い計算はしない（skipWaves）
export const FRAG = `
      precision highp float;
      uniform vec2 res; uniform float t;
      uniform vec3 wallBot, wallTop, lightCol; uniform float amount, cap, fade, dip, rest, fishA, night, skipWaves, glow, prism, rays, detail, water, focus, deep, glint, sea, dayNew, sun, spot, spotLight;   // spot：静かな部屋の背景（0〜1）。spotLight：まんなかに差しこむ光（トップページだけ 1）

      // ---- 水面の高さ：いくつかの波と、不規則なゆらぎを重ねる ----
      // sin を使わない乱数（Dave Hoskins "Hash without Sine"、MIT ライセンス）。sin より精度が安定して、線が出にくい
      vec2 hash2(vec2 p){
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return -1.0 + 2.0 * fract((p3.xx + p3.yz) * p3.zy);
      }
      float gnoise(vec2 p){                                   // なめらかなノイズ
        vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);   // 2回微分までなめらか（格子の線が出ない）
        return mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
                   mix(dot(hash2(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash2(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
      }
      // 波の向きは、直角にならないばらばらの角度に（直角に重なると、市松模様になる）
      // ゆらぎは、重ねるたびに回転させる（四角いマス目の線がそろって、格子に見えるのを防ぐ）
      const mat2 R1 = mat2(0.8, -0.6, 0.6, 0.8);      // 約37度
      const mat2 R2 = mat2(0.28, -0.96, 0.96, 0.28);  // 約74度
      float height(vec2 p){
        float h = 0.0;
        h += 0.050 * sin(dot(p, vec2(0.96, 0.28)) * 2.3 + t * 0.85);    // 16度
        h += 0.042 * sin(dot(p, vec2(0.12, 0.99)) * 2.9 - t * 1.05);    // 83度
        h += 0.030 * sin(dot(p, vec2(-0.78, 0.63)) * 4.1 + t * 1.30);   // 141度
        h += 0.020 * sin(dot(p, vec2(-0.62, -0.79)) * 5.6 - t * 1.60);  // 232度
        h += 0.060 * gnoise(R1 * p * 1.7 + vec2(t * 0.22, -t * 0.17));
        h += 0.030 * gnoise(R2 * p * 3.6 - vec2(t * 0.31, t * 0.26));
        // 波立つ場所と、おだやかな場所のムラ（風の当たり方のように、ゆっくり移動する）
        float gust = smoothstep(-0.35, 0.45, gnoise(p * 0.16 + vec2(t * 0.035, t * 0.02)));
        return h * (0.45 + 0.9 * gust);
      }
      vec2 grad(vec2 p){
        float e = 0.006;
        return vec2(height(p + vec2(e, 0.0)) - height(p - vec2(e, 0.0)), height(p + vec2(0.0, e)) - height(p - vec2(0.0, e))) / (2.0 * e);
      }

      // 水面の点 p を通った光が、深さ D の底のどこに届くか（屈折）
      vec2 land(vec2 p, vec2 g, float eta, float D){
        vec3 n = normalize(vec3(-g, 1.0));
        vec3 r = refract(vec3(0.0, 0.0, -1.0), n, eta);
        return p + D * r.xy / -r.z;
      }

      // 光がどれだけ集まったか ＝ 元の面積 ÷ 届いた先の面積
      float gather(vec2 p, vec2 g0, vec2 gx, vec2 gy, float eta, float D, float e){
        vec2 q0 = land(p, g0, eta, D);
        vec2 qx = land(p + vec2(e, 0.0), gx, eta, D);
        vec2 qy = land(p + vec2(0.0, e), gy, eta, D);
        float area = abs((qx.x - q0.x) * (qy.y - q0.y) - (qx.y - q0.y) * (qy.x - q0.x)) / (e * e);
        return min(1.0 / max(area, 1e-3), 9.0);
      }

      vec3 caustic(vec2 p){
        // 場所によって水の深さ（ピント）が少しちがう：くっきりした所と、ぼんやりした所がまざる
        float e = 0.010, D = mix(2.0, 3.4, night) * mix(1.0, 0.8 + 0.45 * (0.5 + gnoise(p * 0.22 + vec2(t * 0.015, -t * 0.01))), focus);   // 昼：底を浅くして、すじを太くやわらかく／夜：深くして、細く光るすじに
                        // 底を深くして、光を細いすじに集める
        vec2 g0 = grad(p), gx = grad(p + vec2(e, 0.0)), gy = grad(p + vec2(0.0, e));
        // 色ごとに屈折率を少し変える（分散）→ すじのふちに細い虹色
        // 金魚版：虹色はなし。灰色の、やわらかい光のすじだけ
        float c = gather(p, g0, gx, gy, 1.0 / 1.333, D, e);
        if (prism < 0.001) return vec3(c);
        // プリズム：色ごとに水での曲がり方が少しちがう（赤 1.329、青 1.340）→ すじのふちに細い虹色
        vec3 rgb = vec3(gather(p, g0, gx, gy, 1.0 / 1.329, D, e), c, gather(p, g0, gx, gy, 1.0 / 1.340, D, e));
        // 虹色は、光が強く集まった芯にだけ
        return mix(vec3(c), rgb, prism * (1.0 - night) * smoothstep(1.0, 2.2, c));
      }

      // 光だまり：日陰の壁に、ところどころ光が差しこむ。その中にだけ、ぼけた水紋が見える（ふちはやわらかく消える）
      float pool(vec2 p){
        vec2 q = p * 0.32 + vec2(t * 0.012, -t * 0.009);
        float n = gnoise(q) + 0.45 * gnoise(q * 2.1 + vec2(3.1, -t * 0.02));
        return smoothstep(0.12, 0.42, n);
      }

      // 金魚の影：上の水の中を、金魚がゆらゆら泳ぐ。壁には、ぼけた影だけが落ちる
      float goldfish(vec2 q, float ph){
        // 胴：まるくふっくら（金魚らしく）
        float body = length(q / vec2(1.0, 0.62)) - 1.0;
        // 尾びれ：ふたつに分かれて、ひらひらゆれる大きな尾
        float sw = 0.35 * sin(t * 2.2 + ph);
        vec2 tq = q - vec2(-1.05, 0.0);
        tq.y -= sw * (-tq.x);
        float tailA = length((tq - vec2(-0.55,  0.32)) / vec2(0.75, 0.38)) - 1.0;
        float tailB = length((tq - vec2(-0.55, -0.32)) / vec2(0.75, 0.38)) - 1.0;
        // むなびれ（小さく）
        float fin = length((q - vec2(0.15, -0.55 - 0.08 * sin(t * 3.0 + ph))) / vec2(0.32, 0.18)) - 1.0;
        return min(min(body, fin), min(tailA, tailB));
      }
      // くらげ：かさがふわっと開いたり閉じたりしながら、ゆっくり上へただよう
      float jelly(vec2 q, float ph){
        float pulse = 1.0 + 0.10 * sin(t * 1.4 + ph);
        q.x /= pulse; q.y *= pulse;
        float bell = max(length(q / vec2(1.0, 0.8)) - 1.0, -(q.y + 0.05) * 1.3);
        float d = bell;
        for (int k = 0; k < 4; k++) {
          float kx = -0.55 + float(k) * 0.37;
          float cx = kx + 0.12 * sin(q.y * 2.6 + t * 1.6 + float(k) + ph);
          float len = 2.0 + 0.5 * fract(float(k) * 0.7);
          float line = max(abs(q.x - cx) - 0.05, max(q.y, -len - q.y));   // 上下のはしも、やわらかく
          d = min(d, line);
        }
        return d;
      }
      // 海藻：画面の下から生えて、水の流れにゆれる
      float kelp(vec2 p, float x0, float H, float ph){
        float y = p.y, k = clamp(y / H, 0.0, 1.0);
        float cx = x0 + 0.28 * k * k * sin(y * 1.3 - t * 0.7 + ph) + 0.08 * sin(t * 0.5 + ph);
        float w = 0.045 * (1.0 - 0.6 * k) + 0.05 * max(0.0, sin(y * 4.5 + ph)) * (0.4 + k);   // ところどころ葉がふくらむ
        return max((abs(p.x - cx) - w) / 0.12, (y - H) / 0.12);   // 先っぽも、ぼけて消える
      }
      float fishShadow(vec2 p){
        float acc = 0.0, W = res.x / res.y * 3.6;
        // 金魚 2匹
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          float sp = 0.035 + 0.02 * fract(fi * 0.37);
          float s0 = t * sp + fi * 2.3;
          float dir = mod(fi, 2.0) < 1.0 ? 1.0 : -1.0;
          float x = mod(s0, W + 3.0) - 1.5; if (dir < 0.0) x = W - x;
          float y = 1.4 + fi * 1.1 + 0.35 * sin(s0 * 1.7 + fi);
          vec2 q = p - vec2(x, y); q.x *= dir;
          q /= (0.9 + 0.3 * fi) * 0.16;
          acc = max(acc, 1.0 - smoothstep(-0.6, 1.4, goldfish(q, fi * 1.7)));
        }
        // 小さな魚の群れ（ひとかたまりで、向きをそろえて泳ぐ）
        float sx = mod(t * 0.06, W + 4.0) - 2.0, sy = 2.7 + 0.3 * sin(t * 0.11);
        for (int j = 0; j < 7; j++) {
          float fj = float(j);
          vec2 off = vec2(fract(fj * 0.618) * 0.9 - 0.45, fract(fj * 0.381) * 0.5 - 0.25) + 0.04 * vec2(sin(t * 0.9 + fj), cos(t * 1.1 + fj));
          vec2 q = (p - vec2(sx, sy) - off) / 0.05;
          q.y += 0.2 * sin(q.x * 2.0 - t * 6.0 + fj);
          float d = min(length(q / vec2(1.0, 0.4)) - 1.0, length((q - vec2(-1.1, 0.0)) / vec2(0.35, 0.4)) - 1.0);
          acc = max(acc, 0.8 * (1.0 - smoothstep(-0.8, 1.6, d)));
        }
        // くらげ 2匹
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          float x = W * (0.22 + 0.55 * fi) + 0.3 * sin(t * 0.05 + fi * 3.0);
          float y = mod(t * 0.045 + fi * 1.9, 5.2) - 1.2;
          vec2 q = (p - vec2(x, y)) / (0.15 + 0.04 * fi);
          acc = max(acc, 0.85 * (1.0 - smoothstep(-0.5, 1.3, jelly(q, fi * 2.0))));
        }
        // 海藻（左と右のはしに）
        float kd = 9.0;
        kd = min(kd, kelp(p, 0.25, 2.3, 0.0));
        kd = min(kd, kelp(p, 0.55, 1.5, 1.7));
        kd = min(kd, kelp(p, 0.85, 1.9, 3.1));
        kd = min(kd, kelp(p, W - 0.35, 2.1, 0.9));
        kd = min(kd, kelp(p, W - 0.7, 1.3, 2.4));
        acc = max(acc, 0.75 * (1.0 - smoothstep(-0.6, 1.4, kd)));
        return acc;
      }

      // 水面：いろいろな向きの波を重ねる。exp(sin-1) で波の山をとがらせる（本物の水面のように）
      // 波どうしが少しずつ押し合って、形がくずれる（ドメインのゆがみ）
      float surf(vec2 p){
        float h = 0.0, w = 1.0, f = 1.0, a = 0.0, sum = 0.0;
        for (int i = 0; i < 9; i++) {
          vec2 d = vec2(sin(a), cos(a));
          float x = dot(d, p) * f + t * (0.6 + 0.12 * float(i));
          float wv = exp(sin(x) - 1.0);
          float dx = wv * cos(x);
          h += wv * w; sum += w;
          p -= d * dx * w * 0.28;       // 押し合い
          a += 2.39996;                  // 黄金角で、向きがそろわないように
          f *= 1.21; w *= 0.8;
        }
        return h / sum;
      }
      vec2 surfGrad(vec2 p){
        float e = 0.01;
        return vec2(surf(p + vec2(e, 0.0)) - surf(p - vec2(e, 0.0)), surf(p + vec2(0.0, e)) - surf(p - vec2(0.0, e))) / (2.0 * e);
      }

      // ===== 夜の海 =====
      // 網目（ボロノイ）の境目 F2-F1：細い光の網になる。点はそれぞれゆっくり揺れる
      float voroEdge(vec2 p, float sp){
        vec2 ip = floor(p), fp = fract(p);
        float f1 = 8.0, f2 = 8.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 h = hash2(ip + g);
          vec2 o = 0.5 + 0.38 * sin(t * sp + 6.2831 * h);
          float d = length(g + o - fp);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
        }
        return f2 - f1;
      }
      // 海の底の光：2枚の網をゆがめて重ねる。重なった所は、とくに明るい結び目になる
      float seaCaustic(vec2 p){
        vec2 w = vec2(gnoise(p * 0.55 + t * 0.07), gnoise(p * 0.55 + vec2(5.2, 1.3) - t * 0.06));
        vec2 q = p + w * 1.6 + 0.35 * vec2(gnoise(p * 1.7 - t * 0.1), gnoise(p * 1.7 + 4.0 + t * 0.09));   // 強くゆがめて、線を波打たせる
        float e1 = voroEdge(q * 1.0, 0.55);
        float e2 = voroEdge(R1 * q * 1.35 + 3.7, 0.7);
        float l1 = exp(-e1 * 11.0), l2 = exp(-e2 * 14.0);
        return l1 * 0.85 + l2 * 0.55 + l1 * l2 * 1.6;
      }
      // 水の吸収（ビール・ランバート則）：赤はすぐ消え、緑・青は遠くまで届く
      vec3 absorb(vec3 c, float d){
        const vec3 SIGMA = vec3(0.55, 0.11, 0.065);
        const vec3 DEEPC = vec3(0.0, 0.045, 0.078);   // 遠くで溶けていく、深い青緑
        vec3 T = exp(-SIGMA * d);
        return c * T + DEEPC * (1.0 - T);
      }
      // 夜：正面の壁に、水を通った光が映る。景色（海の底や水面）は描かない
      // 光の網は、ところどころ明るい場所に集まり、まわりは水に吸われて深い青緑に溶ける
      vec3 seaNight(vec2 fc){
        vec2 p = fc / res.y * 3.2;
        float c = seaCaustic(p * 2.3);
        // 光の当たり方のムラ（ゆっくり移動する）。明るい所ほど「光源に近い」＝吸われにくい
        float pn = gnoise(p * 0.18 + vec2(t * 0.012, -t * 0.009)) + 0.5 * gnoise(p * 0.41 - vec2(t * 0.02, 0.0));
        float near = smoothstep(-0.4, 0.45, pn);
        float d = mix(5.0, 0.3, near);                                   // 光が水の中を通ってきた距離
        vec3 lit = vec3(0.62, 0.72, 0.74) * (0.10 + 0.95 * c) * (0.3 + 2.3 * near * near);
        vec3 col = absorb(lit, d);
        // 上から差しこむ、ほのかな光の柱
        vec2 rp = mat2(0.96, -0.28, 0.28, 0.96) * (fc / res.y);
        float ray = smoothstep(0.1, 0.6, 0.6 * gnoise(vec2(rp.x * 3.0, t * 0.05)) + 0.4 * gnoise(vec2(rp.x * 7.0 + 2.0, t * 0.08)));
        col += vec3(0.0, 0.12, 0.17) * ray * smoothstep(0.3, 1.0, fc.y / res.y) * 0.3;
        return col;
      }

      // 昼：白い部屋の壁に、水を通った光の網が映る（夜と同じ光の質感で、明るく淡く）
      vec3 seaDay(vec2 fc, vec3 wall, vec3 lc){
        vec2 p = fc / res.y * 3.2;
        float c = seaCaustic(p * 2.3);
        float pn = gnoise(p * 0.18 + vec2(t * 0.012, -t * 0.009)) + 0.5 * gnoise(p * 0.41 - vec2(t * 0.02, 0.0));
        float near = smoothstep(-0.4, 0.45, pn);
        // 光の当たらない所はほんの少し影になり、光の網は白く明るい。光の色は少しだけ水色
        vec3 col = wall * (0.955 + 0.03 * near);
        col += mix(vec3(1.0), lc, 0.35) * c * (0.05 + 0.13 * near);
        col -= vec3(0.02, 0.012, 0.005) * (1.0 - near) * (1.0 - c);     // 遠い所は、ほんのり青く沈む
        // カーテン越しの太陽の光：斜めに差しこむ、ひだのある光の帯（ゆっくりゆれる）
        if (sun > 0.001) {
          vec2 q = mat2(0.88, -0.47, 0.47, 0.88) * (fc / res.y);
          float sway = 0.25 * gnoise(vec2(q.y * 0.6, t * 0.03));
          float folds = 0.5 + 0.5 * sin(q.x * 9.0 + sway * 6.0 + 1.2 * gnoise(vec2(q.x * 1.5, t * 0.02)));
          folds = smoothstep(0.45, 0.9, folds);
          float window = smoothstep(-0.05, 0.35, q.x + 0.2) * smoothstep(1.35, 0.85, q.x + 0.2);   // 窓の幅だけ
          float fall = smoothstep(-0.1, 0.9, fc.y / res.y);                                       // 上から差して、下へ弱まる
          vec3 sunCol = vec3(1.0, 0.86, 0.6);
          col = mix(col, col * mix(vec3(1.0), sunCol, 0.45) + sunCol * 0.11, folds * window * fall * sun);
          col *= 1.0 - 0.045 * (1.0 - folds * window) * sun;                                       // 光の当たらない所は、ほんの少し影
        }
        return col;
      }

      // ===== トップページ：まんなかに一か所だけ差しこむ光（Raycast の最初の画面のように、一画面で完結させる） =====
      // 窓の外の水面ではね返った光が、静かな部屋の壁に一か所だけ映って、水族館の床くらいゆっくり揺れる。
      // 光はなめらか（波の模様はなし）。画面のまんなかに一か所、決まった形で
      float spotFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gnoise(p); p = R1 * p * 2.02 + 1.7; a *= 0.5; } return s; }
      vec3 spotLook(vec2 fc){
        vec2 uv = fc / res.y; float asp = res.x / res.y;
        float top = fc.y / res.y;
        // 部屋：明かりの色だけの、静かな壁（夜は暗く）
        vec3 room = mix(wallBot, wallTop, top) * mix(0.95, 1.0, night);
        // 光の色：昼はあたたかい白、夜は青白い
        vec3 lc = mix(mix(vec3(1.0, 0.97, 0.90), lightCol, 0.25), vec3(0.62, 0.80, 1.0), night);
        float n = fract(sin(dot(fc, vec2(12.9898, 78.233))) * 43758.5453);   // 紙の目のような、動かない細かい粒
        // まんなかの光：画面のまんなか、横長。ふちは揺らぎながらやわらかく消える（形は決まったまま、動かない）
        // 名前と、その下のターミナル（最新の記録）を、ひとつの光だまりで包む：中心は画面のほぼまんなか（左の列の中心とそろう）、たてにも少し広く
        vec2 d = (uv - vec2(asp * 0.5, 0.485)) / vec2(0.46, 0.38);
        float rr = length(d) + 0.22 * spotFbm(uv * 2.2 + 3.7);
        float lit = smoothstep(1.05, 0.25, rr) * 0.72 * spotLight;
        vec3 col = room + lc * lit * mix(0.30, 0.34, night);
        col += lc * smoothstep(1.6, 0.2, rr) * mix(0.03, 0.045, night) * spotLight;   // 部屋にまわる、ほのかな光
        col = mix(col, 0.82 + 0.18 * (1.0 - exp(-(col - 0.82) / 0.18)), step(0.82, col));   // 明るい所は、なめらかに頭打ち
        return col + (n - 0.5) * 0.012;                                   // ごく細かい粒（止まっている）
      }

      void main(){
        vec2 uv = gl_FragCoord.xy / res.y * 3.6;
        // 2点の平均で、すじを少しだけやわらかく（深さによるぼけ）
        // fade：スクロールすると、遠くの壁のようにぼけて薄くなる
        vec2 o = vec2(0.0035, 0.0021) + vec2(0.018, 0.011) * fade + vec2(-0.003, -0.002) * night;   // 夜はぼかさない   // 夜はぼかして、やわらかい光に
        // 水面：大きくゆったりしたうねり。光の線は、この水面越しにゆがんで見える
        vec2 sg = skipWaves > 0.5 ? vec2(0.0) : surfGrad(uv * 1.1 + vec2(7.3, 2.1)) * 0.25;
        vec2 bend = sg * 0.35 * water;
        vec3 I = vec3(0.0);
        if (skipWaves < 0.5 && night * sea < 0.99 && dayNew < 0.5) {
          // 2組の水紋（向きと大きさがちがう）を重ねる。平均ではなく「小さいほう」を多めに → 鋭く、くり返さない線
          // 夜（海）：下は海の底。斜めから見るので、網の目が横長につぶれて見える
          float floorM = night * sea * smoothstep(0.6, 0.3, gl_FragCoord.y / res.y);
          vec2 uvC = vec2(uv.x * (1.0 - 0.35 * floorM), uv.y * (1.0 + 1.5 * floorM));
          vec3 c1 = caustic(uvC * detail * mix(1.0, 0.7, night) + bend + o);
          vec3 c2 = caustic(R1 * (uv * detail * 1.29) + bend * 1.3 + vec2(11.3, -4.7));
          I = mix(mix(0.5 * (c1 + c2), min(c1, c2) * 1.7, 0.65), c1, night);
        }   // detail：網の目の細かさ   // 波が消えたら、重い水紋の計算はしない

        float top = gl_FragCoord.y / res.y;
        // 光の柱：上から斜めに差しこむ、ゆらぐ光の帯（下へいくほど消える）
        vec2 rp = mat2(0.94, -0.34, 0.34, 0.94) * (gl_FragCoord.xy / res.y);
        float ray = 0.6 * gnoise(vec2(rp.x * 2.6, t * 0.04)) + 0.4 * gnoise(vec2(rp.x * 6.5 + 3.1, t * 0.07));
        ray = smoothstep(-0.05, 0.45, ray) * pow(top, 1.3);
        // 光のムラ：水槽の照明は場所によって強さが違う
        float m = 0.75 + 0.25 * sin(uv.x * 0.35 + t * 0.07) * sin(uv.y * 0.3 - t * 0.05);
        vec3 wall = mix(wallBot, wallTop, top);                                      // 壁（上ほど明るい）
        // 水の厚み：深い所は光の水色が濃く、浅い所は淡い（色は光の水色だけ）
        float depthN = 0.5 + 0.5 * gnoise(uv * 0.28 + vec2(t * 0.01, -t * 0.008)) + 0.25 * gnoise(uv * 0.7 - vec2(t * 0.02, 0.0));
        vec3 tint = mix(lightCol, lightCol * vec3(0.55, 0.75, 0.95), depthN);
        wall = mix(wall, wall * mix(vec3(1.0), tint, mix(0.16, 0.30, night)), water * (1.0 - fade));
        // 夜：暗い水の中に、浅い所だけほんのり光の水色がにじむ
        wall += lightCol * 0.05 * (1.0 - depthN) * night * water * (1.0 - fade);
        vec3 light = lightCol;                                                       // 水を通った光の色
        I = min(pow(I, vec3(0.85)), vec3(mix(cap, 6.0, night)));   // 夜は上限を上げて、光の芯まで出す                                      // 暗い背景では、光が強く出すぎないように上限
        float direct = (0.06 + 0.07 * top) * m * amount;
        // 昼：集まった所は明るく、散った所は少しだけ暗く／夜：部屋は暗いまま、光が集まった所だけ輝く
        // 夜：光が差している場所だけ煌めいて、ほかは暗い。光の場所はゆっくり移動する
        float pn = gnoise(uv * 0.16 + vec2(t * 0.012, -t * 0.008)) + 0.5 * gnoise(uv * 0.37 - vec2(t * 0.02, 0.0));
        float nightPatch = mix(1.0, mix(smoothstep(-0.35, 0.35, pn + 0.2 * top), smoothstep(0.62, 0.05, top) + 0.35 * smoothstep(0.72, 1.0, top) * (0.5 + pn), sea), night);
        vec3 term = mix(I - dip, (smoothstep(vec3(3.0), vec3(5.5), I) * 2.2 + smoothstep(vec3(1.6), vec3(3.2), I) * 0.18) * glow * 0.6 * nightPatch, night);
        vec3 col = wall * 0.985 + mix(light, vec3(1.0), 0.45 * night) * direct * (term * (1.0 - fade))   /* 消えたあと：rest=0 なら何もなし、rest>0 なら明るい所だけをごく弱く */;                          // 集まった所は明るく、散った所はほんの少しだけ暗く
        // 波が消えたあと（日陰）：ほんの少し暗くして、木漏れ日を淡く落とす
        float shade = fade * step(0.001, rest);
        col *= 1.0 - 0.03 * shade;
        float pl = pool(uv);
        vec3 lines = max(I - vec3(0.75), 0.0);                       // 光だまりの中の、水紋の明るいすじ
        col += mix(lightCol, vec3(1.0), 0.4) * pl * (0.035 + 0.05 * lines) * rest * fade;
        // 水面のつや：うねりの斜面が光をうけて、やわらかく明るくなる
        float sheen = smoothstep(0.02, 0.35, dot(sg, normalize(vec2(-0.5, 0.85))));
        col += mix(vec3(1.0), lightCol, 0.4) * sheen * mix(0.035, 0.05, night) * water * (1.0 - fade);
        // 水面のきらめき：細かい波の斜面が、上からの光を反射して光る（波の形に沿って、動きながらきらめく）
        if (skipWaves < 0.5 && glint > 0.001) {
          vec2 gf = surfGrad(uv * 5.5 + vec2(3.7, -1.9));
          vec3 n = normalize(vec3(-gf * 1.1, 1.0));
          vec3 hv = normalize(vec3(-0.25, 0.55, 1.0) + vec3(0.0, 0.0, 1.0));
          float sp = pow(max(dot(n, hv), 0.0), 260.0) * 1.3;
          col += mix(vec3(1.0), lightCol, 0.35) * sp * glint * mix(0.25, 0.10, night) * mix(1.0, smoothstep(0.55, 1.0, top), night) * (1.0 - fade) * smoothstep(0.0, 0.6, top + 0.3);
        }
        float fsh = fishShadow(uv) * fishA * (0.45 + 0.55 * fade);    // 波があるときもうっすら、消えたあとははっきり
        col = mix(col * (1.0 - 0.13 * fsh), col + lightCol * 0.06 * fsh, night);
        // 光の柱と、深さ（下ほど暗い）。波が消えたら、光の柱も消える
        col += mix(vec3(1.0), lightCol, 0.5) * ray * mix(0.07, 0.14, night) * rays * (1.0 - fade);
        col *= mix(1.0, 0.72 + 0.28 * top, night * 0.9 * deep) * mix(0.985 + 0.015 * top, 1.0, night);
        // 夜（海）：水の中から海の底を見る景色に切りかえる。波が消えたら、深い海の色だけ
        if (dayNew > 0.5 && night < 0.999) {
          vec3 dayC = seaDay(gl_FragCoord.xy, mix(wallBot, wallTop, top), lightCol);
          dayC = mix(dayC, mix(wallBot, wallTop, top) * 0.985, fade);
          dayC *= 1.0 - 0.13 * fsh;                                      // 生き物の影
          col = mix(dayC, col, night);
        }
        if (night * sea > 0.001) {
          vec3 seaC = seaNight(gl_FragCoord.xy);
          seaC = mix(seaC, vec3(0.0, 0.035, 0.06), fade);
          seaC += mix(wallBot, wallTop, top) * 0.85;                    // 夕方：壁の深い青が、水の色の下に残る（夜は壁が黒いので変わらない）
          seaC += vec3(0.25, 0.55, 0.65) * 0.06 * fsh;           // 生き物の影は、夜はほのかな光
          col = mix(col, seaC, night * sea);
        }
        if (spot > 0.001) col = mix(col, spotLook(gl_FragCoord.xy), spot);
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }`;

export const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
