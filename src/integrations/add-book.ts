// 本を「名前だけ」で追加する道具（自分のパソコンで pnpm dev しているときだけ動く。公開サイトには入らない）
// http://localhost:4321/add-book を開く → 本の名前で検索 → 選んで「追加」
// 本の情報は、国立国会図書館サーチ（無料・登録不要）から取ってくる：タイトル、著者、ページ数、ISBN
// 表紙の画像と本の概要は Google Books から取ってくる（.env に GOOGLE_BOOKS_API_KEY があるとき）。public/covers/ に保存
// 背表紙の色・高さ・厚みは自動で決める（あとで md を直接書きかえて変えられる）
import type { AstroIntegration } from 'astro';
import { writeFile, readFile, readdir, access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

type Book = { title: string; full: string; author: string; pages: number | null; isbn: string; year: string; publisher: string };

const PALETTE = ['#1f2d3d', '#2f6fb2', '#e0533d', '#f3ede0', '#f2a7b8', '#f0b43c', '#c7d8c5', '#e6809a', '#3c5670', '#1f4f8a'];

const pick = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'g'))].map((m) => decode(m[1].trim()));
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// 「Boswell, Dustin」→「Dustin Boswell」、「結城, 浩」→「結城 浩」
const person = (s: string) => {
  const [a, b] = s.split(',').map((x) => x.trim());
  if (!b) return a;
  return /^[\x00-\x7F]+$/.test(a + b) ? `${b} ${a}` : `${a} ${b}`;
};

async function search(q: string): Promise<Book[]> {
  // 「本の名前」と「なんでも（著者名などもまぜて）」の2つで探して、まとめる。例：「星の王子さま サン＝テグジュペリ」
  const get = async (param: string) => {
    const res = await fetch(`https://ndlsearch.ndl.go.jp/api/opensearch?${param}=${encodeURIComponent(q)}&cnt=60&mediatype=books`, { headers: { 'User-Agent': 'ramuworld-add-book (local)' } });
    if (!res.ok) throw new Error(`検索に失敗しました（${res.status}）`);
    return res.text();
  };
  const xml = (await Promise.all([get('title'), get('any')])).join('');
  const items = xml.split('<item>').slice(1).map((it) => it.split('</item>')[0]);
  const seen = new Set<string>();
  const out: Book[] = [];
  for (const it of items) {
    const isbn = (it.match(/<dc:identifier xsi:type="dcndl:ISBN">([^<]*)</) ?? [])[1]?.replace(/-/g, '') ?? '';
    const full = pick(it, 'dc:title')[0] ?? '';
    if (!full) continue;
    const key = isbn || full;
    if (seen.has(key)) continue;
    seen.add(key);
    const creators = pick(it, 'dc:creator').map(person).slice(0, 2);
    const extent = pick(it, 'dc:extent').join(' ');
    const pages = Number((extent.match(/(\d+)\s*p/) ?? [])[1]) || null;
    out.push({
      title: full.split(' : ')[0].trim(),
      full,
      author: creators.join('、') || '（著者）',
      pages,
      isbn,
      year: (pick(it, 'dcterms:issued')[0] ?? '').slice(0, 4),
      publisher: pick(it, 'dc:publisher')[0] ?? '',
    });
  }
  // 名前がいちばん近いもの → ISBN があるもの（＝ふつうの本）→ ページ数がわかるもの、の順に
  const n = (s: string) => s.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  const nq = n(q.split(/\s+/)[0]);
  const score = (b: Book) => (n(b.title) === nq ? 8 : n(b.title).startsWith(nq) ? 4 : n(b.title).includes(nq) ? 2 : 0) + (b.isbn ? 1 : 0) + (b.pages ? 0.5 : 0);
  return out.sort((a, b) => score(b) - score(a)).slice(0, 12);
}

