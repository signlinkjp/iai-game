# IAI!! 3D ｜ 月夜の決闘場（本体統合版）

『IAI!!』の**本体そのもの**に、月夜の和風決闘場で戦う 3D ステージを載せた試作です。
ルール・判定・音声・設定・言語・通信/QR・戦績はすべて本体のコードが動かしており、
3D は「見せ方」だけを担当します（反応速度の計測と勝敗判定は 3D 側では一切行いません）。

- 公開プレビュー: https://signlinkjp.github.io/iai-game/3d-proto/
  （Safari / Chrome でそのまま遊べます。`file://` で開くと ES module と GLB が読めません）
- 動作環境: WebGL 2 が使えるブラウザ。使えない場合は自動で従来の 2D 表示に戻ります。

## 何が入っているか

| 本体の機能 | 3D 版 |
| --- | --- |
| タイトル／ホーム、遊び方、設定、プライバシー、Pro案内 | そのまま |
| CPU戦（初級・中級・達人）、1台2人対戦、4人一斉早抜き | そのまま（3D は 1〜4 体を同時に描画） |
| QRコード招待対戦、ルーム対戦（ルームを作る・参加コードで入る） | そのまま（合図・判定の同期は本体。クイックマッチはコードに温存してUIでは非表示） |
| 12言語、VOICEVOX の12ボイス、書体、BGM/効果音/バイブ | そのまま |
| ベストタイム・勝率・段位・ランキング・シェア | そのまま（結果画面も本体） |
| キャラクター4種・7色の衣装（PRO） | 侍・忍者・くノ一・浪人の4体（すべて自前の 3D ボディ）。衣装7色は 3D マテリアルに反映。将軍・武将侍・殿様・おとぼけ殿は名前・ボイス・立ち絵のデータを残したまま選択から外しています（`hidden: true` を外せば復帰） |

## 見合いの構え（`stance`）

四人とも同じ**非対称の踏み込み構え**（2026-12-06 のユーザー見本写真 IMG_4758 に合わせた形）。
四股立ちのように両膝を左右均等に開くのではなく、**相手側の脚（内脚）を前へ踏み出して膝を
深く曲げ、外側の脚（外脚）は斜め後ろ外へ長く伸ばして踏ん張る**。
（この踏み込みを使うのは**左側の席だけ**。右側は下の「右側（P2/CPU）だけ素の立ち姿」のとおり
自然に立つ。）

| 体 | 内容 |
| --- | --- |
| 侍・浪人・将軍 | 内脚 `a`=0.30m 前／外脚 `a`=-0.46m 後ろ外、腰 `drop` 0.13m |
| 忍者・くノ一 | 同じ形でさらに低く、足幅も広い（`drop` 0.16m／外脚 -0.50m） |

- **足**（`stance.feet`）: 体ローカルのメートル。`a` = 相手方向、`b` = 画面方向、`yaw` = つま先の向き。
  内脚はつま先を相手へ（+46°）、外脚は大きく外へ（-86°）。左右どちらの席でも
  `js/stage3d.js` が `legRole`（内脚／外脚）を判定して同じ形を鏡像に置きます。
- **重心**（`stance.rootShift`）: 腰を前脚側へ 0.12m 寄せ、前膝が深く曲がり後脚が長く伸びる。
  足は `applyStanceFeet()` が素の立ち位置から作り直すので、何度呼んでも同じ結果になります。
- **膝**（`stance.knees`）: `[a, b]` の向き。内膝は相手方向へ、外膝は外へ開く（IK のポール）。
- **刀**: 鞘は腰の前をほぼ水平に横切り、**柄は相手側（内側）・鞘先は外側へ低く伸びる**。
  `saya.a` = 柄尻、`saya.b` = 鞘先（モデルの rest 姿勢・メートル）。右側に立つ体は
  `js/character.js` の `mirror` で x を反転し、左右が鏡像になる（両者とも柄が内側）。
