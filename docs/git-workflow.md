# ブランチ運用

AI にパパッと作らせる → 確認する → 形ができたら整える、をそのままブランチにする。
GitHub Flow（main と短いブランチと PR）に、3つのフェーズを重ねた形。

```
main ─────●──────────●───────────●──────  いつでも公開できる状態
           \        /             \      /
            feat/○○               refactor/○○
           （作る）               （整える。見た目は変えない）

spike/○○ ──×  （試す。main には入れない）
```

| フェーズ | ブランチ | やること | main への入れ方 |
|---|---|---|---|
| 試す | `spike/` | AI に自由に作らせて、できるかどうかを知る | 入れない。わかったことだけ持ち帰る |
| 作る | `feat/` `fix/` | 小さく作る | PR → プレビュー → チェック → squash |
| 整える | `refactor/` | 構造だけ直す。見た目と動きは変えない | 機能の PR とは分ける |

ほかに `content/` `writeup/` `chore/` `docs/`。

## main を守るきまり（docs/github/ruleset-main.json）
- PR を必須（承認は 0 人。自分の PR を自分でマージできる）
- チェック `build` `links` `secrets` が通らないとマージできない（`audit` は知らせるだけ）
- 強制 push・削除はできない。履歴は一直線（squash マージのみ）
- 自分も例外にしない

## PR の流れ
1. `git switch -c feat/○○ main`
2. 作る（AI に任せるなら、1つのことだけ頼む）
3. `corepack pnpm build`
4. `git push -u origin feat/○○` → `gh pr create --draft`
5. Cloudflare のプレビュー URL（PR にコメントされる）で、パソコンとスマホで見る
6. 差分を読む（消した行から先に）
7. チェックが通ったら「Ready」にして、squash でマージ。ブランチは自動で消える

## 試すとき
- `claude -w spike-○○` で別のフォルダ（worktree）を作って試す。本体を汚さない
- 時間を決める。知りたいことがわかったらやめる
- 水や光の表現だけの試作は、保管している ramuworld-lab へ

## 整えるとき
- 場所ごとに少しずつ（例：`refactor/header-split`）
- 確認は「前と同じに見えるか」。プレビューと本番を見比べる

## 依存の更新
- Dependabot が週1回、出てから 14 日たった更新を PR にする（pnpm の minimumReleaseAge と同じ日数）
- セキュリティの更新は待たずに来る
