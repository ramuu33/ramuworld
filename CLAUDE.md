# ramuworld で作業するときの決まりごと

ramu のポートフォリオサイト。Astro・TypeScript。中身は src/content/ のファイルを直接書く（README の「中身の追加」）。くわしい運用は docs/git-workflow.md。

## ブランチ
- **main に直接コミット・push しない。** main は PR からしか変わらない
- 作業は、種類に合った名前のブランチで：
  - `spike/` 試す（main には入れない。使い捨て）
  - `feat/` 作る ／ `fix/` 直す
  - `refactor/` 整える（**見た目と動きを変えない**）
  - `content/` 作品・プロフィールの中身 ／ `writeup/` writeup の記事
  - `chore/` 依存や設定 ／ `docs/` 説明
- 1つの作業に1つのブランチ。頼まれていないファイルは触らない
- **マージはしない。** PR を開くところまで。マージは ramu が確認してからする

## 混ぜないこと
- 機能の変更（feat / fix）と、構造の整理（refactor）を同じ PR に入れない
- 依存の追加・更新は、それだけの PR にする

## 終わる前に
- `corepack pnpm build` が通ること
- 公開サイトに入るものに、合言葉・鍵・個人の記録を入れない（`.env` はコミットしない）

## コミット
- 日本語で、何をしたかを書く。頭に種類をつける
  例：`feat: トップに行き先を3つ出す` ／ `refactor: Header を役割ごとに分ける`
- AI と一緒に書いたものには `Co-Authored-By:` を残す