- **手**: **内側の手が柄（`hiltGrip` 0.05m）・外側の手が鞘（`sayaGrip` 0.26m）**で 21cm 離し、
  間に金色の鍔が腰の前で見える。腕が胸の前で交差しない組み合わせ。手首は前腕軸まわりに
  `wristTwist` だけひねって刀を包み、指の骨があるモデルは `fingerCurl` で握り込む
  （くノ一・忍者の24ボーン体は指の骨が無いので手首の向きだけで作る）。
- **姿勢**: `pitch` 5°の自然な前傾、`chestTurn` 16°で胸を相手へ。`headUp`/`facePitch` で
  首と頭を水平に保ち（`js/stage3d.js` が頭のロールを直し、`facePitch` だけ顎を引く）、
  相手を睨む。

`js/fighter-config.js` の `stance` と `js/stage3d.js` の IK ターゲットで作ります。

### 右側（P2/CPU）だけ素の立ち姿

2026-12-06 のユーザー指示「右側に立つキャラのみ、最初に立ってた立ち姿に戻してください」により、
**左側（P1）だけが上の踏み込み構え**で、**右側（P2/CPU）は `js/stage3d.js` の `plainStand()` が
踏み込みを外してモデル本来の足の間隔で自然に立つ**（`feet` / `knees` / `rootShift` を `null`、
`drop` `pitch` `yaw` を 0）。上体の開き（`CFG.standOpen`）・`chestTurn`・相手を睨む首と顔・
腰の鞘に添える手は左右で同じです。左右どちらの体でも同じ処理になるので、`Actor` の
`left`（= 画面左の席）で切り替わります。

### 見合いの向き（体は画面へ、顔は相手へ）

見合い中は**胸を画面へ向けた正面寄り**（`CFG.standOpen` = 0.34 rad、左右で ±）に置き、
足・鞘・柄を握る手元が画面からよく見えるようにします。
**顔だけが相手を睨む**ように、`Body` ではなく `neck` と `Head` の2本でヨーを分担します
（`CFG.neckShare` = 0.42、首＋頭で最大 1.32 rad）。視線の高さは相手の `Head` ボーンに合わせるので、
しゃがむ忍者・くノ一とでも目線が合います。

合図の一閃では、体の向きを 0.02〜0.14 秒で相手方向（`a.yaw` = ±π/2）へ補間しながら
踏み込み・抜刀・斬撃に入ります（`bodyYawAt()`）。足の向き（`footQLocal`）も体の向きに追従します。

## 4つの舞台（1試合ごとにランダム）

| id | 舞台 | 内容 |
| --- | --- | --- |
| `moon` | **月夜の竹林神社** | 満月・鳥居・竹林・石灯籠・ほのかな桜（定番。タイトルもこれ） |
| `sakura` | **桜吹雪の夕暮れ** | 茜〜紫の夕焼け、低い夕日、提灯の暖色、桜の木と花びら210枚 |
| `snow` | **雪夜の境** | 冬の夜空、雪化粧の床と庭、降る雪520粒、青白い照明 |
| `dawn` | **霧の暁** | 黄金の朝焼け、朝霧のフォグ、涼しい朝光 |

`js/scene.js` の `STAGES` / `THEMES` と `setTheme(id)` が空・フォグ・露出・ライト・
地面・灯籠・竹林・パーティクルを一括で切り替えます（追加のアセット読み込みなし、
花びらと雪はそれぞれ InstancedMesh 1ドローコール）。選択UIは無く、対戦開始
（`Stage3D#show()` → `pickStage()`）ごとに前回と違う舞台を抽選します。
確認用に `?stage=snow` もしくは `window.IAI_STAGE_THEME = 'sakura'` で固定できます
（`IAI_STAGE.setStage('dawn')` でも可）。

## 3D ステージ