// Google Books の鍵：.env の GOOGLE_BOOKS_API_KEY（チャットやコードには書かない）
async function apiKey(root: string) {
  if (process.env.GOOGLE_BOOKS_API_KEY) return process.env.GOOGLE_BOOKS_API_KEY.trim();
  try {
    const env = await readFile(join(root, '.env'), 'utf8');
    return (env.match(/^\s*GOOGLE_BOOKS_API_KEY\s*=\s*["']?([^"'\s]+)/m) ?? [])[1] ?? '';
  } catch { return ''; }
}

// JPEG の幅と高さ
function jpegSize(buf: Buffer) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

// ISBN から表紙を探して public/covers/{name}.jpg に保存。見つからなければ ''
async function lookup(root: string, isbn: string, name: string): Promise<{ cover: string; summary: string }> {
  const none = { cover: '', summary: '' };
  const key = await apiKey(root);
  if (!key || !isbn) return none;
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&key=${encodeURIComponent(key)}`);
  if (!res.ok) throw new Error(`Google Books に断られました（${res.status}）。鍵が合っているか確かめてください`);
  const data = await res.json();
  const info = data.items?.[0]?.volumeInfo;
  // 概要：HTML のタグを取って、空白を整える
  const summary = String(info?.description ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, 1200);
  const links = info?.imageLinks;
  const src: string | undefined = links?.thumbnail ?? links?.smallThumbnail;
  if (!src) return { cover: '', summary };
  const base = src.replace(/^http:/, 'https:').replace('&edge=curl', '');
  const get = async (u: string) => {
    const r = await fetch(u);
    return r.ok && (r.headers.get('content-type') ?? '').startsWith('image/') ? Buffer.from(await r.arrayBuffer()) : null;
  };
  const small = await get(base);
  if (!small) return { cover: '', summary };
  // 大きい画像（幅800まで。Google にある、いちばん大きいもの）。
  // 「image not available」の画像が返ってくることがあるので、縦横の比率が小さい画像と同じときだけ使う
  let best = small;
  const big = await get(`${base}&fife=w800`);
  const a = jpegSize(small), b = big && jpegSize(big);
  if (big && a && b && b.w > a.w && Math.abs(b.h / b.w - a.h / a.w) < 0.04) best = big;
  const dir = join(root, 'public/covers');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${name}.jpg`), best);
  return { cover: `/covers/${name}.jpg`, summary };
}

// 表紙・概要がまだない本（ISBN あり）を、まとめて探す。小さい表紙（幅200より小さい）は取り直す
async function fillCovers(root: string) {
  const dir = join(root, 'src/content/shelf');
  let found = 0, missing = 0;
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.md'))) {
    const text = await readFile(join(dir, f), 'utf8');
    const fm = text.split('---')[1] ?? '';
    const isbn = (fm.match(/^isbn:\s*"?(\d+)/m) ?? [])[1];
    if (!isbn) continue;
    const has = (fm.match(/^cover:\s*"?\/covers\/([^"\s]+)/m) ?? [])[1];
    let needCover = !has;
    if (has) { try { const sz = jpegSize(await readFile(join(root, 'public/covers', has))); needCover = !sz || sz.w < 200; } catch { needCover = false; } }
    const needSummary = !/^summary:/m.test(fm);
    if (!needCover && !needSummary) continue;
    const got = await lookup(root, isbn, f.replace(/\.md$/, ''));
    const add = [
      needCover && !has && got.cover ? `cover: "${got.cover}"` : '',
      needSummary && got.summary ? `summary: ${JSON.stringify(got.summary)}` : '',
    ].filter(Boolean);
    if (add.length) await writeFile(join(dir, f), text.replace(/^---\n/, `---\n${add.join('\n')}\n`), 'utf8');
    if ((needCover && got.cover) || (needSummary && got.summary)) found++; else missing++;
  }
  return { found, missing };
}

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const yamlStr = (s: string) => JSON.stringify(s);

