# ramuworld

ramu のポートフォリオサイト。Astro で作っています。

## 動かし方

```sh
nvm use               # Node 24（.nvmrc）
corepack pnpm install
corepack pnpm dev     # http://localhost:4321
corepack pnpm build   # dist/ に書き出し
```

`?hour=18` のように時刻をつけると、その時間の色で見られます。

## 中身の追加

管理画面は使わず、ファイルを直接書く。形（`src/content.config.ts`）とちがえば、ビルドが止まって教えてくれる。

| 中身 | 書く場所 |
|---|---|
| 作品（PORTFOLIO） | `src/content/lab/〇〇.md`。画像・動画は `public/portfolio/` |
| 記事（BLOG） | `src/content/blog/〇〇.md` |
| 本（SHELF） | `corepack pnpm dev` → http://localhost:4321/add-book で名前から追加。`src/content/shelf/` に保存される。好きな一文や評価は、その md に直接。感想は記事に書く |
| 写真（PHOTOS） | 画像を `public/photos/` に置き、`src/content/photos/〇〇.json` に `title`・`image`・`date` を書く |
| プロフィール | `src/data/profile.json` |

- 作品は `draft: true` のあいだ表示されない
- 書いたら `corepack pnpm build` で確かめてから、ブランチで PR に

## 道具の守り方

- `pnpm-workspace.yaml`：出てから 14 日たっていないバージョンは入れない
- `pnpm-lock.yaml` をコミットして、バージョンを固定する
- `.github/dependabot.yml`：更新やセキュリティの穴を自動で知らせる
- ときどき `corepack pnpm audit`

## ブランチ運用

main には PR からしか入れない。くわしくは `docs/git-workflow.md`、AI への決まりごとは `CLAUDE.md`。

## 以前の履歴

このリポジトリは 2026年12月に、それまでの中身から新しく始めた。それより前の履歴と試作は、別のリポジトリ（非公開）に保管している。