- **キャラクター（CC0 / パブリックドメイン、Grab3D）**
  - `assets/samurai.glb` … Samurai（赤漆塗りの甲冑に金の金具）
  - `assets/kunoichi.glb` … Kunoichi（藍の忍び装束に紅の帯）
  - `assets/ninja.glb` … Ninja（藍の忍び装束に柿色の帯。刀は背中）
  - **将軍（SHOGUN）** … `assets/samurai.glb` の体を黒漆＋金具に塗り替え（`clothing: 'shogun'`）、
    金の鍬形＋日の丸前立の兜、大袖、胸の紋、長い太刀（`tachi`）を載せた体。`js/shogun.js` が骨に装着します。
    （現在はロスターから外して `hidden: true`。データは残っています）
  - **浪人（RONIN）** … 同じ侍の体から**兜を外した**体。`js/ronin.js` が兜の三角形（鉢・前立・
    吹返・錣）を、鉢巻の下に隠れる滑らかな切り口で落とし、その上に頭部を作り直します。
    ツルッとした殻ではなく、頭蓋に沿って毛束の起伏をつけた髪の塊（`makeCap`）＋流れに沿って
    抜く毛束カード（`makeFlowCards`／`makeFringeCards`）＋生え際と襟足の遊び毛で構成し、
    頂部で毛を集めて元結（`makeTopknot`・紙縒り付き）に、額から後頭部へ巻く布の鉢巻
    （`makeBand`・織り目・皺・結び目と垂れ）を重ねます。ジオメトリもテクスチャも実行時に
    生成するのでダウンロードは増えません。刀・鞘・構え・Mixamo モーション・7色は侍と
    まったく同じ。鉢巻は衣装のメイン色を布らしく落とした色になります。
  - 元ファイルは 14MB 前後あるため、`gltf-transform`（Draco + WebP 1024px）で 1.2〜1.8MB に軽量化して同梱。
  - 追加するときは `js/fighter-config.js` の `FIGHTERS` に `url` を1行足すだけ。`url: null` のキャラは
    従来どおり 2D 表示（または `fallback` の 3D モデル）になります。
- **衣装7色**（蒼・紅・黒・白・翠・金・紫）: 元テクスチャは肌・髪・布・金具が1枚に焼き込まれているため、
  `js/clothing-material.js` が色域（チャンネル比）で布と金具だけを選んで着色します。肌と髪は残ります。
- **骨格**: Mixamo 準拠の共通ボーン。腕・脚は2ボーンIK、刀は右手のグリップに追従。
  背中に刀がある忍者は、抜刀の開始位置を肩口に置いています（腰の鞘は非表示）。
- **Mixamo の剣術モーション**: `tools/fbx2clip.py` が Mixamo の FBX を軽量 JSON クリップ
  (`assets/mixamo/clips.json`) に変換し、`js/mixamo.js` が骨の向き（スイング）を合わせて
  Grab3D の A ポーズ骨格に載せ替えます（ツイストは休ませて破綻を防ぐ）。変換は
  `python3 tools/build-clips.py`（FBX は `attachments/<日付>/` から名前で探します）。
- **CMU の剣劇モーション（居合の振りかぶり）**: `tools/bvh2clip.py` が CMU Graphics Lab
  Motion Capture Database（`http://mocap.cs.cmu.edu`、free for all uses）の BVH を同じ形の
  クリップに変換します。002_02_07（剣劇・120fps・18.8秒）から `--start/--dur/--speed` で
  区間を切り出し、`iaiNukiuchi`（0.37 秒）は**上段へ振りかぶって斬り下ろす胴と胸**。
  一閃の切り口が 0.32 秒なので、2 倍速にして 0.24 秒で振りかぶり切るようにしています。
  変換元の BVH は再配布できないため、**変換済みのキーフレームだけ**を `clips.json` に
  入れます（`python3 tools/build-cmu-clips.py --check` で食い違いを確認、BVH は
  `CMU_BVH_DIR` か `/workspace/downloads/motion-sources/cmu-bvh-samples` から読みます）。
  納刀と残心にも CMU の区間を当ててみましたが、002_02_09 は歩きながら体が回るため
  鞘口 IK と噛み合わず、002_02_07 の腰への収めも刀身が前腕を貫いたので、
  **納刀は Mixamo の Sheathing Sword のまま**にしています。