async function writeBook(root: string, b: { title: string; author: string; pages: number | null; isbn: string; status: 'read' | 'want'; tags: string[]; rating?: number | null; finished?: string }) {
  const dir = join(root, 'src/content/shelf');
  let slug = b.isbn || b.title.normalize('NFKC').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || `book-${Date.now()}`;
  try { await access(join(dir, `${slug}.md`)); slug = `${slug}-${Date.now().toString(36)}`; } catch { /* ない＝OK */ }
  const h = hash(b.isbn || b.title);
  let got = { cover: '', summary: '' };
  try { got = await lookup(root, b.isbn, slug); } catch { /* 表紙・概要がなくても本は追加する */ }
  const { cover, summary } = got;
  const thick = b.pages ? Math.max(16, Math.min(48, Math.round(b.pages / 12))) : 26;   // 厚み：ページ数から
  const height = 200 + (h % 5) * 9;                                                      // 高さ：本ごとに少しずつちがう
  const lines = [
    '---',
    `title: ${yamlStr(b.title)}`,
    `author: ${yamlStr(b.author)}`,
    `status: ${b.status}`,
    b.finished ? `finished: ${b.finished}` : '',
    b.pages ? `pages: ${b.pages}` : '',
    b.rating != null ? `rating: ${b.rating}` : '',
    `tags: [${b.tags.map(yamlStr).join(', ')}]`,
    `spine: "${PALETTE[h % PALETTE.length]}"`,
    `height: ${height}`,
    `thick: ${thick}`,
    b.isbn ? `isbn: "${b.isbn}"` : '',
    cover ? `cover: "${cover}"` : '',
    summary ? `summary: ${yamlStr(summary)}` : '',
    '---',
    '',
  ].filter((l) => l !== '');
  await writeFile(join(dir, `${slug}.md`), lines.join('\n') + '\n', 'utf8');
  return { slug, cover: !!cover, summary: !!summary };
}

