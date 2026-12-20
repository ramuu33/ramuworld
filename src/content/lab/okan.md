---
# GitHub（README・コミット・PR）と Claude Code の作業記録をもとに作成（2026-12-08）。事実の範囲で書く
title: AIおかん
kind: HACKATHON
summary: LINE で伝えた予定・締切を記憶し、適切なタイミングで声をかけるリマインド Bot
date: 2026-11-18
role: 企画 / 設計 / 開発（個人）
roles: [個人, 企画, バックエンド]
stack: [TypeScript, Next.js, Supabase, Gemini API, LINE Messaging API]
team: 1人
mine: 個人開発。企画、LINE Bot のサーバー、Gemini による発話の構造化、定期配信、DB 設計まで担当。実装には Claude Code を活用
event: 第1回 ShipLab Hackathon
url: https://line.me/R/ti/p/%40328hdwft
tags: [Next.js, LINE Messaging API, Gemini, Supabase, Vercel]
featured: true
image: /portfolio/okan.jpg
video: /portfolio/okan-demo.mp4
repo: https://github.com/ramuu33/okan
repoPrivate: true
draft: false
---

## 概要
LINE で予定や締切を自然な文章で送ると、内容を構造化して保存し、前日・直前などのタイミングで声をかける。未完了の報告には、その日に取り組める小さな行動を提案する。

## 背景
GitHub の issue と AI で予定管理を試みたが、ツールを開く習慣がなく続かなかった。一方で、人からの連絡には反応できていたことから、「通知ではなく、声をかけられる体験」を日常的に使う LINE 上で提供することにした。

## 担当
個人開発（企画・設計・実装・デプロイ）

## 技術と選定理由
- **LINE Messaging API**：新しいアプリを導入させず、既存の連絡手段の中で完結させるため
- **Gemini API**：自由文の予定を JSON スキーマで構造化して取り出すため。負荷時は別モデルへ切り替える
- **Next.js（Vercel）／ Supabase**：Webhook サーバーとデータ保存を短期間で用意するため。全テーブルで RLS を有効化

## 開発の進め方

実装には AI コーディングツール（Claude Code）を活用した。

## 工夫・課題解決
- Vercel の無料プランでは Cron が1日1回に限られるため、朝・夜の定時配信は Vercel Cron、直前のリマインドは Supabase の pg_cron（10分間隔）に分けて実装した
- 応答文は「責めない／行動を1つに絞る／完了を褒める」という方針で設計した

<!-- 未記入：学んだこと、期間 -->
