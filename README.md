# IAI!!（居合早抜きバトル）

居合の「早抜き」をテーマにした、反応速度で勝負するブラウザゲームです。
合図が出た瞬間に抜刀し、相手より速く斬れた方が勝ち。millisecond（ミリ秒）単位の反応速度が記録されます。

▶ **デモを遊ぶ**: https://signlinkjp.github.io/iai-game/

現在の復元版はRC3です。日本語の勝利音声・対戦背景・動作検証については [RC3の変更と検証](handoff/RC3.md) を参照してください。

## 収録内容

- **CPU戦**: 初級は無料、中級・達人はPRO。3本先取
- **2人対戦（1台で対決）**: 画面の左右ボタンで同時に抜刀
- **4人一斉早抜き（PRO）**: 人間1〜2人＋CPU0〜3人（合計2〜4人）を自由編成。CPUレベル（初級／中級／達人）も選べる
- **QRコード招待対戦（リアルタイム1対1）**: ホストがQRコードを出し、ゲストはアプリなしのWebブラウザで参加。Supabase Realtime（broadcast/presenceのみ・DBなし）で合図と反応タイムを同期
- **オンライン対戦（PRO）**: クイックマッチ（2人）とフレンド部屋（2〜4人）の実通信を追加した開発版。CPU補充なし。
- **素振り（1人練習）**: 反応速度の計測
- **戦績・ランキング**: 対戦数、勝率、連勝、最速タイムなどを端末内に保存
- **シェア**: 戦績のシェア用テキスト生成
- **設定**: BGM、文字サイズ、言語（日本語／英語）
- **オープニング演出**、遊び方、プライバシー表示

設定・戦績は端末内に保存します。通信対戦では進行に必要な一時ID・対戦情報・送信したチャット等を既存のRealtime経由で交換します。

## ファイル構成

```
index.html      ゲーム本体（単一HTML・外部ライブラリなし）
assets/icon.png アプリアイコン
```

## ローカルで動かす

`index.html` をブラウザで開くだけで動きます（ビルド不要）。

```sh
open index.html          # macOS
python3 -m http.server   # ローカルサーバー経由で確認する場合
```

## 補足

- 仕様・画面・バランスは予告なく変更されることがあります。
- オンライン練習ロビーの模擬対戦は廃止。QR招待は無料、クイックとフレンド部屋はPRO限定です。CPU戦・1台2人戦・4人一斉早抜きは端末内だけで動きます。

CPU range tuning: easy 480–750 ms, normal 400–600 ms, master 270–450 ms. See READ-ME-FIRST.md.

## RC4 battle layout adjustment (2026-12-01)
- Enlarged waiting / strike / point signals and battle figures only; adaptive screen caps.
- Chromium layout checked at 320x568, 390x844, 430x932; all 3 Japanese cues fit arena and figures clear controls.
- 390px standard font: waiting 31.2→44.2px, strike 58→74.1px, point 24.7→31.2px, fighter width 183.3→210.6px.
- Source JS and assets unchanged; VOICEVOX audio generation still pending. Safari real-device and TestFlight not tested.

## RC4 audio recovery (2026-12-01)
- Restored opening sound initialization and added a localized tap-to-start fallback only if the browser blocks audio.
- Foreground / pageshow / focus / session-state recovery resumes AudioContext and restores eligible BGM; disconnects stale audio graph on background.
- Ambient audio session (web where supported and native iOS) respects silent mode; existing separate SE/BGM switches and silent reaction waiting phase retained.
- Chromium test: opening clang invocation, simulated context suspend/foreground resume, BGM/SE OFF, zero page JS errors. npm test and www generation passed. Physical iPhone speaker, silent switch, interruptions and native build are not yet verified. VOICEVOX clips still pending.
- No main, Apple build, or TestFlight operations.

RC4 brush typography: shared approved logo, offline Japanese cue art, smaller strike and diagonal point.

RC4 brush typography: shared approved logo, offline Japanese cue art, smaller strike and diagonal point.

## QR通信対戦の完全リアルタイム同期（2026-12-02）

実機フィードバック「2台並べると斬の合図がずれる／反応が鈍い」を受けて、合図の配り方を
**「合図そのものを送る」→「合図の時刻を先に共有する」**へ作り直した。
ネットワークの往復遅延は、もう合図のずれに影響しない。

### しくみ

1. ホストはラウンド開始時に `targetTime = Date.now() + (1.5〜15秒)` を決め、`next` でゲストへ先に配る
2. 接続時に ping/pong を6回往復し、**往復が最短の標本**から端末間の時計ズレ `QRSync.offset` を推定（試合中も4秒ごとに再測定）
3. 両端末が `CueClock`（setTimeout → 最後の10msはスピン待ち）で自分の時計の同時刻を踏み、ローカルで「斬‼️」を発火
   - 音は Web Audio の時計へ `outputLatency` ぶん補正して予約（`Audio1.scheduleCueAt`）。端末ごとの音出し遅れも揃える
   - ホストが送る `cue` は時計合わせに失敗した相手のための予備。同期発火済みのゲストは無視する
