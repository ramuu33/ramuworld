// 中身のデータの形。ファイルを直接書いて追加・編集する。形がちがえば、ビルドが止まって教えてくれる
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const lab = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/lab' }),
  schema: z.object({
    title: z.string(),
    kind: z.string(),                    // 例：HACKATHON / PERSONAL / CLASS
    summary: z.string(),                 // ひとことで
    date: z.coerce.date(),
    role: z.string().optional(),
    roles: z.array(z.string()).default([]),   // 一覧の札（役割）：企画 / UI/UX デザイン / フロントエンド / バックエンド。ひとりで作ったものは先頭に「個人」
    stack: z.array(z.string()).default([]),   // 一覧の札（使った技術）：自分が実際に使ったものだけ、3〜5個
    mine: z.string().optional(),           // 自分の担当を1文で（一覧のカードにも出す）
    period: z.string().optional(),         // 期間（例：2日間、2026.09〜）
    finished: z.coerce.date().optional(),  // 作り終えた日（一覧の並び順に使う。ないときは date。長く続いた作品を、終わった時期の位置に並べるため）
    result: z.string().optional(),         // 成果（例：優秀賞、使った人の数）
    image: z.string().optional(),          // 画面の画像（/portfolio/〇〇.jpg）。プロダクトのサイトの画面など
    imageFit: z.enum(['cover', 'contain']).default('cover'),
    video: z.string().optional(),          // デモ動画（/portfolio/〇〇.mp4）。作品のページで再生する。一覧では image を表紙にする   // 縦長の画像（スマホの画面など）は contain で全体を見せる
    imageCaption: z.string().optional(),   // 画像の下に添える説明（例：お客さん側（デモ環境））
    gallery: z.array(z.object({ src: z.string(), caption: z.string().optional() })).default([]),   // 2枚目以降の画像（作品のページだけに出す）
    team: z.string().optional(),
    event: z.string().optional(),
    url: z.string().optional(),            // 公開しているサイト（例：Vercel）
    repo: z.string().optional(),           // GitHub
    repoPrivate: z.boolean().default(false),   // 非公開のリポジトリ（リンクに「非公開」と添える）
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false), // トップに出す
    draft: z.boolean().default(false),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

const shelf = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/shelf' }),
  schema: z.object({
    title: z.string(),
    author: z.string(),
    status: z.enum(['read', 'want']),   // よんだ／よみたい（積読）
    finished: z.coerce.date().optional(),
    pages: z.number().optional(),
    rating: z.number().min(0).max(5).optional(),
    quote: z.string().optional(),          // 好きな一文
    isbn: z.string().optional(),
    cover: z.string().optional(),
    summary: z.string().optional(),        // 本の概要（Google Books から）          // 表紙の画像（/covers/〇〇.jpg）
    tags: z.array(z.string()).default([]),
    spine: z.string().default('#dfe7ef'),  // 背表紙の色
    height: z.number().default(220),       // 背表紙の高さ（px）
    thick: z.number().default(30),         // 背表紙の厚み（px）
  }),
});

const photos = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/photos' }),
  schema: z.object({
    title: z.string(),
    image: z.string(),
    date: z.coerce.date().nullable().optional(),
  }),
});

export const collections = { lab, blog, shelf, photos };