- **どの体がどのクリップを使うか**（`js/fighter-config.js` の `stanceClip` / `slashClip` /
  `deathClip` / `impactClip` / `slashFade` / `slashWeight`）:

  | 体 | 見合い | 一閃 | 倒れる |
  | --- | --- | --- | --- |
  | 侍・浪人 | `idleGreat2`（Great Sword Idle 2） | `iaiNukiuchi`（CMU 剣劇の振りかぶり） | `deathSword` |
  | 忍者 | `crouchGreat2`（Great Sword Crouching 2） | `slashOut` | `deathShield2` |
  | くノ一 | `crouchShield`（Sword And Shield Crouch Idle） | `slashShield` | `deathShield2` |
  | 将軍（hidden） | `idleGreat2` | `iaiNukiuchi` | `deathBack` |

  見合いのクリップは胴と頭に 0.38 の重さでだけ乗り、脚・足・手元（柄と鞘を握る手）は
  `js/stage3d.js` の手続きが作ります。忍者・くノ一はしゃがみ構えのクリップなので、
  上体が低い構えのまま呼吸します。
- **一閃の CMU クリップの重み**: 一閃は胴と頭にだけクリップを乗せ（腕は刀の軌道へ IK、
  脚は踏み込みの手続き）、`slashFade` で薄める時刻、`slashWeight` で効き具合を体ごとに
  決めます。侍・浪人・将軍は `slashFade` [0.24, 0.40] / `slashWeight` 0.85 で、
  振りかぶり（0.24 秒）までは CMU のまま、斬り下ろしの前屈が深くなりすぎる前に
  手続きの一閃へ戻します。忍者・くノ一は既定（[0.58, 0.92] / 1.0）のまま Mixamo の斬撃。
- **被弾（`impactClip` = Great Sword Impact）**: 刃が当たった瞬間、上体だけが仰け反ります。
  倒れのクリップ（`deathShield2` ほか）の 0 秒目はまだ立ち姿なので、切り口の 0.46 秒だけ
  仰け反りを重ねて薄く抜き、脚が崩れる前に消します（`RECOIL`）。重みはクリップの時間だけで
  決まるので、途中のフレームへ飛んでも同じ絵になります。この重ねは胴と頭だけで、
  腕・脚はもとの手続きに任せます（顔の前で手を構えると「斬られた」に見えないため）。
- **納刀（`sheath` = Sheathing Sword）**: クリップの右手が腰へ下りてきたら、
  `sheatheHome()` が右手を柄（`saya` の口）へ 2 ボーン IK で寄せ、刀身を鞘の軸へ渡して
  滑り込ませます。最後は刀を隠さず**鞘に収めたまま**残すので、柄の消えた鞘になりません。
  刀・柄・鞘が同じ場所で揃うため、刀身が鞘を貫通しません。勝ち名乗り（`victory`）でも
  刀は鞘に収まったままです。
- **クリップの長さ**: 勝ち名乗りは 2.6 秒でポーズが止まり最初の数秒しか映らないため、
  変換時に 3.0 秒へ切っています（`victory` 188KB → 68KB）。使わないテイク
  （`slashCombo` / `slashGreat` / `crouch` / `deathKneel`）は `EXTRA` に移し、
  `python3 tools/build-clips.py --all` と `clip-lab.html` でだけ比べられます。
  2026-12-06 の追加9本のうち `Two Handed Sword Death 2` は転送が途中で切れており
  （Connections が無い）、変換できませんでした。
