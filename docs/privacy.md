# IAI!! — プライバシーポリシー / Privacy Policy

最終更新日: 2026年12月1日 ・ Last updated: 1 December 2026
提供: T-maks Games ・ お問い合わせ: t.maks.ts@gmail.com

---

## 日本語

IAI!!（以下「本アプリ」）は、T-maks Games が提供する居合の早抜きバトルゲームです。本アプリはアカウント登録がなく、氏名・メールアドレス・電話番号・位置情報・連絡先・写真といった個人情報を集めません。

### 端末の中に残るもの

反応タイム、最速・平均、勝率、連勝、段位、対戦の履歴、および設定（効果音・BGM・バイブレーション・文字サイズ・言語・オープニング・キャラクター名）は、この端末の中（アプリの保存領域）だけに保存されます。開発者のサーバーへ送信することはありません。アプリを削除すると一緒に消えます。

### 通信と広告

CPU戦・1台2人戦・CPU相手の4人一斉早抜きは端末内だけで動作し、外部と通信しません。QRコード招待対戦とオンライン対戦（クイック1vs1・2〜4人対戦）では、対戦の進行に必要なルームID・キャラクター名（任意）・反応タイム・勝敗だけを、対戦用のリアルタイムサーバー（Supabase Realtime）へ一時的に送ります。サーバーに履歴は保存せず、氏名・メールアドレス・電話番号・連絡先・位置情報は送りません。オンライン練習ロビー（AI相手）は通信せず、模擬の相手とだけ対戦します。広告・アクセス解析・トラッキングのSDKも入っていません。

### 購入について

IAI!! PRO（買い切り）の決済は Apple の App Store が処理します。本アプリがクレジットカード情報を受け取ることはありません。購入状態の確認は端末内の StoreKit だけで行います。

### お問い合わせ

本アプリとこのポリシーについてのご連絡は t.maks.ts@gmail.com までお願いします。

---

## English

IAI!! (the "App") is a samurai quick-draw duel game provided by T-maks Games. The App has no account, and it does not collect personal information such as your name, email address, phone number, location, contacts or photos.

### What stays on your device

Reaction times, best and average times, win rate, streaks, rank, match history, and your settings (sound effects, music, vibration, text size, language, opening, character name) are stored only on this device, inside the App's own storage. They are never sent to the developer's servers, and they are removed when you delete the App.

### Network and advertising

CPU, one-device 2P and the CPU 4-player rush run entirely on the device and contact no server. In a QR-invite duel, and in online battles (quick 1v1, 2–4 players), only the room ID, character name (optional), reaction times and the result needed to run the match are sent to a realtime match server (Supabase Realtime). Nothing is stored on the server, and real names, email addresses, phone numbers, contacts and location are never sent. The online practice lobby (vs AI) does not network and its opponent is simulated. The App contains no advertising, analytics or tracking SDKs.

### Purchases

Payment for IAI!! PRO (a one-time purchase) is handled by Apple's App Store. The App never receives your card details. Entitlement is checked on the device with StoreKit only.

### Contact

For anything about the App or this policy, write to t.maks.ts@gmail.com.

---

### App Store Connect 用メモ

- アプリ表示名: **IAI!!**（Bundle ID `jp.signlink.Iai` は変更しない）
- プライバシー: **データを収集しません**（App のプライバシー → 「データを収集しない」）
- ネットワーク: QR招待対戦のみ（Supabase Realtime / broadcast・presenceのみ、保存なし）。CPU・2人戦・4人一斉はオフライン
- 課金: 非消耗型1点 `jp.signlink.Iai.pro`（表示名 `IAI!! PRO`、¥300）
- アプリ内にプライバシーポリシー全文を表示（タイトル → プライバシー）