4. タップした瞬間、端末内だけで斬撃演出・効果音・自分のタイム表示（`#rtChip`）を返す。相手のパケットも判定も待たない
5. 両者のタイムが揃った時点（または3.9秒のタイムアウト）で勝敗と決着演出へ
6. 時計が合わない／プランが届くのが遅すぎる場合は、ゲストが `late` を送ってホストが `replan` で組み直す

### 実測（tools/sync-check.py）

2つのブラウザを別プロセスで同時に起動し、ホスト／ゲストで実際に対戦させて `window.__iaiDiag` の記録から測る。

- 合図の発火差: 3ラウンドすべて **0〜2ms**（合格基準 15ms未満）
- タップ → 自分のタイム表示: **0ms**（相手が応答しないラウンドでも即時）
- 判定はちゃんと相手を待つ（1本目は +3674ms）
- 予備の `cue` には一度も落ちず、ページ内エラーなし、3本先取まで完走

```sh
python3 tools/sync-check.py           # ヘッドレス
python3 tools/sync-check.py --headed  # 画面を見ながら
```

CPU戦・2人対戦・4人一斉早抜きの合図は従来どおり端末内のタイマー（この同期の影響を受けない）。

## 一斉早抜きの自由編成（2026-12-02）
- 人間1〜2人＋CPU0〜3人（合計2〜4人）。人間1人ならCPU1〜3人、人間2人ならCPU0〜2人に自動で制限
- CPUレベルは初級／中級／達人（既存のCPU定義と同じ）。CPUが0人のときは選択不可
- 人間2人のときは1台2人戦と同じ2ボタンで同時入力。CPUも同じ合図で参加する
- 参加者チップは人数分だけ表示（あなた／1P／2P／CPU 初級…）。ラウンド結果・履歴・お手付きも全参加者分
- 画面の「試作」表記は全12言語で廃止し、ロビーは「オンライン練習（AI相手）」として模擬対戦であることを明記

### 検査（Playwright）
```sh
python3 tools/lineup-check.py          # 全12言語の表記＋6編成の起動/入力/勝敗/履歴/エラー0
python3 tools/lineup-check.py --headed # 画面を見ながら
```

## 実通信ロビー開発版（Build 12 のソースを基点）
- QR招待はアプリ未導入のWebゲスト1人、1招待につき1試合（3本先取）。招待済みの相手だけの入力を受け付ける。再発行は可能。生涯1回の制限ではない。
- PROのクイックは待機中の実プレイヤー2人をペアリング。部屋は人数2〜4人を選んで8文字のコードを共有。全員準備完了後、ホストが開始。CPUの代替参加なし。
- ホストが未来の合図時刻を共有し、各端末の時計補正で合図を表示、端末内反応時間をホストが集計。3本先取・お手付き除外・同タイムは点なし再試合。既存ローカルモードの仕様維持。
- 検証：JS構文、模擬通信でPRO制限、4人参加、5人目拒否、重複入力拒否、反則除外、3本先取の全端末結果同期、クイック2人ペア、QRの相手制限・終了後再開拒否を確認。
- 未検証：実ブラウザ・実WebSocket・iPhone/TestFlight、時計同期の精度、旧版との相互接続。新規の一部動的案内は日英のみ。既存の端末側StoreKit権利を利用（WebでのPRO購入不可）。公開Realtimeは購入のサーバー認証・不正防止を保証しない。共有Supabase設定変更なし。
- Build番号・署名・TestFlight・公開mainは未変更。

## 通信耐久性の追加監査（2026-12-03）
対象コード: 2a6371dc9c24ae37ab25ce28df1f1f8be1abd428。
- PROの2〜4人対戦: 開始・合図・結果の確認応答、結果再送（約800ms周期）、未確認結果がある間は次のラウンドを停止。入力再送・二重計上防止。12秒超の結果同期失敗は中断。最終結果の確認通知も再送。
- 時計同期: RTT 500ms以下の標本を最低3回、合図は3〜15秒先に予約。準備確認が間に合わなければ中断。暫定設定であり1msの同期精度を保証しない。
- QR: 結果再送約600ms、受信確認後のみ進行、最終通知再送、古い計画拒否。新規招待はpv=2とv2専用トピック。旧版と直接相互接続しない。現行Build 12向けの旧Web入口を維持し、新版用入口を段階配信すること。
- テスト: 実装から抽出した関数と模擬通信・DOM・タイマーでPRO 19/19、QR配送関数4/4、JS構文合格。実WebSocket、実ブラウザ描画、実機QR・遅延精度・サーバー購入認証は未検証。
- 共有サーバー・DB・Apple購入設定・main・Build番号・TestFlightを変更せず、Actions実行なし。
