---
# GitHub（README・コミット・PR）と Claude Code の作業記録をもとに作成（2026-12-08）。事実の範囲で書く
title: sorato
kind: HACKATHON
summary: 音声で会話し、利用者の関心をもとにスマートフォン選びの相談に応じるチャットボット
date: 2025-06-01
role: 企画 / フロントエンド
roles: [企画, フロントエンド]
stack: [React, Chakra UI, Firebase Authentication, Firestore]
period: 2025.05〜06
result: 優秀賞
mine: 企画に参加。開発ではフロントエンド（React）で、ログイン・新規登録の機能追加（ユーザー名でのログイン、SNS ログイン）と背景デザイン、チャット画面の調整、スマートフォン対応を担当。実装には Codex を活用
team: 5人
event: ソフトバンクハッカソン
tags:
  - Python
featured: false
image: /portfolio/sorato.jpg
video: /portfolio/sorato-demo.mp4
imageFit: contain
repo: https://github.com/pomeeeeeeeene/Softbank_Hackathon
repoPrivate: true
draft: false
---

## 概要
音声入力を文字に起こして生成 AI が回答し、音声で返答するチャットボット。会話内容から利用者の関心（ブランド、価格重視・性能重視など）を推定して次の会話に反映し、会話履歴を Firestore に保存する。Tech.C × ソフトバンクハッカソンで開発し、優秀賞を受賞。

## 担当
- **企画**：アイデアと機能の検討に参加

フロントエンド（React）。ログイン画面とチャット画面のもとはほかのメンバーが作成し、そこに機能の追加と調整を行った
- **ログイン・新規登録**
  - メールアドレスに加えて、ユーザー名でもログインできるようにした（Firestore でユーザー名からメールアドレスを調べ、Firebase Authentication で認証）
  - Google・GitHub・Twitter でのログインを、ログイン画面と新規登録画面に実装
  - 背景のデザインを、差し替えやすいようにコンポーネント化
- **チャット画面**：レイアウト、サイドバー、送信時の挙動、メッセージの自動スクロール、ログイン・マイページ・チャットの画面遷移
- **スマートフォン対応**：画面サイズに合わせたレイアウト調整

## 技術
React、Python、OpenAI API、Firebase（Firestore）、音声認識・音声合成

## 開発の進め方

実装には AI コーディングツール（Codex）を活用した。

<!-- 未記入：背景、技術選定理由、工夫・課題解決、学んだこと -->
