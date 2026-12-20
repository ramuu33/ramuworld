---
title: きらくじ
kind: HACKATHON
summary: 匿名の打ち明け話を生成 AI でおみくじ形式に整え、別の利用者が引けるようにした Web アプリ
date: 2025-12-01
role: 企画 / バックエンド / フロントエンド
roles: [企画, バックエンド, フロントエンド]
stack: [Go, Gemini API, Firestore, Next.js, TypeScript]
period: 2025.12（実装 12/17〜12/21）
mine: 企画に参加。開発ではバックエンド（Go）の土台（ドメイン層、抽選、取得 API、Firestore への保存、生成 AI（Gemini）による整形の安定化）と、フロントエンドの骨組み（画面の状態管理、API との接続、投稿フォーム）を担当。実装には Codex を活用
image: /portfolio/kirakuji-logo.jpg
imageFit: cover
team: 5人
event: 技育ハッカソン vol.16
url: https://kiraku-ji.vercel.app
repo: https://github.com/TECH-C-InTech/kiraku-ji
tags:
  - Next.js
  - Go
  - Firestore
  - Cloud Run
  - OpenAI
featured: true
draft: false
---
## 概要

利用者が匿名で悩みや打ち明け話（140字以内）を投稿すると、生成 AI がおみくじ形式の文章に整形し、別の利用者がランダムに引くことができる。技育ハッカソン vol.16 で開発。

## 担当

- **企画**：アイデアと機能の検討に参加
- **バックエンド（Go）の土台**：ドメイン層、おみくじの抽選処理、おみくじ取得 API とルーティング、Firestore のリポジトリ（投稿・抽選）と統合テスト、インメモリ実装と Firestore 実装の切り替え。生成 AI による整形については、出力を安定させる調整とルールの更新を担当
- **フロントエンドの骨組み**：画面の状態管理、入力・処理中・結果の3ステップの仮の画面、投稿 API・おみくじ取得 API との接続、API のエラーハンドリングの共通化、イラストの組み込みとボタン化、アニメーションの追加
  - 投稿フォーム：140字の上限、空白だけの投稿の禁止、文字数の表示、条件を満たさないときの送信ボタンの無効化
  - 投稿モーダル：Escape キーで閉じる操作、フォーカスの制御、スマートフォンでの表示調整

## 技術

TypeScript、Next.js、Tailwind CSS、Go（Gin）、Firestore、Cloud Run、Terraform、GitHub Actions、Vercel、OpenAI API

## 開発の進め方

実装には AI コーディングツール（Codex）を活用した。整形のしくみ（生成 AI のフォーマッタ）、投稿の保存と整形待ちの処理、結果画面とローディング画面の仕上げ、インフラ（Terraform・Cloud Run）は、チームのほかのメンバーが担当。

## 工夫・課題解決

- リポジトリをインターフェースで抽象化し、インメモリ実装から Firestore 実装へ DI で切り替えられるようにした。テストの書きやすさも向上した
- 生成 AI の出力形式のばらつきを抑えるため、整形の設定とルールを調整した

<!-- 未記入：背景、技術選定理由、学んだこと。チームは5人（うちエンジニア3人） -->