- **演出**: 見合いの呼吸 →「斬」で抜刀 → 一閃 → 斬撃の軌跡・火花・カメラシェイク → 残心。
  反応速度は本体の計測値をそのまま受け取り、勝者の抜刀開始と斬撃の時刻に使います。
- **見合いのカメラ**: 毎ラウンド、必ず左右対称の基準カメラ（`setCamForCount`）から始まります。
  腰の鞘が左右へ伸びる構図なので、二人の刀先まで画面に入るよう少し引き（z 6.55 / fov 45）、
  立ち位置も `CFG.gap` 0.86 に詰めています。
  前のラウンドの勝者アップ（寄り・パン）は `idle()` で必ず解除するので、2本目以降も正面から見合います。
- **タイトル／オープニング**: 静止画ではなく、同じ月夜の決闘場が本編の背後でライブ描画されます。
  二人が構えて待機し、カメラがゆっくり寄り引きする中にタイトル文字とボタンが重なります。
  オープニングでは「斬」の瞬間に3Dの刃が交差し、ロゴの閃光と重なります（`title()` / `opening()` / `clash()`）。
- **ネイティブ同梱**: `tools/build-3d-proto.mjs` が `www/` も同じ3D版で書き出すため、
  TestFlight / Google Play のアプリとブラウザ試遊版は常に同一になります。

## 構成

```
3d-proto/
  index.html            ← tools/build-3d-proto.mjs が index.html から生成（手で編集しない）
  js/stage3d.js         ← 3D ステージ本体（show / idle / cue / round / hide / preview）
  js/character.js       ← GLB ローダー（1回パースして SkeletonUtils で複製）
  js/clothing-material.js ← 7色の衣装着色シェーダー
  js/fighter-config.js  ← キャラ台帳（GLB パス・鞘の位置・色パレット）
  js/rig.js / scene.js / props.js / poses.js
  vendor/               ← three.js r169 + GLTFLoader + DRACOLoader + SkeletonUtils
  assets/               ← GLB・筆文字・フォント・VOICEVOX・背景
```

`index.html`（本番アプリ）を変更したら、必ず:

```sh
node tools/build-3d-proto.mjs     # 3d-proto/index.html と www/ を再生成（フックが無ければ失敗する）
node --test tests/basic.test.mjs tests/3d-integration.test.mjs
python3 tools/e2e-3d.py           # Playwright 390x844 で通しプレイ（要 playwright）
python3 tools/e2e-3d-rounds.py    # 2本目以降の見合いカメラ・3Dオープニング・コンソール0件
python3 tools/e2e-3d-iai-mocap.py /path/to/out   # 構え→抜刀/斬撃(連続18コマ)→納刀→残心の確認撮影
python3 tools/build-cmu-clips.py --check        # clips.json の CMU 区間が変換表と一致するか
```

## 試遊版について

GitHub Pages には StoreKit が無いため、既存の `SAFARI_TRIAL`（通常は無効）を Web だけ有効にしています。
キャラクター4種・7色・CPU中級/達人・4人一斉・ルーム対戦がすべて試せます（画面に「試遊版」と表示）。
iOS ネイティブとしてビルドした場合は従来どおり PRO が必要です。

## 既知の制約

- 浪人は侍の体から兜のポリゴンを取り除いて作っているため、頭頂部はモデルに無く、髪の塊で作り直しています。
  そのため頭の形は元モデルの頭蓋ではなく楕円体からの近似で、至近距離では毛束がやや単純に見えます
  （ゲーム中のキャラサイズでは髪として読めます）。生え際は鉢巻の下に隠しています。
- 元モデルの腰の鞘は胴体メッシュに溶接されているため、抜刀時に「鞘＋手に持つ刀」が一瞬二刀に見えます。
- 武将侍・殿様・おとぼけ殿はまだ GLB が無いため侍モデルで表示されます（`fighter-config.js` で差し替え可）。
- 4人の場合は左右2体ずつ奥行きをずらして配置します。
