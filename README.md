# IAI!!（居合早抜きバトル）

居合の「早抜き」をテーマにした、反応速度で勝負するブラウザゲームです。
合図が出た瞬間に抜刀し、相手より速く斬れた方が勝ち。millisecond（ミリ秒）単位の反応速度が記録されます。

▶ **デモを遊ぶ**: https://signlinkjp.github.io/iai-game/

現在の復元版はRC3です。日本語の勝利音声・対戦背景・動作検証については [RC3の変更と検証](handoff/RC3.md) を参照してください。

## 収録内容

- **CPU戦**: 初級は無料、中級・達人はPRO。3本先取
- **2人対戦（1台で対決）**: 画面の左右ボタンで同時に抜刀
- **4人一斉早抜き（PRO）**: 人間1〜2人＋CPU0〜3人（合計2〜4人）を自由編成。CPUレベル（初級／中級／達人）も選べる
- **オンライン対戦（PRO）**: クイック1vs1と2〜4人対戦。同じ会場（Supabase Realtime の presence）で相手を集め、ホストが合図時刻を配るので全員が同じ瞬間に抜刀。接続断・退出・再戦にも対応
- **QRコード招待対戦（リアルタイム1対1）**: ホストがQRコードを出し、ゲストはアプリなしのWebブラウザで参加。Supabase Realtime（broadcast/presenceのみ・DBなし）で合図と反応タイムを同期
- **オンライン練習ロビー（AI相手）**: 通信は行わず、模擬のAI相手とだけ対戦します（実通信はQRコード招待対戦とオンライン対戦）
- **素振り（1人練習）**: 反応速度の計測
- **戦績・ランキング**: 対戦数、勝率、連勝、最速タイムなどを端末内に保存
- **シェア**: 戦績のシェア用テキスト生成
- **設定**: BGM、文字サイズ、言語（日本語／英語）
- **オープニング演出**、遊び方、プライバシー表示

データはすべて端末内（ブラウザの localStorage）のみで完結し、外部送信はありません。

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
- オンライン練習ロビーはAI相手の模擬対戦です。実際の通信対戦はQRコード招待対戦（ゲスト=Webブラウザ）とオンライン対戦（PRO・クイック1vs1／2〜4人）で動作します。CPU戦・1台2人戦・CPU相手の4人一斉早抜きは端末内だけで動きます。
- オンライン対戦の実通信テスト: `python3 tools/online-check.py`（2〜4ブラウザで実際にマッチング→3本先取まで完走）。QR招待対戦の同期テストは `python3 tools/sync-check.py`。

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

## 2D版 居合カット演出：koukaniFX（2026-12-23・feat/iai-2d-koukanifx）
- 2D版の決着（一撃）演出を **koukaniFX**（852話 / https://852wa.github.io/koukaniFX/ ・Apache-2.0・書き出し素材は商用OK／クレジット不要）のスプライトシートに差し替え。3D版（feat/iai-3d-mocap）には入れていない
- 構成：白黒インパクトフレーム2コマ（83ms）→ 斬撃「交差」＋閃光「十字」22コマ・24fps（0.917秒）。`playCutFx(mirror)` で勝った側に合わせて左右反転（左が勝てば左→右、右が勝てば右→左）
- 素材：`assets/fx/koukanifx/iai_cut_color.webp`（2048×2048・512pxセル×15コマ・521KB）＋ `iai_cut_mono.webp`（1024×512・2コマ・15KB）＝合計 536KB。koukaniFX の 1080×1080 透過PNG連番を再パックしたもの
- 描画：`#cutFx`（対戦画面いっぱいの canvas・z-index 14）へ **cover** で描く。交点＝両侍の中間・胸の高さ（スピードボード表示後のレイアウトから自動計算）で、正方形が画面の四辺を覆うので枠が見えない
- HUD・「一本!!」バナー・スピードボード・操作ボタンは z-index 22 の上に置き、文字やボタンを隠さない。演出後は canvas をクリアして余韻だけ残す
- 設定「表示 › 必殺演出 ON/OFF」（既定ON・全12言語）。OFF・お手付き・`prefers-reduced-motion` では従来の白フラッシュ＋斬撃ラインに戻る
- 差し替え箇所：`resolveRound` / `resolvePro` / `onlLocalFx` / `onlFxUnlessLocal` / `qrLocalSlashFx` / `qrGuestRound`（すべて `playCutFx(...)` 経由）