const PAGE = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>本を追加 — ramuworld</title>
<style>
  body{margin:0;font-family:system-ui,"Hiragino Sans",sans-serif;background:#eef3f8;color:#3e4a5c}
  main{max-width:760px;margin:0 auto;padding:48px 20px 80px}
  h1{font-weight:300;letter-spacing:.1em;margin:0 0 6px} p.lead{margin:0 0 28px;color:#546073;font-size:14px}
  form.s{display:flex;gap:10px} input,select{font:inherit;padding:10px 12px;border:1px solid #c9d4df;border-radius:10px;background:#fff}
  input[name=q]{flex:1} button{font:inherit;padding:10px 18px;border:0;border-radius:999px;background:#3e4a5c;color:#fff;cursor:pointer}
  button[disabled]{opacity:.5;cursor:default}
  .r{margin-top:22px;display:grid;gap:12px}
  .b{background:#fff;border-radius:14px;padding:16px 18px;box-shadow:0 8px 20px rgba(60,90,130,.08)}
  .b h2{margin:0;font-size:16px;font-weight:500} .b .m{margin:6px 0 12px;font-size:12px;color:#546073}
  .b .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .b .row input{width:200px}
  .ok{color:#1b687a;font-size:13px} .err{color:#c0392b;font-size:13px} a{color:#1b687a}
  .cv{font-size:13px;color:#546073;margin:14px 0 0} .cv button{padding:6px 14px;font-size:12px;margin-left:8px}
  .note{margin-top:40px;font-size:12px;color:#546073;line-height:1.8}
</style></head><body><main>
<h1>本を追加</h1>
<p class="lead">本の名前で探して、「追加」を押すだけ。タイトル・著者・ページ数は自動で入ります（国立国会図書館サーチ）。</p>
<form class="s" id="f"><input name="q" placeholder="本の名前（例：リーダブルコード／星の王子さま 内藤濯）" autofocus required><button>探す</button></form>
<p class="cv" id="cv"></p>
<div class="r" id="r"></div>
<p class="note">見つからないときや、版がたくさんある本は、著者名もいっしょに入れると見つかりやすいです。<br>背表紙の色・高さ・厚みは自動で決まります。好きな一文や評価は、src/content/shelf/ の md に直接書けます。感想は WRITING の記事に。<br>追加した本は src/content/shelf/ に保存されます。あとはコミットして push。</p>
</main><script>
const f=document.getElementById('f'), r=document.getElementById('r');
const cv=document.getElementById('cv');
fetch('/add-book/api/status').then(r=>r.json()).then(s=>{
  if(!s.key){ cv.innerHTML='表紙：Google Books の鍵がまだないので、表紙は入りません（.env に GOOGLE_BOOKS_API_KEY を書くと入ります）'; return; }
  cv.innerHTML='表紙と概要：自動で入ります。<button type="button" id="fill">表紙・概要がない本を探す</button> <span id="fm"></span>';
  const b=document.getElementById('fill'), m=document.getElementById('fm');
  b.onclick=async()=>{ b.disabled=true; m.textContent='さがしています…';
    try{ const res=await fetch('/add-book/api/covers',{method:'POST'}); const j=await res.json(); if(!res.ok) throw new Error(j.error);
      m.textContent=j.found+' 冊に表紙・概要を入れました'+(j.missing?'（'+j.missing+' 冊は見つかりませんでした）':''); }
    catch(err){ m.textContent=err.message; } b.disabled=false; };
});
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
f.onsubmit=async e=>{e.preventDefault(); r.innerHTML='<p>さがしています…</p>';
  try{ const res=await fetch('/add-book/api/search?q='+encodeURIComponent(f.q.value)); const d=await res.json(); if(!res.ok) throw new Error(d.error);
    if(!d.length){ r.innerHTML='<p>見つかりませんでした。ちがう言い方で試してみてください。</p>'; return; }
    r.innerHTML=d.map((b,i)=>\`<div class="b" data-i="\${i}"><h2>\${esc(b.title)}</h2>
      <p class="m">\${esc(b.author)}　\${b.pages?b.pages+' ページ　':''}\${esc(b.publisher)} \${esc(b.year)}\${b.isbn?'　ISBN '+b.isbn:''}</p>
      <div class="row"><select name="status"><option value="read">よんだ</option><option value="want">積読タワー</option></select>
      <input name="tags" placeholder="タグ（, で区切る）"><select name="rating"><option value="">評価なし</option><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select>
      <button type="button">追加</button><span class="msg"></span></div></div>\`).join('');
    r.querySelectorAll('.b').forEach(el=>{ const b=d[+el.dataset.i]; const btn=el.querySelector('button');
      btn.onclick=async()=>{ btn.disabled=true; const msg=el.querySelector('.msg');
        const body={...b,status:el.querySelector('[name=status]').value,tags:el.querySelector('[name=tags]').value.split(/[,、]/).map(s=>s.trim()).filter(Boolean),rating:el.querySelector('[name=rating]').value?+el.querySelector('[name=rating]').value:null};
        try{ const res=await fetch('/add-book/api/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const j=await res.json(); if(!res.ok) throw new Error(j.error);
          msg.className='msg ok'; msg.innerHTML='追加しました'+'（'+[j.cover?'表紙あり':'表紙なし',j.summary?'概要あり':'概要なし'].join('・')+'）'+' → <a href="/shelf/'+j.slug+'/" target="_blank">見る</a>';
        }catch(err){ msg.className='msg err'; msg.textContent=err.message; btn.disabled=false; } };
    });
  }catch(err){ r.innerHTML='<p class="err">'+esc(err.message)+'</p>'; }
};
</script></body></html>`;

export default function addBook(): AstroIntegration {
  return {
    name: 'ramuworld-add-book',
    hooks: {
      'astro:server:setup': ({ server }) => {
        const root = server.config.root;
        server.middlewares.use(async (req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          if (!url.pathname.startsWith('/add-book')) return next();
          const json = (code: number, data: unknown) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); };
          try {
            if (url.pathname === '/add-book' || url.pathname === '/add-book/') {
              res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(PAGE); return;
            }
            if (url.pathname === '/add-book/api/status') return json(200, { key: !!(await apiKey(root)) });
            if (url.pathname === '/add-book/api/covers' && req.method === 'POST') return json(200, await fillCovers(root));
            if (url.pathname === '/add-book/api/search') {
              const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
              if (!q) return json(400, { error: '本の名前を入れてください' });
              return json(200, await search(q));
            }
            if (url.pathname === '/add-book/api/add' && req.method === 'POST') {
              let raw = ''; for await (const c of req) raw += c;
              const b = JSON.parse(raw);
              if (!b?.title || !['read', 'want'].includes(b.status)) return json(400, { error: '入力がたりません' });
              const out = await writeBook(root, {
                title: String(b.title).slice(0, 200), author: String(b.author ?? '').slice(0, 200),
                pages: Number.isFinite(b.pages) ? b.pages : null, isbn: String(b.isbn ?? '').replace(/\D/g, '').slice(0, 13),
                status: b.status, tags: Array.isArray(b.tags) ? b.tags.map(String).map((t: string) => t.slice(0, 30)).slice(0, 8) : [],
                rating: [1, 2, 3, 4, 5].includes(b.rating) ? b.rating : null,
              });
              return json(200, out);
            }
            return json(404, { error: 'not found' });
          } catch (e) {
            return json(500, { error: (e as Error).message });
          }
        });
      },
    },
  };
}
